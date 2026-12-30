// Updates. Versions live on GitHub: latest.json names the newest one, its file and that file's SHA-256.
// latest.json is signed with a key that isn't on GitHub, so getting into the GitHub account isn't enough to send this app an update.
// The download's own install.sh does the work, so a newer version can change how it installs.
const { spawn } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { run } = require('./device');

const LIMIT = 50e6;
const parts = (v) => v.split('.').map(Number);
const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

class Update {
  /** fetch: Electron's, which follows the Mac's proxy settings. bundle: the .app this runs from, or ''. */
  constructor({ fetch, base, key, version, bundle, dataDir }) { Object.assign(this, { fetch, base, key, version, bundle, dir: path.join(dataDir, 'update') }); this.busy = false; }

  async get(url, ms) {
    let r;
    try { r = await this.fetch(url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(ms) }); } catch { throw new Error('Couldn\'t reach GitHub. Check the internet connection.'); }
    if (r.status === 404) throw new Error('No versions were found on GitHub.');
    if (!r.ok) throw new Error(`GitHub answered with an error (${r.status}). Try again later.`);
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > LIMIT) throw new Error('The download is far larger than expected, so it wasn\'t used.');
    return b;
  }

  /** { version, notes } of a newer version, or null. */
  async check() {
    let x;
    const text = await this.get(this.base + 'latest.json', 20000), sig = Buffer.from((await this.get(this.base + 'latest.json.sig', 20000)).toString('utf8'), 'base64');
    const key = crypto.createPublicKey({ key: Buffer.from(this.key, 'base64'), format: 'der', type: 'spki' });
    if (!crypto.verify(null, text, key, sig)) throw new Error('The update on GitHub isn\'t signed with the right key, so it won\'t be used. If you didn\'t expect this, check your GitHub account.');
    try { x = JSON.parse(text.toString('utf8')); } catch { x = {}; }
    if (!/^\d+\.\d+\.\d+$/.test(x.version) || !/^[A-Za-z0-9][A-Za-z0-9._/-]*\.zip$/.test(x.file) || x.file.includes('..') || !/^[0-9a-f]{64}$/.test(x.sha256)) throw new Error('GitHub\'s list of versions can\'t be read.');
    this.found = newer(x.version, this.version) ? { version: x.version, file: x.file, sha256: x.sha256, notes: String(x.notes || '').slice(0, 3000) } : null;
    return this.found && { version: x.version, notes: this.found.notes };
  }

  /** Downloads and builds the new version while the app keeps running. Resolves when only the swap is left, which waits for the app to quit. */
  async install() {
    if (this.busy) throw new Error('The update is already on its way.');
    if (!this.found) throw new Error('Check for updates first.');
    if (!this.bundle) throw new Error('This copy isn\'t an installed app, so it can\'t update itself.');
    this.busy = true;
    try {
      const { version, file, sha256 } = this.found, zip = path.join(this.dir, 'new.zip'), out = path.join(this.dir, 'new');
      const data = await this.get(this.base + file, 300000);
      if (crypto.createHash('sha256').update(data).digest('hex') !== sha256) throw new Error('The download was damaged, so it wasn\'t used. Try again.');
      fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(zip, data);
      const r = await run('ditto', ['-x', '-k', zip, out], { timeout: 60000 });
      const top = r.code === 0 ? fs.readdirSync(out).map((d) => path.join(out, d)).find((d) => fs.existsSync(path.join(d, 'install.sh'))) : '';
      let inside = ''; try { inside = JSON.parse(fs.readFileSync(path.join(top, 'app', 'package.json'), 'utf8')).version; } catch { /* reported below */ }
      if (inside !== version) throw new Error('The download isn\'t the version it should be, so it wasn\'t used.');
      await this.build(path.join(top, 'install.sh'));
    } catch (e) { this.busy = false; throw e; }
  }

  build(script) {
    const log = path.join(this.dir, 'log.txt'), f = fs.openSync(log, 'w');
    const p = spawn('bash', [script, '--update', String(process.pid), this.bundle], { detached: true, stdio: ['ignore', f, f] });
    fs.closeSync(f);
    return new Promise((ok, no) => {
      const end = Date.now() + 1200000;                                   // a new Electron can be a slow download
      const done = (fn, x) => { clearInterval(timer); fn(x); }, said = () => fs.readFileSync(log, 'utf8');
      const why = () => (/STOPPED: (.*)/.exec(said()) || [])[1] || 'The update couldn\'t be built.';
      const timer = setInterval(() => {
        if (/^READY$/m.test(said())) { p.unref(); done(ok); } else if (Date.now() > end) { try { process.kill(-p.pid); } catch { /* it just ended */ } done(no, new Error('The update took too long.')); }
      }, 300);
      p.on('error', () => done(no, new Error('The update couldn\'t start.')));
      p.on('exit', () => { if (!/^READY$/m.test(said())) done(no, new Error(why())); });
    });
  }

  /** What the last update left behind, told once: { ok } or { bad }, or null. */
  outcome() {
    let text; try { text = fs.readFileSync(path.join(this.dir, 'log.txt'), 'utf8'); } catch { return null; }
    fs.rmSync(this.dir, { recursive: true, force: true });
    const bad = /STOPPED: (.*)/.exec(text);
    return /^Installed: /m.test(text) ? { ok: `Updated to version ${this.version}.` } : bad ? { bad: `The update didn't finish, so this is still version ${this.version}. ${bad[1]}` } : null;
  }
}
module.exports = { Update, newer };
