// Direct mode: sends jobs to the PC, follows them and brings the results back.
// Every step can be repeated safely, so closing the Mac at any point loses nothing.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { Problem, run } = require('./device'), tar = require('./tar'), store = require('./store'), readOrca = require('./orca');

const FINAL = ['done', 'failed', 'cancelled', 'interrupted'];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const safe = (s, other) => String(s || '').trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || other;
const sha = (file) => new Promise((ok, no) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('error', no).on('data', (b) => h.update(b)).on('end', () => ok(h.digest('hex'))); });

class Direct {
  constructor({ device, dataDir, resultsDir, changed, finished, poll = 5000, retry = 30000 }) {
    Object.assign(this, { device, dataDir, resultsDir, changed, finished, poll, retry });
    this.file = path.join(dataDir, 'jobs.json');
    this.jobs = store.load(this.file, []);
    this.busy = false; this.timer = null; this.woke = 0; this.looked = {};
  }

  save() { store.save(this.file, this.jobs); this.changed(this.jobs); }
  set(j, x) { if (Object.keys(x).some((k) => JSON.stringify(j[k]) !== JSON.stringify(x[k]))) { Object.assign(j, x); this.save(); } }
  active() { return this.jobs.filter((j) => !FINAL.includes(j.state)); }
  find(id) { const j = this.jobs.find((x) => x.id === id); if (!j) throw new Error('That job is no longer in the list.'); return j; }

  /** job: { mol, what, project, note, sig, cores, files: [[name, text], ...] }. The first file is the .inp. */
  add(job) {
    if (!Array.isArray(job.files) || !job.files.length || !job.files.every(([n, t]) => NAME.test(n) && typeof t === 'string') || !/\.inp$/.test(job.files[0][0])) throw new Error('This job\'s files aren\'t valid.');
    const n = Math.max(0, ...this.jobs.map((j) => j.id)) + 1, main = job.files[0][0], stem = main.replace(/\.inp$/, '');
    const project = safe(job.project, 'unsorted'), folder = path.join(project, safe(job.mol, 'molecule'), `${String(n).padStart(4, '0')}-${stem}`);
    const j = { id: n, remote: `m${n}-${crypto.randomBytes(3).toString('hex')}`, mol: String(job.mol), what: String(job.what), project, note: String(job.note || '').trim(), sig: String(job.sig), main, stem, cores: job.cores, folder, state: 'sending', created: Date.now(), message: '' };
    const dir = this.dir(j);
    fs.mkdirSync(dir, { recursive: true });
    job.files.forEach(([f, t]) => fs.writeFileSync(path.join(dir, f), t));
    j.inputs = job.files.map((f) => f[0]);
    this.jobs.unshift(j); this.save(); this.kick();
    return j.id;
  }

  dir(j) { return path.join(this.resultsDir(), j.folder); }

  again(id) {
    const j = this.find(id), files = j.inputs.map((f) => [f, fs.readFileSync(path.join(this.dir(j), f), 'utf8')]);
    return this.add({ ...j, files });
  }

  cancel(id) { const j = this.find(id); if (!FINAL.includes(j.state)) { this.set(j, { cancel: true }); this.kick(); } }

  /** Takes a finished job off the list. Its folder stays where it is. */
  remove(id) { const j = this.find(id); if (!FINAL.includes(j.state)) throw new Error('Cancel the job first.'); this.jobs = this.jobs.filter((x) => x !== j); this.save(); }

  start() { this.kick(); }
  stop() { clearTimeout(this.timer); this.stopped = true; }
  kick() { clearTimeout(this.timer); if (this.busy) this.soon = true; else if (!this.stopped) this.timer = setTimeout(() => this.round(), 0); }

  async round() {
    this.busy = true; this.soon = false;
    let wait = this.poll;
    for (const j of this.active().reverse()) {           // oldest first
      try { await this.step(j); this.set(j, { message: '' }); } catch (e) {
        if (!(e instanceof Problem) || e.kind === 'agent') { this.set(j, { message: e.message }); wait = Math.max(wait, this.poll * 3); continue; }
        this.active().forEach((x) => this.set(x, { message: e.message }));    // the same problem holds for every job
        if (e.kind === 'offline' && this.active().some((x) => x.state === 'sending') && Date.now() - this.woke > 120000) { this.woke = Date.now(); await this.device.wake(); }
        wait = this.retry; break;
      }
    }
    if (!this.active().length) await this.tidy();
    this.busy = false;
    if (this.stopped) return;
    if (this.soon) this.kick(); else if (this.active().length) this.timer = setTimeout(() => this.round(), wait);
  }

  /** Move one job forward. */
  async step(j) {
    if (j.state === 'sending') {
      if (j.cancel) {
        // It may have reached the PC before the connection dropped, so ask the PC to drop its copy too.
        if (j.tried) await this.device.ask(['forget', j.remote]).catch((e) => { if (e.kind === 'agent') return this.device.ask(['cancel', j.remote]); throw e; });
        if (!j.tried || (await this.device.ask(['status', j.remote])).state === 'unknown') return this.end(j, 'cancelled', 'You cancelled it before it ran.');
        return this.set(j, { state: 'running' });
      }
      await this.send(j);
    }
    if (j.cancel) await this.device.ask(['cancel', j.remote]);
    const st = await this.device.ask(['status', j.remote]);
    if (st.state === 'received') { await this.device.ask(['start', j.remote]); return; }
    if (st.state === 'unknown') return this.end(j, 'failed', 'The PC no longer has this job. It may have been reinstalled.');
    if (!FINAL.includes(st.state)) {
      this.set(j, { state: st.state === 'waiting' ? 'waiting' : 'running', progress: st.progress || {}, started: st.started });
      if (st.state === 'running') await this.look(j);
      return;
    }
    await this.fetch(j, st);
  }

  /** Once a minute, notes how much of the PC its Windows programs use while the job runs. The PC's total can't be used, because it includes the job itself.
   *  j.other is { n, sum, max } in percent. It stays empty with the Mac closed or an older job receiver, and never holds up the job. */
  async look(j) {
    if (Date.now() < (this.looked[j.remote] || 0)) return;
    this.looked[j.remote] = Date.now() + this.poll * 12;
    try {
      const x = await this.device.ask(['load'], { timeout: 20000 }), use = Math.min(100, (x.top || []).reduce((a, t) => a + t[1], 0)), o = j.other || { n: 0, sum: 0, max: 0 };
      this.set(j, { other: { n: o.n + 1, sum: o.sum + use, max: Math.max(o.max, use) } });
    } catch (e) { if (/unknown command/.test(e.message)) this.looked[j.remote] = Infinity; }
  }

  async send(j) {
    const dir = this.dir(j), files = j.inputs.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]);
    const pack = path.join(this.dataDir, `${j.remote}.tar`);
    fs.writeFileSync(pack, tar([...files, ['.ccq-job.json', JSON.stringify({ main: j.main, engine: 'orca', cores: j.cores })]]));
    try {
      const want = await sha(pack);
      this.set(j, { tried: true });
      const r = await this.device.ask(['put', j.remote, want], { input: pack, timeout: 600000 });
      if (r.received !== j.remote || r.sha256 !== want) throw new Problem('agent', 'The PC didn\'t confirm the job.');
      const st = await this.device.ask(['start', j.remote]);
      this.set(j, { state: st.state === 'waiting' ? 'waiting' : 'running', sent: Date.now() });
    } finally { fs.rmSync(pack, { force: true }); }
  }

  /** Copy the results back, check them, and only then delete the PC's copy. */
  async fetch(j, st) {
    this.set(j, { state: 'returning' });
    const info = await this.device.ask(['pack', j.remote], { timeout: 1800000 });
    const pack = path.join(this.dataDir, `${j.remote}.out.tar`), dir = this.dir(j), fresh = dir + '.new';
    try {
      await this.device.ssh(['get', j.remote], { output: pack, timeout: 6 * 3600000 });
      if (await sha(pack) !== info.sha256) throw new Problem('offline', 'The results were damaged on the way back. Trying again.');
      fs.rmSync(fresh, { recursive: true, force: true }); fs.mkdirSync(fresh, { recursive: true }); fs.mkdirSync(dir, { recursive: true });
      const r = await run('tar', ['-xf', pack, '-C', fresh], { timeout: 1800000 });
      if (r.code !== 0) throw new Error(`Couldn't unpack the results. ${r.err.trim().split('\n').pop()}`);
      for (const f of fs.readdirSync(fresh)) { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); fs.renameSync(path.join(fresh, f), path.join(dir, f)); }
    } finally { fs.rmSync(pack, { force: true }); fs.rmSync(fresh, { recursive: true, force: true }); }
    const out = path.join(dir, j.stem + '.out');
    const result = st.state === 'done' && fs.existsSync(out) ? await readOrca(out) : null;
    this.end(j, st.state, st.state === 'done' ? (st.progress || {}).warning || '' : st.error || '', { result, started: st.started, finished: (st.finished || Date.now() / 1000) * 1000, shape: this.shape(j), left: true });
    await this.tidy();
  }

  /** Delete the PC's copies of jobs that are safely here. Tried again next time if the app closed first. */
  async tidy() {
    for (const j of this.jobs.filter((x) => x.left)) await this.device.ask(['forget', j.remote]).then(() => this.set(j, { left: false }), () => {});
  }

  end(j, state, why, more = {}) {
    this.set(j, { state, why, message: '', finished: Date.now(), ...more });
    fs.writeFileSync(path.join(this.dir(j), 'summary.json'), JSON.stringify({ molecule: j.mol, job: j.what, project: j.project, note: j.note, state, why, sent: new Date(j.created).toISOString(), otherProgramsPercent: j.other ? Math.round(j.other.sum / j.other.n) : null, result: j.result || null }, null, 1));
    this.finished(j);
  }

  /** ORCA writes the final shape as NAME.xyz. A single point has none, so its starting shape is used. */
  shape(j) { return [j.stem + '.xyz', ...j.inputs.filter((f) => /\.xyz$/.test(f))].find((f) => fs.existsSync(path.join(this.dir(j), f))) || ''; }

  /** The end of ORCA's output, from the PC while it runs and from this Mac afterwards. */
  async tail(id) {
    const j = this.find(id), out = path.join(this.dir(j), j.stem + '.out');
    if (!FINAL.includes(j.state)) return (await this.device.ask(['tail', j.remote])).text;
    if (!fs.existsSync(out)) return '';
    const f = fs.openSync(out, 'r'), size = fs.fstatSync(f).size, b = Buffer.alloc(Math.min(size, 4000));
    fs.readSync(f, b, 0, b.length, size - b.length); fs.closeSync(f);
    return b.toString('utf8');
  }
}

module.exports = { Direct, FINAL };
