// Talks to the PC over SSH, using the ssh programs that come with macOS.
// The key on the PC is tied to ccq_agent.py, so it can only send that script's commands.
const { spawn } = require('child_process');
const crypto = require('crypto'), dgram = require('dgram'), fs = require('fs'), net = require('net'), os = require('os'), path = require('path');
const { badDevice } = require('./check');

class Problem extends Error { constructor(kind, message) { super(message); this.kind = kind; } }   // kind: offline, settings, stranger, signin, agent
const expand = (p) => p.trim().replace(/^~(?=\/|$)/, os.homedir());

function run(cmd, args, { input, output, timeout = 60000 } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['pipe', output ? fs.openSync(output, 'w') : 'pipe', 'pipe'] });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => { late = true; p.kill('SIGKILL'); }, timeout);
    if (p.stdout) p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { err = (err + b).slice(-8000); });
    p.stdin.on('error', () => {});                    // the other side may stop listening early
    p.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out, err: String(e.message), late }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err, late }); });
    if (input) { const f = fs.createReadStream(input); f.on('error', () => p.kill()); f.pipe(p.stdin); } else p.stdin.end();
  });
}

const knock = (host, port, ms = 4000) => new Promise((resolve) => {
  const s = net.connect({ host, port: +port });
  const end = (e) => { s.destroy(); resolve(e); };
  s.setTimeout(ms, () => end('ETIMEDOUT'));
  s.on('connect', () => end(''));
  s.on('error', (e) => end(e.code || 'ERROR'));
});

class Device {
  /** get() returns the current settings: host, away, port, user, key, mac, trusted (the device's public key). */
  constructor(name, get, dataDir) { this.name = name; this.get = get; this.known = path.join(dataDir, `known_${name}`); this.last = null; }

  settings() {
    const d = this.get(), bad = badDevice(d);
    if (bad) throw new Problem('settings', `Finish the PC's settings in Connections first. ${bad}`);
    return d;
  }

  /** The first address that answers. */
  async address() {
    const d = this.settings(), id = [d.host, d.away, d.port].join(' ');
    if (this.last && this.last.id === id && Date.now() - this.last.at < 60000) return this.last.host;
    this.last = null;
    const why = [];
    for (const host of [d.host, d.away].map((x) => (x || '').trim()).filter(Boolean)) {
      const e = await knock(host, d.port);
      if (!e) { this.last = { id, host, at: Date.now() }; return host; }
      why.push([host, e]);
    }
    const tried = why.map((w) => w[0]).join(' or '), codes = why.map((w) => w[1]);
    if (codes.includes('ECONNREFUSED')) throw new Problem('offline', `The PC is on, but nothing is listening on port ${d.port}. Ubuntu may not be running, or the setup script hasn't been run.`);
    if (codes.every((c) => c === 'ENOTFOUND' || c === 'EAI_AGAIN')) throw new Problem('offline', `Couldn't find a device called ${tried}. Check the address.`);
    const mac = codes.includes('EHOSTUNREACH') && process.platform === 'darwin' ? ' If the address is right, turn on Podwork in System Settings, under Privacy & Security, Local Network.' : '';
    throw new Problem('offline', `No answer at ${tried}, port ${d.port}. The PC may be asleep or off, or its firewall may be blocking this Mac.${mac}`);
  }

  /** The device's identity, to show before the first sign-in. */
  async identity() {
    const d = this.settings(), host = await this.address();
    const r = await run('ssh-keyscan', ['-T', '8', '-p', String(+d.port), '-t', 'ed25519', host], { timeout: 15000 });
    const m = /\sssh-ed25519\s+([A-Za-z0-9+/=]+)/.exec(r.out);
    if (!m) throw new Problem('offline', 'Something answered, but it didn\'t identify itself as an SSH server.');
    return { key: m[1], fingerprint: 'SHA256:' + crypto.createHash('sha256').update(Buffer.from(m[1], 'base64')).digest('base64').replace(/=+$/, '') };
  }

  async ssh(words, opts = {}) {
    const d = this.settings(), key = expand(d.key);
    if (!fs.existsSync(key)) throw new Problem('settings', `There's no key file at ${d.key}. Create one in Connections.`);
    if (!d.trusted) throw new Problem('settings', 'Test the PC in Connections first, so you can confirm it\'s the right device.');
    const host = await this.address();
    fs.writeFileSync(this.known, `orca-${this.name} ssh-ed25519 ${d.trusted}\n`, { mode: 0o600 });
    const o = (x) => ['-o', x];
    const r = await run('ssh', ['-F', '/dev/null', '-T', '-p', String(+d.port), '-i', key, ...o('BatchMode=yes'), ...o('IdentitiesOnly=yes'), ...o('StrictHostKeyChecking=yes'),
      ...o(`UserKnownHostsFile="${this.known}"`), ...o('GlobalKnownHostsFile=/dev/null'), ...o('UpdateHostKeys=no'), ...o(`HostKeyAlias=orca-${this.name}`), ...o('HostKeyAlgorithms=ssh-ed25519'),
      ...o('ConnectTimeout=10'), ...o('ServerAliveInterval=15'), ...o('ServerAliveCountMax=3'), ...o('LogLevel=ERROR'), '-l', d.user.trim(), host, words.join(' ')], opts);
    if (r.code === 0) return r;
    this.last = null;
    if (/host key verification failed|identification has changed/i.test(r.err)) throw new Problem('stranger', 'The device at this address isn\'t the one you confirmed. If you reinstalled the PC, press Test and compare the new fingerprint. Otherwise check the address.');
    if (/permission denied/i.test(r.err)) throw new Problem('signin', `The PC didn't accept this Mac's key for the user ${d.user.trim()}. Add the key to the PC, and check the username.`);
    if (/passphrase|invalid format|bad permissions|load key/i.test(r.err)) throw new Problem('signin', `The key file ${d.key} can't be used. ${r.err.trim().split('\n').pop()}`);
    if (/connect to (host|address)/i.test(r.err)) await this.address();      // says why in plain words if it's still unreachable
    throw new Problem('offline', r.late ? 'The PC stopped answering partway through.' : `The connection to the PC was lost. ${r.err.trim().split('\n').pop() || ''}`.trim());
  }

  /** One command to ccq_agent.py. Every answer is one line of JSON. */
  async ask(words, opts) {
    const r = await this.ssh(words, opts);
    let reply;
    try { reply = JSON.parse(r.out.trim().split('\n').pop()); } catch { throw new Problem('agent', 'Signed in, but the job receiver didn\'t answer. Run the PC setup script again.'); }
    if (reply.error && !('state' in reply)) throw new Problem('agent', reply.error);
    return reply;
  }

  /** Send a wake-up packet to every network this Mac is on. */
  async wake() {
    const mac = (this.get().mac || '').trim();
    if (!mac) return false;
    const m = Buffer.from(mac.replace(/[:-]/g, ''), 'hex'), packet = Buffer.concat([Buffer.alloc(6, 255), ...Array(16).fill(m)]);
    const to = new Set(['255.255.255.255']);
    Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).forEach((i) => {
      const a = i.address.split('.').map(Number), k = i.netmask.split('.').map(Number);
      to.add(a.map((x, n) => (x & k[n]) | (~k[n] & 255)).join('.'));
    });
    const s = dgram.createSocket('udp4');
    try {
      await new Promise((ok, no) => { s.on('error', no); s.bind(0, () => { s.setBroadcast(true); ok(); }); });
      const sent = await Promise.all([...to].map((h) => new Promise((ok) => s.send(packet, 9, h, (e) => ok(!e)))));
      return sent.some(Boolean);
    } catch { return false; } finally { try { s.close(); } catch { /* already closed */ } }
  }
}

/** This Mac's public key, creating the pair if asked. Never replaces a key that exists. */
async function publicKey(file, create) {
  const key = expand(file);
  if (!fs.existsSync(key)) {
    if (!create) return { exists: false };
    fs.mkdirSync(path.dirname(key), { recursive: true, mode: 0o700 });
    const r = await run('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'orca-jobs-mac', '-f', key]);
    if (r.code !== 0) throw new Problem('settings', `Couldn't create the key. ${r.err.trim()}`);
  }
  if (fs.existsSync(key + '.pub')) return { exists: true, line: fs.readFileSync(key + '.pub', 'utf8').trim() };
  const r = await run('ssh-keygen', ['-y', '-P', '', '-f', key]);
  return { exists: true, line: r.code === 0 ? r.out.trim() : '' };
}

module.exports = { Device, Problem, publicKey, expand, run };
