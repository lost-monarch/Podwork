// The chemistry the window knows: methods, basis sets, solvents, presets, and how to read an .xyz file.
const SYM = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn'.split(' ');
const COL = { H: '#ffffff', C: '#4a5554', N: '#3a66d6', O: '#d8402b', S: '#e5bd21', F: '#6cc36c', Cl: '#3fae49', Br: '#8f3b1f', P: '#e58a21' };
// kw: ORCA keyword. own: the method brings its own dispersion. comp: it brings its basis set too.
const METH = {
  b3lyp: { t: 'B3LYP', kw: 'B3LYP' },
  b3lypg: { t: 'B3LYP (Gaussian)', kw: 'B3LYP/G' },
  r2scan3c: { t: 'r2SCAN-3c', kw: 'r2SCAN-3c', own: 1, comp: 1 },
  pbe0: { t: 'PBE0', kw: 'PBE0' },
  wb97xd4: { t: 'ωB97X-D4', kw: 'wB97X-D4', own: 1 },
  wb97mv: { t: 'ωB97M-V', kw: 'wB97M-V', own: 1 },
  cam: { t: 'CAM-B3LYP', kw: 'CAM-B3LYP' },
  tpss: { t: 'TPSS', kw: 'TPSS' },
  wb97x3c: { t: 'ωB97X-3c', kw: 'wB97X-3c', own: 1, comp: 1 },
  ccsdt: { t: 'DLPNO-CCSD(T)', kw: 'DLPNO-CCSD(T)', own: 1, cc: 1 },
};
const BASIS = ['def2-SVP', 'def2-SVPD', 'def2-TZVP', 'def2-TZVPD', 'def2-TZVPP', 'def2-QZVP', 'def2-QZVPP', 'cc-pVDZ', 'cc-pVTZ', 'cc-pVQZ', 'aug-cc-pVTZ', '6-31G(d)', '6-311+G(d,p)', 'pcSseg-2'];
const DIFFUSE = /D$|\+|^aug/, SMALL = /SVP|DZ|^6-31|^pcS/;
const family = (b) => (/^def2.*D$/.test(b) ? 'def2 with diffuse' : /^def2/.test(b) ? 'def2' : /^aug/.test(b) ? 'aug-cc-pV' : /^cc/.test(b) ? 'cc-pV' : /^6-/.test(b) ? 'Pople' : 'pcSseg');
const SOLV = [['', 'None (gas)'], ['water', 'Water'], ['DMSO', 'DMSO'], ['methanol', 'Methanol'], ['acetonitrile', 'Acetonitrile'], ['chloroform', 'Chloroform'], ['toluene', 'Toluene'], ['ethanol', 'Ethanol'], ['acetone', 'Acetone'], ['dichloromethane', 'Dichloromethane'], ['THF', 'THF'], ['DMF', 'DMF'], ['hexane', 'Hexane']];
const TASK = {
  optfreq: { t: 'Opt + Freq', kw: 'Opt Freq', f: 'optfreq' }, opt: { t: 'Opt', kw: 'Opt', f: 'opt' }, freq: { t: 'Freq', kw: 'Freq', f: 'freq' },
  sp: { t: 'Single point', kw: '', f: 'sp' }, tddft: { t: 'TD-DFT', kw: '', f: 'tddft' }, nmr: { t: 'NMR', kw: 'NMR', f: 'nmr' }, optts: { t: 'TS Opt + Freq', kw: 'OptTS Freq', f: 'ts' },
};
const S = (k, m = 'main', b = 'def2-TZVP') => ({ k, m, b });
const PRESETS = [
  { id: 'p1', name: 'Opt + Freq', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optfreq')] },
  { id: 'p2', name: 'Single point', meth: 'wb97mv', basis: 'def2-TZVP', steps: [S('sp')] },
  { id: 'p3', name: 'TD-DFT', meth: 'cam', basis: 'def2-TZVP', steps: [S('tddft')] },
  { id: 'p4', name: 'NMR', meth: 'tpss', basis: 'pcSseg-2', steps: [S('nmr')] },
  { id: 'p5', name: 'TS Opt + Freq', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optts')] },
  { id: 'p6', name: 'Opt + Freq → Single point', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optfreq'), S('sp', 'wb97mv')] },
  { id: 'p7', name: 'Opt + Freq → TD-DFT', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optfreq'), S('tddft', 'cam')] },
  { id: 'p8', name: 'Opt + Freq → NMR', meth: 'b3lyp', basis: 'def2-SVP', steps: [S('optfreq'), S('nmr', 'tpss', 'pcSseg-2')] },
];
// Connections
const DEV = {
  pc: { t: 'PC', sub: 'Runs ORCA. Its address, port and MAC address are saved only on this Mac.', cmd: 'ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub', steps: [['Reach it', 'It answered at'], ['Sign in', 'Signed in with your key as'], ['Find the job receiver', 'The job receiver is installed'], ['Find ORCA', 'ORCA is installed']] },
};
const FIELDS = [['host', 'Address', 'IP address or name'], ['port', 'Port', ''], ['away', 'Address away from home (optional)', 'Tried when the first one doesn’t answer'], ['user', 'Username', 'Your Ubuntu username on the PC'], ['key', 'SSH key file on this Mac', 'The app stores where the key is, never a password'], ['mac', 'MAC address (optional)', 'Used to wake the PC when it’s asleep'], ['ram', 'Memory for Ubuntu (GB)', 'The app warns you before a job goes over this']];
const BLANK = { host: '', port: '2222', away: '', user: '', key: '~/.ssh/orca_jobs', mac: '', ram: '24', trusted: '', cpus: 0 };
const copy = (x) => JSON.parse(JSON.stringify(x));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const sign = (q) => (q > 0 ? '+' + q : q < 0 ? '−' + -q : '0');
const slug = (s) => s.toLowerCase().replace('ω', 'w').replace(/\(gaussian\)/, 'g').replace(/[^a-z0-9]+/g, '');

/** atoms: [symbol, x, y, z] with the coordinates as the text they had in the file, so none are rounded. */
function molecule(id, name, raw) {
  const atoms = raw.map(([e, ...p]) => [e, ...p.map(Number)]), xyz = `${raw.length}\n${name}\n${raw.map(([e, ...p]) => `${e.padEnd(3)}${p.map((x) => ' ' + x.padStart(14)).join('')}\n`).join('')}`;
  const n = {}; let z = 0;
  atoms.forEach(([e]) => { n[e] = (n[e] || 0) + 1; z += SYM.indexOf(e) + 1; });
  const order = Object.keys(n).sort((a, b) => (n.C ? (b === 'C') - (a === 'C') || (b === 'H') - (a === 'H') : 0) || a.localeCompare(b));
  const formula = order.map((e) => e + (n[e] > 1 ? String(n[e]).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]) : '')).join('');
  const span = (i) => { const v = atoms.map((a) => a[i]); return [Math.min(...v), Math.max(...v)]; };
  const ax = [1, 2, 3].map((i) => [i, ...span(i)]).sort((a, b) => b[2] - b[1] - (a[2] - a[1]));
  const [X, Y, Z] = ax.map((a) => a[0]);
  const small = atoms.length <= 200, w = ax[0][2] - ax[0][1] + 2, h = ax[1][2] - ax[1][1] + 2;
  const rad = (e) => (e === 'H' ? 0.31 : SYM.indexOf(e) < 10 ? 0.72 : SYM.indexOf(e) < 18 ? 1.05 : 1.4), bonds = [];
  if (small) atoms.forEach((a, i) => atoms.slice(i + 1).forEach((b) => { if (Math.hypot(a[1] - b[1], a[2] - b[2], a[3] - b[3]) < 1.3 * (rad(a[0]) + rad(b[0]))) bonds.push({ a: a[X], b: a[Y], c: b[X], d: b[Y] }); }));
  return { id, name, raw, xyz, formula, z, count: atoms.length, q: 0, mult: 1, bonds, vb: `${ax[0][1] - 1} ${ax[1][1] - 1} ${w} ${h}`,
    dots: small ? atoms.slice().sort((a, b) => a[Z] - b[Z]).map((a) => ({ x: a[X], y: a[Y], r: a[0] === 'H' ? 0.32 : 0.55, f: COL[a[0]] || '#b58bd0' })) : [] };
}
/** { atoms, more } from an .xyz file, or null. more says the file holds further structures. */
function readXyz(text) {
  const L = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/), n = parseInt(L[0], 10);
  if (!/^\s*\d+\s*$/.test(L[0]) || !(n > 0)) return null;
  const num = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const atoms = L.slice(2, 2 + n).map((l) => { const p = l.trim().split(/\s+/); let e = p[0] || ''; e = /^\d+$/.test(e) ? SYM[e - 1] || '' : e.charAt(0).toUpperCase() + e.slice(1).toLowerCase(); return [e, p[1], p[2], p[3]]; });
  if (atoms.length !== n || !atoms.every((a) => SYM.includes(a[0]) && a.slice(1).every((x) => num.test(x || '')))) return null;
  return { atoms, more: L.slice(2 + n).some((l) => l.trim()) };
}
const WATER = [['O', '0.0000', '0.0000', '0.1173'], ['H', '0.0000', '0.7572', '-0.4692'], ['H', '0.0000', '-0.7572', '-0.4692']];
