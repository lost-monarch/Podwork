// The window. State lives here, view.js draws it, and "mac" (preload.js) reaches files, SSH and the job list.
const { html, render, Component } = htmPreact;
const STATUS = { sending: ['Sending', ''], waiting: ['Waiting', ''], running: ['Running', 'info'], returning: ['Copying back', 'info'], done: ['Finished', 'info'], failed: ['Failed', 'err'], interrupted: ['Interrupted', 'err'], cancelled: ['Cancelled', ''] };
const FINAL = ['done', 'failed', 'cancelled', 'interrupted'];
const time = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${Math.floor(s % 60)} s` : `${Math.floor(s)} s`; };
const PROGRAM = { MsMpEng: 'Windows virus scan', SearchIndexer: 'Windows search' };
const sub = (f) => f.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
const NOTICE = 'This app’s code was written by Claude, Anthropic’s AI, at lost-monarch’s request. It may contain mistakes, so check important inputs and results yourself. It isn’t an official ORCA or Anthropic product.';
const appName = (f) => f.split('/').pop().replace(/\.app$/, '').replace(/^Avogadro2$/, 'Avogadro');
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = (a * 33) ^ s.charCodeAt(i); b = (b * 31) ^ s.charCodeAt(i); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

/** Calls the Mac side. Throws the problem in plain words. */
async function call(name, ...a) {
  const r = await window.mac[name](...a);
  if (r.error) throw Object.assign(new Error(r.error), { kind: r.kind });
  return r.ok;
}

class App extends Component {
  constructor(props) {
    super(props);
    this.file = null; this.uid = Date.now(); this.testing = 0; this.saved = '';
    this.state = {
      tab: 'new', presets: copy(PRESETS), presetId: 'p1', steps: copy(PRESETS[0].steps), meths: ['b3lyp'], basis: 'def2-SVP', mb: {}, test: false, tb: ['def2-SVP', 'def2-TZVP', 'def2-QZVP'], tgeo: 'same', quant: 'diff', test1: null, conn: { pc: { ...BLANK } }, keyInfo: {}, ready: false, disp: 'D3BJ', solvs: [''], allSolv: false, model: 'CPCM',
      cores: 8, mem: 2000, project: '', note: '', adv: false, scf: '', grid: '', roots: 10, extra: '',
      mols: [], skip: {}, sel: null, over: false, fileErr: '', toast: '', reviewing: false, sendingNow: false, editId: 'p6', sentId: null, dest: 'pc', jobs: [], past: [], load: null, version: '', viewer: '', seen: true, avogadro: '', picking: null, pcNew: 0, up: null, upRun: '', upErr: '', notes: false, pcRun: false, results: '', tail: null, sure: false, now: Date.now(),
    };
  }

  // ---- opening and saving ----
  async componentDidMount() {
    window.mac.onJobs((jobs, past) => this.setState({ jobs, past }));
    try {
      const { settings: x, jobs, past, results, version, pcNew, news, avogadro } = await call('load');
      const presets = Array.isArray(x.presets) && x.presets.length ? x.presets : copy(PRESETS), p = presets.find((q) => q.id === x.presetId) || presets[0];
      this.setState({ version, avogadro, viewer: x.viewer || '', seen: !!x.seen, pcNew, toast: news ? news.ok || news.bad : '', jobs, past, results, presets, presetId: p.id, steps: copy(p.steps), meths: [p.meth], basis: p.basis, editId: p.id, conn: { pc: { ...BLANK, ...((x.conn || {}).pc || {}) } }, ...(x.prefs || {}), ready: true, sentId: jobs.length ? jobs[0].id : null }, () => { this.saved = this.toSave(); this.checkKey(); this.checkBusy(); this.checkUpdate(false); });
    } catch (e) { this.setState({ toast: `Couldn’t open your saved settings. ${e.message}` }); }
    this.clock = setInterval(() => { if (this.state.jobs.some((j) => !FINAL.includes(j.state))) this.setState({ now: Date.now() }); }, 1000);
  }
  toSave() { const s = this.state; return JSON.stringify({ viewer: s.viewer, seen: s.seen, presets: s.presets, presetId: s.presetId, conn: s.conn, prefs: { cores: s.cores, mem: s.mem, model: s.model, disp: s.disp, project: s.project } }); }
  componentDidUpdate() { if (this.state.ready && this.toSave() !== this.saved) { clearTimeout(this.saver); this.saver = setTimeout(() => this.flush().catch((e) => this.setState({ toast: `Couldn’t save. ${e.message}` })), 400); } }
  async flush() { clearTimeout(this.saver); const x = this.toSave(); if (x !== this.saved) { await call('save', JSON.parse(x)); this.saved = x; } }
  async try(fn) { try { return await fn(); } catch (e) { this.setState({ toast: e.message }); } }

  // ---- working out the jobs ----
  /** Asks how busy the PC is. Never in the way of sending: a PC that doesn't answer is only mentioned. */
  async checkBusy() {
    const d = this.state.conn.pc;
    if (this.looking || !d.trusted || badDevice(d)) return;      // the PC can only measure once at a time
    this.looking = true;
    this.setState((s) => ({ load: { ...(s.load || {}), run: true } }));
    let load;
    try { await this.flush(); load = { ...(await call('busy')), at: Date.now() }; } catch (e) { load = { why: e.kind === 'offline' ? 'The PC didn’t answer, so I can’t tell how busy it is.' : e.message }; }
    this.looking = false; this.setState({ load });
  }
  /** Looks for a newer version of the app. On opening it says nothing unless there is one. */
  async checkUpdate(asked) {
    if (this.state.upRun) return;
    this.setState({ upRun: 'check', upErr: '' });
    let up = this.state.up, toast = '';
    try { up = await call('check'); if (asked && !up) toast = `You have the newest version, ${this.state.version}.`; } catch (e) { if (asked) toast = e.message; }
    this.setState({ up, upRun: '', ...(asked ? { toast } : {}) });
  }
  async installUpdate() {
    this.setState({ upRun: 'install', upErr: '', toast: '' });
    try { await this.flush(); await call('update'); this.setState({ upRun: 'swap' }); } catch (e) { this.setState({ upRun: '', upErr: e.message }); }
  }
  updateUi() {
    const s = this.state, u = s.up;
    return { version: s.version, check: () => this.checkUpdate(true), checking: s.upRun === 'check', bar: u && { text: `Version ${u.version} is available.`, notes: s.notes ? u.notes : '', has: !!u.notes, more: s.notes ? 'Hide what’s new' : 'What’s new', tog: () => this.setState({ notes: !s.notes }), run: s.upRun === 'install' || s.upRun === 'swap',
      btn: s.upRun === 'install' ? 'Getting it ready…' : s.upRun === 'swap' ? 'Reopening…' : 'Update', go: () => this.installUpdate(), err: s.upErr } };
  }
  /** The PC's job receiver, when it's older than the one that came with this app or its Windows part still needs the setup. */
  pcUi() {
    const s = this.state, d = s.conn.pc, v = s.load && s.load.version, known = v !== undefined && v !== null;
    if (!d.trusted || !s.pcNew || !(d.setup || (known && v < s.pcNew))) return null;
    const files = () => this.try(() => call('pcfiles')), old = known && v < s.pcNew;
    const go = () => { this.setState({ pcRun: true, toast: '' }); this.try(async () => {
      const r = await call('updatepc'), setup = r.helper === 'needs setup';
      this.setState((p) => ({ conn: { pc: { ...p.conn.pc, setup } }, toast: setup ? 'The PC’s job receiver is up to date, but its Windows part still needs the setup.' : `The PC’s job receiver is up to date, version ${r.updated}.` }));
      await this.checkBusy();
    }).finally(() => this.setState({ pcRun: false })); };
    if (old && v) return { text: `The PC’s job receiver is version ${v}. Version ${s.pcNew} came with this app.`, btn: 'Update the PC', go, run: s.pcRun };
    if (old) return { text: 'The PC’s job receiver is too old to update from here. Copy the setup files to the PC and run pc-setup.ps1 once more, with no job running. After that, this app can do it.', btn: 'I’ve run it', go: () => this.checkBusy(), run: !!s.load.run, files };
    return { text: 'The part of the job receiver that runs in Windows changed. Copy the setup files to the PC and run pc-setup.ps1 once more, with no job running.', btn: 'I’ve run it', go, run: s.pcRun, files };
  }
  /** How the PC's load reads on screen. */
  loadUi() {
    const s = this.state, x = s.load, d = s.conn.pc;
    if (!d.trusted) return null;
    const names = x && x.top ? x.top.filter((t) => t[1] >= 2).map(([n, p]) => `${PROGRAM[n] || n} ${Math.round(p)}%`).join(', ') : '';
    const text = !x || (x.run && !x.at) ? 'Checking how busy the PC is…' : x.why ? x.why : x.job ? 'The PC is running a job. Yours would wait for it to finish.'
      : x.cpu === null ? (x.old ? 'The PC isn’t running a job. To see Windows programs too, update the PC’s job receiver in Connections.' : 'The PC isn’t running a job. It couldn’t measure its Windows programs.')
      : `Other programs are using ${x.cpu}% of the PC${names ? `, mostly ${names}` : ''}.${x.cpu >= 25 ? ' A job sent now may run much slower.' : ''}`;
    return { text, cls: x && x.cpu >= 25 ? 'msg warn' : 'm', warn: !!x && (x.cpu >= 25 || !!x.job), run: !!x && !!x.run, again: () => this.checkBusy() };
  }
  /** Separate pieces wait for a choice, then for a check of the charge. */
  waits(m) { return m.parts && !m.sure ? (m.pick ? 'Check charge' : 'Choose pieces') : ''; }
  pickParts(m, pick) {
    const make = (p) => { const n = molecule(m.id, `${m.name}-${p.name}`, p.raw); return { ...n, q: p.q }; };
    if (pick === 'all') return this.setMol(m.id, { pick });
    if (pick !== 'each') return this.setState((s) => ({ mols: s.mols.map((x) => (x.id === m.id ? { ...make(m.parts[pick]), pick: 'one', parts: m.parts, from: m } : x)) }));
    this.setState((s) => {
      const names = new Set(s.mols.filter((x) => x.id !== m.id).map((x) => x.name.toLowerCase()));
      const list = m.parts.map((p) => { const n = make(p); let nm = n.name, i = 2; while (names.has(nm.toLowerCase())) nm = `${n.name}-${i++}`; names.add(nm.toLowerCase()); return { ...molecule('m' + ++this.uid, nm, p.raw), q: p.q, pick: 'one', parts: [p] }; });
      return { mols: s.mols.flatMap((x) => (x.id === m.id ? list : [x])) };
    });
  }
  partsUi(m) {
    if (!m.parts || m.sure) return null;
    const as = `charge ${sign(m.q)}, multiplicity ${m.mult}`;
    if (m.pick) return this.parity(m) ? null : { text: `${m.pick === 'all' ? 'Running all the pieces together' : 'Running this piece'} as ${as}. Is that right?`, acts: [{ t: 'Yes', go: () => this.setMol(m.id, { sure: true }) }, ...(m.pick === 'all' ? [{ t: 'Choose again', go: () => this.setMol(m.id, { pick: '' }) }] : m.from ? [{ t: 'Choose again', go: () => this.setState((s) => ({ mols: s.mols.map((x) => (x.id === m.id ? m.from : x)) })) }] : [])] };
    const kinds = []; m.parts.forEach((p, i) => { const k = kinds.find((x) => x.name === p.name); if (k) k.n++; else kinds.push({ name: p.name, n: 1, i }); });
    const few = kinds.slice(0, 4), rest = kinds.slice(4).reduce((a, k) => a + k.n, 0);
    return { text: `This file holds ${m.parts.length} separate pieces: ${few.map((k) => (k.n > 1 ? `${k.n} × ` : '') + sub(k.name)).join(', ')}${rest ? ` and ${rest} more` : ''}. What should run?`,
      acts: [{ t: 'All together', go: () => this.pickParts(m, 'all') }, ...few.map((k) => ({ t: `Only ${k.n > 1 ? 'one ' : ''}${sub(k.name)}`, go: () => this.pickParts(m, k.i) })), ...(m.parts.length <= 6 ? [{ t: 'Each on its own', go: () => this.pickParts(m, 'each') }] : [])] };
  }
  parity(m) {
    const e = m.z - m.q;
    if (e < 1) return `Charge ${sign(m.q)} leaves no electrons.`;
    if (m.mult - 1 > e || (e - m.mult + 1) % 2) return `${e} electrons can’t have multiplicity ${m.mult}. Which is right?`;
    return '';
  }
  line(step, meth, solv, bs) {
    const s = this.state, main = step.m === 'main', M = METH[main ? meth : step.m], b = M.comp ? '' : main ? this.basisOf(meth, bs) : step.b;
    const aux = /^pcS/.test(b) ? 'AutoAux' : M.cc ? (/^(def2|cc|aug)/.test(b) ? b + '/C' : 'AutoAux') : '';
    return ['!', M.kw, M.own ? '' : s.disp, b, aux, TASK[step.k].kw, solv ? `${s.model}(${solv})` : '', s.scf, s.grid, s.extra.trim()].filter(Boolean).join(' ');
  }
  basisOf(meth, b) { return b || this.state.mb[meth] || this.state.basis; }
  level(meth, b) { const M = METH[meth]; return M.comp ? M.t : `${M.t}/${this.basisOf(meth, b)}`; }
  // A basis set test on one shape keeps only the last step, so nothing re-optimizes between basis sets.
  view() {
    const s = this.state; if (!s.test || s.tgeo !== 'same') return s;
    const last = s.steps[s.steps.length - 1], k = ['tddft', 'nmr'].includes(last.k) ? last.k : 'sp';
    return { ...s, steps: [{ k, m: 'main', b: '' }] };
  }
  setTest(on) { this.setState((p) => ({ test: on, mb: {}, sel: null, skip: {}, meths: on ? [p.meths.find((x) => !METH[x].comp) || 'b3lyp'] : p.meths })); }
  jobs() {
    const s = this.view(), out = [], done = new Set(s.jobs.filter((j) => !['failed', 'cancelled', 'interrupted'].includes(j.state)).map((j) => j.sig)), bases = s.test ? BASIS.filter((b) => s.tb.includes(b)) : [null];
    s.mols.forEach((m) => Object.keys(METH).filter((x) => s.meths.includes(x)).slice(0, s.steps.some((x) => x.m === 'main') ? 99 : 1).forEach((meth) => SOLV.filter((x) => s.solvs.includes(x[0])).forEach(([sv, st]) => bases.forEach((bs) => {
      const key = [m.id, meth, sv, bs || ''].join('|'), id = `${hash(m.xyz.split('\n').slice(2).join('\n'))} ${m.q} ${m.mult} `, lines = s.steps.map((x) => this.line(x, meth, sv, bs));
      const base = `${m.name}_${s.steps.map((x) => TASK[x.k].f).join('-')}_${slug(METH[meth].t)}_${slug(sv || 'gas')}${bs ? '_' + slug(bs) : ''}`;
      const inps = s.steps.map((x, i) => {
        const f = s.steps.length > 1 ? `${base}_${i + 1}` : base, geom = i ? `${base}_${i}.xyz` : `${m.name}.xyz`;
        const block = x.k === 'tddft' ? `%tddft\n  nroots ${s.roots}\nend\n` : x.k === 'optts' ? '%geom\n  Calc_Hess true\n  Recalc_Hess 5\nend\n' : '';
        return { file: (s.steps.length > 1 ? `Step ${i + 1}: ` : '') + f + '.inp', text: `${lines[i]}\n%pal nprocs ${s.cores} end\n%maxcore ${s.mem}\n${block}* xyzfile ${m.q} ${m.mult} ${geom}\n` };
      });
      const sigs = lines.map((l, i) => id + l + (s.steps[i].k === 'tddft' ? ' TD' + s.roots : '')), same = sigs.filter((x) => done.has(x)).length, bad = this.parity(m), msgs = [];
      if (bad) msgs.push({ k: 'err', tag: 'Check charge', t: `${bad} Fix it beside the molecule.` });
      const wait = bad ? '' : this.waits(m);
      if (wait) msgs.push({ k: 'warn', tag: wait, t: m.pick ? 'Check this molecule’s charge and multiplicity, then press Yes beside it.' : 'This file holds separate pieces. Choose beside the molecule what should run.' });
      if (same === sigs.length) msgs.push({ k: 'warn', tag: 'Already sent', t: 'You already sent this shape with exactly these settings.', act: 'Leave this job out', go: () => this.setState((p) => ({ skip: { ...p.skip, [key]: 1 } })) });
      else if (done.has(sigs[0])) msgs.push({ k: 'info', tag: 'Step 1 done', t: 'You already sent step 1 with these settings.' });
      const usesMain = s.steps.some((x) => x.m === 'main') && !METH[meth].comp, basis = this.basisOf(meth, bs);
      const setB = (b) => () => this.setState((p) => (p.mb[meth] || p.meths.length > 1 ? { mb: { ...p.mb, [meth]: b } } : { basis: b }));
      const nogo = s.steps.findIndex((x) => METH[x.m === 'main' ? meth : x.m].cc && x.k !== 'sp');
      if (nogo >= 0) msgs.unshift({ k: 'err', tag: 'Single point only', t: `DLPNO-CCSD(T) is only practical here as a single point, so it can’t do ${TASK[s.steps[nogo].k].t}. Find the shape with DFT first, then add this as a Single point step.`, act: 'Leave this job out', go: () => this.setState((p) => ({ skip: { ...p.skip, [key]: 1 } })) });
      const weak = nogo < 0 && !bs ? s.steps.findIndex((x) => METH[x.m === 'main' ? meth : x.m].cc && SMALL.test(x.m === 'main' ? basis : x.b)) : -1;
      if (weak >= 0) { const own = s.steps[weak].m !== 'main'; msgs.push({ k: 'warn', tag: 'Small basis', t: `${own ? s.steps[weak].b : basis} is too small for a trustworthy CCSD(T) energy.`, act: 'Use def2-TZVPP', go: own ? () => this.setState((p) => ({ steps: p.steps.map((x, i) => (i === weak ? { ...x, b: 'def2-TZVPP' } : x)) })) : setB('def2-TZVPP') }); }
      if (m.q < 0 && usesMain && !DIFFUSE.test(basis)) msgs.push({ k: 'warn', tag: 'Basis set', t: `Anions usually need a basis set with diffuse functions, and ${basis} has none.`, act: bs ? '' : 'Use def2-TZVPD', go: setB('def2-TZVPD') });
      if (s.steps[0].k === 'optts') msgs.push({ k: 'info', tag: '', t: 'A TS search needs a starting shape that is already close to the transition state. One imaginary mode is expected.' });
      out.push({ key, m, meth, sv, st, bs, inps, sigs, msgs, bad, wait: !!this.waits(m), nogo: nogo >= 0, on: !s.skip[key] });
    }))));
    return out;
  }

  // ---- connections ----
  setConn(f, v) {
    this.testing++;
    this.setState((s) => ({ test1: null, conn: { pc: { ...s.conn.pc, [f]: v, trusted: ['host', 'away', 'port'].includes(f) ? '' : s.conn.pc.trusted } } }), () => { if (f === 'key') this.checkKey(); });
  }
  async checkKey(create = false) {
    const file = this.state.conn.pc.key;
    if (badField('key', file)) return this.setState({ keyInfo: {} });
    try { const k = await call('key', file, create); if (file === this.state.conn.pc.key) this.setState({ keyInfo: k }); } catch (e) { this.setState({ keyInfo: {}, toast: e.message }); }
  }
  /** Goes through the steps in order and stops at the first one that fails. Without agree, a device that is new or has changed waits for the user. */
  async runTest(agree) {
    const me = ++this.testing, still = () => me === this.testing, show = (test1) => still() && this.setState({ test1 });
    let n = agree ? 1 : 0;
    show({ n, st: 'run' });
    try {
      await this.flush();
      if (!agree) {
        const id = await call('identity'), old = this.state.conn.pc.trusted;
        if (!still()) return;
        if (old !== id.key) return show({ n: 1, st: 'ask', id, changed: !!old });
        n = 1; show({ n, st: 'run' });
      }
      const p = await call('ping');
      this.checkBusy();                                          // so a message about an old job receiver goes away
      if (!still()) return;
      if (p.cores) this.setState((s) => ({ conn: { pc: { ...s.conn.pc, cpus: p.cores } } }));
      if (!p.orca) return show({ n: 3, st: 'fail', why: 'The job receiver works, but ORCA isn’t where it expects it. Run the PC setup script again after installing ORCA.' });
      show({ n: 4, st: 'ok', info: p.cores ? `${plural(p.cores, 'core')} and ${p.free_gb} GB of free disk space.` : 'ORCA ready.' });
    } catch (e) {
      if (e.kind === 'stranger') this.setState((s) => ({ conn: { pc: { ...s.conn.pc, trusted: '' } } }));
      show({ n: { offline: n, settings: n, stranger: 1, signin: 1, agent: 2 }[e.kind] ?? n, st: 'fail', why: e.message });
    }
  }
  trust(id) { this.setState((s) => ({ conn: { pc: { ...s.conn.pc, trusted: id.key } } }), () => this.runTest(true)); }
  device() {
    const D = DEV.pc, d = this.state.conn.pc, t = this.state.test1, k = this.state.keyInfo;
    const fields = FIELDS.map(([f, label, hint]) => { const err = badField(f, d[f]), quiet = err && !String(d[f]).trim(); return { id: `pc-${f}`, label, value: d[f], set: (e) => this.setConn(f, e.target.value), err: quiet ? '' : err, hint: err && !quiet ? '' : hint, line: err && !quiet ? '#b3301b' : '#b9c4c3', hid: `pc-${f}-h`, bad: !!err }; });
    const bad = fields.some((f) => f.bad), run = !!t && t.st === 'run';
    return { t: D.t, sub: D.sub, fields, off: bad || run || !k.exists, btn: run ? 'Testing…' : 'Test the PC', test: () => this.runTest(), missing: bad ? 'Fill in the address, port and username first.' : !k.exists ? 'Create the key first.' : '', wakeOff: !d.mac.trim() || !!badField('mac', d.mac),
      doWake: () => this.try(async () => { await this.flush(); await call('wake'); this.setState({ toast: 'Sent the wake-up signal. Give the PC a minute, then test it.' }); }),
      noKey: k.exists === false, makeKey: () => this.checkKey(true), line: k.line || '', noLine: k.exists && !k.line, copyKey: () => this.try(async () => { await call('copy', k.line); this.setState({ toast: 'Copied.' }); }),
      steps: t ? D.steps.map(([doing, done], i) => {
        const ok = i < t.n, now = i === t.n;
        return { t: ok ? done + (i === 0 ? ` port ${d.port}` : i === 1 ? ` ${d.user}` : '') : doing, st: ok ? 'OK' : now && t.st === 'run' ? 'Checking…' : now && t.st === 'fail' ? 'Failed' : now && t.st === 'ask' ? 'Waiting for you' : 'Not checked', cls: ok ? 'info' : now && t.st === 'fail' ? 'err' : now && t.st === 'ask' ? 'warn' : '' };
      }) : [], tested: !!t, why: (t && t.why) || '', done: !!t && t.st === 'ok' ? `Everything works. The PC has ${t.info}` : '', ask: !!t && t.st === 'ask', print: t && t.id ? t.id.fingerprint : '', cmd: D.cmd,
      askT: t && t.changed ? 'This isn’t the device you confirmed before. Is this the PC’s new fingerprint?' : 'First time connecting to the PC. Is this its fingerprint?',
      yes: () => this.trust(t.id), no: () => { this.testing++; this.setState({ test1: { n: 1, st: 'fail', why: 'You stopped here because the fingerprint didn’t match. Something else may be answering at this address, so nothing was sent.' } }); } };
  }

  // ---- sent jobs ----
  progress(j) {
    const p = j.progress || {}, on = p.stage || 'Working', e = 'energy' in p ? ` Latest energy ${p.energy.toFixed(6)} Eh.` : '';
    const at = 'step' in p ? `, step ${p.step}${p.step_limit ? ` of at most ${p.step_limit}` : ''}` : p.total ? `, ${p.done} of ${p.total}` : '';
    return `${on}${at}.${e}`;
  }
  /** Opens a job's output. The first time, or if the app is gone, it asks which app to use. */
  async openOut(id) {
    const s = this.state;
    if (!s.viewer) return this.setState({ picking: { id } });
    try { await call('open', id, s.viewer); } catch (e) { this.setState({ toast: e.message, ...(e.kind === 'viewer' ? { viewer: '', picking: { id } } : {}) }); }
  }
  setViewer(viewer) { const id = this.state.picking && this.state.picking.id; this.setState({ viewer, picking: null }, () => id && this.openOut(id)); }
  pickUi() {
    const s = this.state; if (!s.picking) return null;
    return { avo: s.avogadro ? appName(s.avogadro) : '', useAvo: () => this.setViewer(s.avogadro), other: () => this.try(async () => { const v = await call('pickviewer'); if (v) this.setViewer(v); }), close: () => this.setState({ picking: null }) };
  }
  sentRow(j) { const [t, cls] = STATUS[j.state], look = j.result && j.result.look.length; return { status: look ? 'Finished, check it' : t, cls: look ? 'warn' : cls }; }
  detail(j) {
    if (!j) return null;
    const s = this.state, x = j.result, over = FINAL.includes(j.state), rows = [], tail = s.tail && s.tail.id === j.id ? s.tail : null;
    const row = (k, v) => rows.push({ k, v });
    if (x) {
      if ('energy' in x) row('Energy', `${x.energy.toFixed(6)} Eh`);
      if ('gibbs' in x) row('Gibbs energy', `${x.gibbs.toFixed(6)} Eh`);
      if ('optimized' in x) row('Geometry converged', x.optimized ? 'Yes' : 'No');
      if (x.imaginary) row('Imaginary modes', x.imaginary.length ? x.imaginary.map((f) => `${Math.abs(f).toFixed(1)}i`).join(', ') + ' cm⁻¹' : 'None');
      if (x.peaks) row('Strongest IR peaks', x.peaks.slice(0, 3).map((p) => p[0].toFixed(0)).join(', ') + ' cm⁻¹');
      if ('gap' in x) row('HOMO–LUMO gap', `${x.gap.toFixed(2)} eV`);
      if ('dipole' in x) row('Dipole', `${x.dipole.toFixed(2)} D`);
      if ('seconds' in x) row('Run time', time(x.seconds));
      if (j.other) row('Other programs', `about ${otherUse(j.other)}% of the PC${otherUse(j.other) >= SLOW ? ', so it may have run slower' : ''}`);
    }
    const now = { sending: 'On its way to the PC.', waiting: 'On the PC. It starts by itself when the job before it ends.', running: this.progress(j) + (j.started ? ` Running for ${time(Math.max(0, s.now / 1000 - j.started))}.` : ''), returning: 'Finished. Copying the results to this Mac.' }[j.state] || '';
    const act = (name) => () => this.try(() => call(name, j.id));
    return { mol: j.mol, what: j.what, note: j.note, now: j.cancel && !over ? 'Cancelling…' : now, cls: `msg ${this.sentRow(j).cls || 'plain'}`, status: this.sentRow(j).status, trouble: over ? '' : j.message, why: j.why, look: x && x.look.length ? `Check this one: ${x.look.join('; ')}.` : '', rows, hasRows: rows.length > 0,
      shape: over && j.state === 'done', open: () => this.openOut(j.id), openText: s.viewer ? `Open in ${appName(s.viewer)}` : 'Open in…', change: s.viewer ? () => this.setState({ picking: {} }) : null, folder: act('folder'), where: `${s.results}/${j.folder}`,
      canCancel: !over && !j.cancel, sure: s.sure === j.id, askCancel: () => this.setState({ sure: j.id }), keep: () => this.setState({ sure: false }), cancel: () => { this.setState({ sure: false }); this.try(() => call('cancel', j.id)); },
      over, again: ['failed', 'interrupted', 'cancelled'].includes(j.state), redo: () => this.try(async () => this.setState({ sentId: await call('again', j.id) })), remove: () => this.try(async () => { await call('remove', j.id); this.setState((p) => ({ sentId: p.jobs.length ? p.jobs[0].id : null })); }),
      running: j.state === 'running' || j.state === 'failed', tail: tail ? tail.text : '', showTail: () => this.try(async () => { const text = await call('tail', j.id); this.setState({ tail: { id: j.id, text: text || 'ORCA hasn’t written anything yet.' } }); }) };
  }

  // ---- changes ----
  usePreset(p, tab) { this.setState({ presetId: p.id, steps: copy(p.steps), meths: [p.meth], basis: p.basis, mb: {}, test: false, tab: tab || this.state.tab }); }
  editP(fn) { this.setState((s) => ({ presets: s.presets.map((p) => { if (p.id !== s.editId) return p; const q = copy(p); fn(q); return q; }) })); }
  addPreset(p) { const id = 'p' + ++this.uid; this.setState((s) => ({ presets: [...s.presets, { ...copy(p), id }], editId: id, tab: 'presets' })); return id; }
  setMol(id, x) { this.setState((s) => ({ mols: s.mols.map((m) => (m.id === id ? { ...m, ...x } : m)) })); }
  addMol(name, atoms) {
    this.setState((s) => {
      const clean = name.replace(/[^A-Za-z0-9.-]+/g, '-').slice(0, 40).replace(/^[-.]+|[-.]+$/g, '') || 'molecule'; let nm = clean, i = 2;
      while (s.mols.some((m) => m.name.toLowerCase() === nm.toLowerCase())) nm = `${clean}-${i++}`;
      const parts = pieces(atoms);
      return { mols: [...s.mols, { ...molecule('m' + ++this.uid, nm, atoms), ...(parts.length > 1 ? { parts } : {}) }] };
    });
  }
  read(list) {
    const files = [...list]; this.setState({ fileErr: '', over: false });
    const more = [];
    Promise.all(files.map(async (f) => {
      let x = null; try { x = /\.xyz$/i.test(f.name) && f.size < 2e7 ? readXyz(await f.text()) : null; } catch { /* a folder, or a file that can't be read */ }
      if (x) { this.addMol(f.name.replace(/\.xyz$/i, ''), x.atoms); if (x.more) more.push(f.name); }
      return x ? '' : f.name;
    })).then((bad) => {
      const b = bad.filter(Boolean), say = [];
      if (b.length) say.push(`Couldn’t read ${b.join(', ')} as an .xyz file. Nothing was added for ${b.length > 1 ? 'them' : 'it'}.`);
      if (more.length) say.push(`${more.join(', ')} ${more.length > 1 ? 'hold' : 'holds'} several structures. Only the first was used.`);
      if (say.length) this.setState({ fileErr: say.join(' ') });
    });
  }

  render() { return view(html, this.values()); }

  values() {
    const s = this.view(), set = (k, num) => (e) => this.setState({ [k]: num ? +e.target.value : e.target.value });
    const opts = (o) => Object.entries(o).map(([v, x]) => ({ v, t: x.t }));
    const toggle = (k, v) => () => this.setState((p) => ({ [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] }));
    const preset = s.presets.find((p) => p.id === s.presetId) || s.presets[0];
    const all = this.jobs(), live = all.filter((j) => j.on), cur = all.find((j) => j.key === s.sel) || all[0];
    const els = cur && elements(cur.m), known = this.state.load, other = known && known.cpu > 0 ? known.cpu : null;
    const rec = cur ? suggestCores(s.past, cur.sigs[0], els, s.conn.pc.cpus, other) : null, busy = this.loadUi();
    const eta = !cur || s.steps.length > 1 ? '' : guessTime(s.past, cur.sigs[0], els, s.cores);
    const gb = (s.cores * s.mem) / 1000, ram = +s.conn.pc.ram || 24, cpus = s.conn.pc.cpus, memBad = gb > ram, memTight = gb > ram * 0.75, coreBad = cpus > 0 && s.cores > cpus, badMols = new Set(live.filter((j) => j.bad).map((j) => j.m.id)).size;
    const usesMain = s.steps.some((x) => x.m === 'main'), chosen = s.meths.map((x) => METH[x]), chain = s.steps.length > 1;
    const what = (j) => `${s.steps.map((x) => TASK[x.k].t).join(' → ')}, ${this.level(j.meth, j.bs)}, ${j.sv ? j.st : 'gas phase'}`;
    const stepUi = (list, change) => list.map((x, i) => ({ n: i + 1, k: x.k, m: x.m, b: x.b, own: x.m !== 'main' && !METH[x.m].comp, title: TASK[x.k].t, multi: list.length > 1, from: i ? `Starts from step ${i}’s final shape` : 'Starts from your file',
      ml: `Step ${i + 1} method`, bl: `Step ${i + 1} basis set`, tl: `Step ${i + 1} type`, upl: `Move step ${i + 1} up`, rml: `Remove step ${i + 1}`, first: i === 0, only: list.length === 1, line: i ? '1px solid #dde3e2' : '0',
      setK: (e) => { const v = e.target.value; change((a) => { a[i].k = v; }); }, setM: (e) => { const v = e.target.value; change((a) => { a[i].m = v; }); }, setB: (e) => { const v = e.target.value; change((a) => { a[i].b = v; }); },
      up: () => change((a) => { a.splice(i - 1, 0, a.splice(i, 1)[0]); }), rm: () => change((a) => { a.splice(i, 1); }) }));
    const ed = s.presets.find((p) => p.id === s.editId) || s.presets[0], sd = s.jobs.find((j) => j.id === s.sentId) || s.jobs[0];
    const nm = new Set(live.map((j) => j.m.id)).size, nme = new Set(live.map((j) => j.meth)).size, ns = new Set(live.map((j) => j.sv)).size, calc = live.length * s.steps.length, nb = new Set(live.map((j) => j.bs)).size;
    const counts = {}; live.forEach((j) => j.msgs.forEach((w) => { if (w.k === 'warn') counts[w.tag] = (counts[w.tag] || 0) + 1; }));
    const words = { 'Small basis': (n) => `${n === 1 ? '1 CCSD(T) job uses' : n + ' CCSD(T) jobs use'} a small basis set.`, 'Already sent': (n) => `${n === 1 ? '1 job was' : n + ' jobs were'} already sent with the same settings.`, 'Basis set': (n) => `${n === 1 ? '1 job is an anion' : n + ' jobs are anions'} without diffuse functions in the basis set.` };
    const direct = s.dest === 'pc', tooMany = live.length > 1 || chain || s.test, unset = direct && !s.conn.pc.trusted;
    const dMsg = !direct ? ['msg warn', 'The server connection isn’t in this version yet.', 'Use the PC', () => this.setState({ dest: 'pc' })]
      : unset ? ['msg warn', 'Set up and test the PC first.', 'Open Connections', () => this.setState({ tab: 'conn' })]
      : s.test ? ['msg err', 'A basis set test needs the server, because the PC takes one job at a time.'] : chain ? ['msg err', 'Chains need the server. Use a preset with one step.'] : live.length > 1 ? ['msg err', 'The PC takes one job at a time.', 'Keep only the selected job', () => this.setState({ skip: Object.fromEntries(all.filter((j) => j !== cur).map((j) => [j.key, 1])), sel: cur.key })]
      : ['m', 'Runs even with this Mac closed. The result downloads when you next open the app. No phone notification.'];
    return {
      tabs: [['new', 'New jobs'], ['presets', 'Presets'], ['sent', 'Sent'], ['conn', 'Connections']].map(([k, label]) => ({ label, on: s.tab === k, bg: s.tab === k ? '#ffffff' : 'transparent', fg: s.tab === k ? '#0b464b' : '#ffffff', go: () => { this.setState({ tab: k, toast: '' }); if (k === 'new' || k === 'conn') this.checkBusy(); } })),
      isNew: s.tab === 'new', isPresets: s.tab === 'presets', isSent: s.tab === 'sent', isConn: s.tab === 'conn', dev: s.tab === 'conn' ? this.device() : null, app: this.updateUi(), pcOld: this.pcUi(),
      presetId: preset.id, presetOpts: s.presets.map((p) => ({ v: p.id, t: p.name || 'Untitled' })), pickPreset: (e) => this.usePreset(s.presets.find((p) => p.id === e.target.value)),
      steps: stepUi(s.steps, (fn) => this.setState((p) => { const a = copy(p.steps); fn(a); return { steps: a }; })), isChain: chain,
      changed: !s.test && JSON.stringify([preset.steps, [preset.meth], preset.basis]) !== JSON.stringify([s.steps, s.meths, this.basisOf(s.meths[0])]),
      saveAs: () => { const id = this.addPreset({ name: preset.name + ' (my version)', meth: s.meths[0] || preset.meth, basis: this.basisOf(s.meths[0]), steps: s.steps }); this.setState({ presetId: id, toast: 'Saved. Give it a name here.' }); },
      meths: opts(METH).map((o) => ({ ...o, id: 'me-' + o.v, on: s.meths.includes(o.v), off: s.test && !!METH[o.v].comp, tog: s.test ? () => this.setState({ meths: [o.v] }) : toggle('meths', o.v) })), methOpts: opts(METH), stepMeths: [{ v: 'main', t: 'Method you tick' }, ...opts(METH)], basisOpts: BASIS.map((b) => ({ v: b, t: b })), taskOpts: opts(TASK),
      basis: s.basis, setBasis: set('basis'), basisOff: chosen.length > 0 && chosen.every((m) => m.comp), disp: s.disp, setDisp: set('disp'), dispOff: chosen.length > 0 && chosen.every((m) => m.own) && s.steps.every((x) => x.m === 'main' || METH[x.m].own),
      builtin: !usesMain ? 'Every step has its own method, so this choice isn’t used.' : chosen.some((m) => m.comp) ? 'The -3c methods bring their own basis set and dispersion, so neither is added to them.' : chosen.some((m) => m.cc) ? 'DLPNO-CCSD(T) also gets the matching /C basis. It needs no dispersion correction.' : chosen.some((m) => m.own) ? 'ωB97 methods include dispersion, so none is added to them.' : '',
      basisLabel: !s.test && s.meths.length > 1 ? 'Shared basis set' : 'Basis set', test: s.test, notTest: !s.test, togTest: () => this.setTest(!s.test),
      tbases: BASIS.map((b) => ({ t: b, id: 'tb-' + slug(b) + (b.includes('+') ? 'p' : ''), on: s.tb.includes(b), tog: toggle('tb', b) })), canGeo: s.test && this.state.steps.some((x) => /^opt/.test(x.k)), tgeo: s.tgeo, setTgeo: set('tgeo'),
      testNote: s.tgeo === 'same' ? 'Every job uses the shape in your file, so only the basis set changes. Start from an optimized shape.' : 'The shape changes along with the basis set, so you test both at once. This takes much longer.',
      testWarn: s.tb.length < 2 ? 'Tick at least two basis sets.' : new Set(s.tb.map(family)).size > 1 ? 'These come from different families, so the trend may not be smooth. One family is a cleaner test.' : s.tb.length < 3 ? 'Three basis sets show a trend. Two only show one change.' : '',
      perMeth: !s.test && usesMain && (s.meths.length > 1 || s.meths.some((x) => s.mb[x])),
      rows: Object.keys(METH).filter((x) => s.meths.includes(x)).map((x) => ({ t: METH[x].t, id: 'mb-' + x, comp: !!METH[x].comp, pick: !METH[x].comp, v: s.mb[x] || '', set: (e) => { const v = e.target.value; this.setState((p) => ({ mb: { ...p.mb, [x]: v } })); } })), sharedOpt: `Shared (${s.basis})`,
      solvs: SOLV.filter((x, i) => s.allSolv || i < 7 || s.solvs.includes(x[0])).map(([v, t]) => ({ id: 'so-' + (v || 'gas'), t, on: s.solvs.includes(v), tog: toggle('solvs', v) })), moreSolv: () => this.setState({ allSolv: !s.allSolv }), solvLabel: s.allSolv ? 'Show fewer solvents' : 'Show more solvents', model: s.model, setModel: set('model'),
      rec: rec && { ...rec, on: rec.n === s.cores, text: rec.n === s.cores ? `${plural(rec.n, 'core')} is a good choice here.` : `Recommended: ${plural(rec.n, 'core')}.`, go: () => this.setState({ cores: rec.n }) }, busy, eta, etaText: eta || 'No time estimate yet. It needs a finished job like this one.',
      cores: s.cores, setCores: set('cores', 1), mem: s.mem, setMem: set('mem', 1), memCls: coreBad || memBad ? 'msg err' : memTight ? 'msg warn' : 'm',
      memText: coreBad ? `The PC has ${plural(cpus, 'core')}. Pick fewer.` : memBad ? `${gb} GB is more than the PC’s ${ram} GB. Lower the cores or memory.` : memTight ? `${gb} of the PC’s ${ram} GB. ORCA can go over its limit, so this is tight.` : `Uses ${gb} of the PC’s ${ram} GB.`,
      project: s.project, setProject: set('project'), note: s.note, setNote: set('note'),
      adv: s.adv, togAdv: () => this.setState({ adv: !s.adv }), advLabel: s.adv ? 'Hide more options' : 'More options', scf: s.scf, setScf: set('scf'), grid: s.grid, setGrid: set('grid'), roots: s.roots, setRoots: set('roots', 1), extra: s.extra, setExtra: set('extra'),
      dests: [['server', 'Server'], ['pc', 'PC directly']].map(([k, t]) => ({ t, on: s.dest === k, bg: s.dest === k ? '#0b5d63' : 'transparent', fg: s.dest === k ? '#fff' : '#17201f', go: () => this.setState({ dest: k }) })),
      destCls: dMsg[0], destText: dMsg[1], destAct: dMsg[2] || '', destGo: dMsg[3],
      dragOver: (e) => { e.preventDefault(); if (!s.over) this.setState({ over: true }); }, dragOut: () => this.setState({ over: false }), drop: (e) => { e.preventDefault(); this.read(e.dataTransfer.files); },
      dropLine: s.over ? '#0b5d63' : '#9fb0ae', dropBg: s.over ? '#d9ebec' : '#f7f9f9', fileRef: (el) => { this.file = el; }, openFiles: () => this.file && this.file.click(), browse: (e) => { this.read(e.target.files); e.target.value = ''; },
      addSample: () => this.addMol('water', WATER), fileErr: s.fileErr, empty: !s.mols.length,
      charges: [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((v) => ({ v, t: sign(v) })),
      mols: s.mols.map((m) => {
        const bad = this.parity(m), put = (x) => () => this.setMol(m.id, x);
        return { ...m, qid: 'q-' + m.id, mid: 'mu-' + m.id, setQ: (e) => this.setMol(m.id, { q: +e.target.value }), setMult: (e) => this.setMol(m.id, { mult: +e.target.value }), rm: () => this.setState((p) => ({ mols: p.mols.filter((x) => x.id !== m.id) })), rmLabel: 'Remove ' + m.name,
          parts: this.partsUi(m), bad, fixes: bad ? [{ q: m.q - 1 }, { q: m.q + 1 }, { mult: m.mult === 1 ? 2 : m.mult - 1 }].filter((x) => !this.parity({ ...m, ...x }) && Math.abs(x.q || 0) < 5).map((x) => ({ t: 'q' in x ? `Charge ${sign(x.q)}` : `Multiplicity ${x.mult}`, go: put(x) })) : [],
          jobs: all.filter((j) => j.m.id === m.id).map((j) => { const w = j.msgs.find((x) => x.tag); return { level: this.level(j.meth, j.bs), solv: j.sv ? j.st : 'Gas phase', on: j.on, op: j.on ? 1 : 0.6, sel: j === cur, bg: j === cur ? '#dcebec' : '#fff', incl: `Include ${m.name}, ${this.level(j.meth, j.bs)}, ${j.st}`, pick: () => this.setState({ sel: j.key }), tog: () => this.setState((p) => ({ skip: { ...p.skip, [j.key]: !p.skip[j.key] } })), tag: !j.on ? 'Left out' : w ? w.tag : '', tagCls: !j.on ? 'm' : w ? w.k : '' }; }) };
      }),
      total: plural(live.length, 'job'), math: !live.length ? (!s.mols.length ? 'Add a molecule to begin.' : s.test ? 'Tick a method, a solvent and some basis sets.' : 'Tick at least one method and one solvent.') : (live.length === nm * nme * ns * nb ? `${plural(nm, 'molecule')} × ${plural(nme, 'method')} × ${plural(ns, 'solvent choice')}${s.test ? ` × ${plural(nb, 'basis set')}` : ''}` : `${plural(all.length - live.length, 'job')} left out`) + (chain ? `, ${calc} calculations` : ''),
      blocked: coreBad ? 'Pick fewer cores' : memBad ? 'Lower the memory first' : badMols ? `Fix charge on ${plural(badMols, 'molecule')}` : live.some((j) => j.wait) ? (live.some((j) => j.wait && !j.m.pick) ? 'Choose which pieces to run' : 'Check the charge') : live.some((j) => j.nogo) ? 'CCSD(T) can’t do this job type' : '', cantSend: !live.length || live.some((j) => j.wait) || !direct || unset || tooMany || coreBad || memBad || badMols > 0 || live.some((j) => j.nogo),
      cur: cur ? { title: `${cur.m.name}, ${cur.sv ? cur.st : 'gas phase'}`, sub: this.level(cur.meth, cur.bs), msgs: cur.msgs.map((w) => ({ ...w, cls: 'msg ' + w.k, act: w.act && cur.on ? w.act : '' })), inps: cur.inps } : null, noCur: !cur,
      reviewing: s.reviewing, review: () => { this.setState({ reviewing: true, toast: '' }); this.checkBusy(); }, closeReview: () => this.setState({ reviewing: false }),
      rv: { line: `Straight to the PC, filed under project ${s.project.trim() || 'unsorted'}, using ${plural(s.cores, 'core')} and ${gb} GB${live.length > 1 ? ' each' : ''}.`, msgs: Object.entries(counts).filter(([k]) => words[k]).map(([k, n]) => ({ cls: 'msg warn', t: words[k](n) })), jobs: live.map((j) => ({ mol: j.m.name, qm: `charge ${sign(j.m.q)}, multiplicity ${j.m.mult}`, what: what(j) })) },
      sending: s.sendingNow, send: () => {
        if (this.state.sendingNow) return;
        const j = live[0], file = j.inps[0].file;
        this.setState({ sendingNow: true });
        this.try(async () => {
          await this.flush();
          const id = await call('send', { mol: j.m.name, what: what(j), project: s.project, note: s.note, sig: j.sigs[0], cores: s.cores, files: [[file, j.inps[0].text], [`${j.m.name}.xyz`, j.m.xyz]] });
          this.setState({ sentId: id, reviewing: false, tab: 'sent', toast: '' });
        }).finally(() => this.setState({ sendingNow: false }));
      },
      plist: s.presets.map((p) => ({ name: p.name || 'Untitled', sub: METH[p.meth].comp ? METH[p.meth].t : `${METH[p.meth].t}/${p.basis}`, on: p.id === ed.id, bg: p.id === ed.id ? '#0b5d63' : 'transparent', fg: p.id === ed.id ? '#fff' : '#17201f', go: () => this.setState({ editId: p.id, toast: '' }) })),
      newPreset: () => this.addPreset({ name: 'New preset', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optfreq')] }),
      ed: { name: ed.name, meth: ed.meth, basis: ed.basis, one: s.presets.length === 1, setName: (e) => { const v = e.target.value; this.editP((p) => { p.name = v; }); }, setMeth: (e) => { const v = e.target.value; this.editP((p) => { p.meth = v; }); }, setBasis: (e) => { const v = e.target.value; this.editP((p) => { p.basis = v; }); },
        steps: stepUi(ed.steps, (fn) => this.editP((p) => fn(p.steps))), add: () => this.editP((p) => { p.steps.push(S('sp', 'wb97mv')); }), use: () => this.usePreset(ed, 'new'), dup: () => this.addPreset({ ...ed, name: ed.name + ' copy' }),
        del: () => { const rest = s.presets.filter((p) => p.id !== ed.id); this.setState({ presets: rest, editId: rest[0].id }); if (s.presetId === ed.id) this.usePreset(rest[0]); } },
      sent: s.jobs.map((j) => ({ ...j, ...this.sentRow(j), when: new Date(j.created).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), on: j === sd, bg: j === sd ? '#dcebec' : '#fff', go: () => this.setState({ sentId: j.id, toast: '', tail: null, sure: false }) })), noneSent: !s.jobs.length,
      sd: s.tab === 'sent' ? this.detail(sd) : null, results: s.results,
      ready: s.ready, pick: this.pickUi(), notice: NOTICE, first: s.ready && !s.seen, understood: () => this.setState({ seen: true }), toast: s.toast, hideToast: () => this.setState({ toast: '' }),
    };
  }
}

for (const n of ['dragover', 'drop']) document.addEventListener(n, (e) => e.preventDefault());
render(html`<${App} />`, document.getElementById('root'));
