// Rough guesses: run time from past jobs, a sensible number of cores, and separate pieces in a file.

// ---- size of a calculation ----
// Basis functions for H and for rows 2, 3, 4 and 5 or below. Rough, and only used to compare one job with another.
const SHELLS = [[/^def2-SV/, [5, 14, 18, 31, 32]], [/^def2-TZVPP/, [14, 31, 37, 48, 50]], [/^def2-TZ/, [6, 31, 37, 45, 46]], [/^def2-QZ/, [30, 57, 70, 80, 80]],
  [/pVDZ$/, [5, 14, 18, 40, 40]], [/^aug-cc-pVTZ/, [23, 46, 50, 80, 80]], [/pVTZ$/, [14, 30, 34, 60, 60]], [/pVQZ$/, [30, 55, 59, 90, 90]],
  [/^6-31G/, [2, 15, 19, 30, 30]], [/^6-311/, [6, 22, 30, 45, 45]], [/^pcS/, [14, 37, 45, 60, 60]], [/^r2SCAN-3c/, [6, 24, 30, 36, 36]], [/^wB97X-3c/, [5, 14, 18, 25, 25]]];
const rowOf = (e) => { const z = SYM.indexOf(e) + 1; return z <= 2 ? 0 : z <= 10 ? 1 : z <= 18 ? 2 : z <= 36 ? 3 : 4; };
function functions(els, basis) {
  const t = SHELLS.find((x) => x[0].test(basis)); if (!t) return 0;
  const more = /D$/.test(basis) && /^def2/.test(basis) ? 1.35 : 1;
  return more * Object.entries(els).reduce((a, [e, n]) => a + n * t[1][rowOf(e)], 0);
}
/** A job's sig is "shape charge mult ! keywords [TDn]". */
function readSig(sig) {
  const w = sig.split('! ')[1].split(' '), basis = w.find((x) => SHELLS.some((t) => t[0].test(x))) || '';
  const task = /TD\d+$/.test(sig) ? 'tddft' : w.includes('NMR') ? 'nmr' : w.includes('OptTS') ? 'optts' : w.includes('Opt') && w.includes('Freq') ? 'optfreq' : w.includes('Opt') ? 'opt' : w.includes('Freq') ? 'freq' : 'sp';
  return { meth: w[0], basis, task };
}
const elements = (m) => m.raw.reduce((a, [e]) => { a[e] = (a[e] || 0) + 1; return a; }, {});

// ---- cores ----
const CORES = [1, 2, 4, 6, 8];
const CAFFEINE = { 1: 34.4, 2: 20.7, 4: 12.7, 6: 10.4, 8: 10.3 };     // measured seconds, ORCA 7.0.0, 8-core PC: B3LYP D3BJ def2-SVP single point
const pace = (c) => CAFFEINE[c] || CAFFEINE[8];
/** Past jobs of the same kind, with their time as it would be for this size. */
function alike(past, sig, els, within) {
  const a = readSig(sig), size = functions(els, a.basis);
  return past.map((p) => {
    if (p.sig === sig) return { ...p, same: true, scale: 1 };
    const b = readSig(p.sig), n = functions(p.els, b.basis);
    if (a.meth !== b.meth || a.task !== b.task || !size || !n) return null;
    const r = size / n;
    // Start-up dominates a tiny job, so it says nothing about a bigger one.
    return r > within || r < 1 / within || (Math.min(n, size) < 60 && (r > 1.5 || r < 1 / 1.5)) ? null : { ...p, same: false, scale: r ** (a.task === 'sp' ? 2.5 : 3) };
  }).filter(Boolean);
}
/** Average % of the PC that other programs used during a job, from its { n, sum }. From SLOW up, the job counts as slowed. */
const SLOW = 25, otherUse = (o) => Math.round(o.sum / o.n), slowed = (p) => p.other >= SLOW;
/** { n, why }: how many cores to use. load is the share of the PC that other programs use, or null. */
function suggestCores(past, sig, els, cpus, load) {
  const opts = CORES.filter((c) => c <= (cpus || 8)), atoms = Object.values(els).reduce((a, b) => a + b, 0), top = opts[opts.length - 1];
  let n = Math.min(top, atoms <= 5 ? 2 : atoms <= 12 ? 4 : atoms < 80 ? 6 : 8);
  let why = n === 8 ? 'A molecule this large should gain from every core.' : n === 6 ? 'On your PC, caffeine ran as fast on 6 cores as on 8.' : 'Small molecules gain little from more cores.';
  const best = {};
  alike(past, sig, els, 1.25).filter((p) => !slowed(p)).forEach((p) => { if (opts.includes(p.cores)) best[p.cores] = Math.min(best[p.cores] || Infinity, p.seconds * p.scale); });
  const tried = Object.keys(best).map(Number);
  if (tried.length > 1) { const fast = Math.min(...Object.values(best)); n = Math.min(...tried.filter((c) => best[c] <= fast * 1.1)); why = `It was the best choice in your past jobs like this one, which used ${tried.join(', ').replace(/, (\d+)$/, ' and $1')} cores.`; }
  if (load >= 25 && cpus) {
    const room = Math.max(1, Math.round(cpus * (1 - load / 100))), m = Math.max(...opts.filter((c) => c <= room));
    if (m < n) { n = m; why = `Other programs are using about ${load}% of the PC, which leaves room for ${n === 1 ? 'one core' : n + ' cores'}.`; }
  }
  return { n, why };
}

// ---- time ----
/** Rounded so it doesn't look more exact than it is. */
const roughly = (s) => (s < 50 ? `${Math.max(10, Math.round(s / 10) * 10)} s` : s < 600 ? `${Math.max(1, Math.round(s / 60))} min` : s < 5400 ? `${Math.round(s / 300) * 5} min` : s < 36000 ? `${Math.round(s / 1800) / 2} h` : `${Math.round(s / 3600)} h`);
/** One or two sentences, or '' if no past job is close enough. */
function guessTime(past, sig, els, cores) {
  let near = alike(past, sig, els, 2.5); const same = near.filter((p) => p.same); if (same.length) near = same;
  if (!near.length) return '';
  // Runs from when the PC was busy with something else only count if there's nothing better.
  const calm = near.filter((p) => !slowed(p)), busy = !calm.length, left = busy ? 0 : near.length - calm.length;
  if (!busy) near = calm;
  const note = busy ? ' The PC was busy with other programs then, so it may be faster now.' : left ? ` ${left === 1 ? 'One run' : left + ' runs'} from when the PC was busy ${left === 1 ? 'isn’t' : 'aren’t'} counted.` : '';
  if (!same.length) near = near.sort((a, b) => Math.abs(Math.log(a.scale)) - Math.abs(Math.log(b.scale))).slice(0, 5);
  const small = Object.values(els).reduce((a, b) => a + b, 0) <= 12;       // too small for cores to matter much
  const t = near.map((p) => p.seconds * p.scale * (small ? 1 : pace(cores) / pace(p.cores))).sort((a, b) => a - b), mid = t[Math.floor((t.length - 1) / 2)], slow = t[t.length - 1];
  const from = plural(near.length, 'past job') + (same.length ? ' with the same shape and settings' : ' like this one');
  if (same.length) return `About ${roughly(mid)}, from ${from}.${slow > mid * 2 ? ` It has also taken ${roughly(slow)}, so a busy PC may slow it down.` : ''}${note}`;
  const a = roughly(mid / 2), b = roughly(mid * 2);
  return `Somewhere from ${a} to ${b}, going by ${from}.${note}`;
}

// ---- separate pieces ----
// Covalent radii in Å (Cordero 2008), H to Rn.
const RAD = [0.31, 0.28, 1.28, 0.96, 0.84, 0.76, 0.71, 0.66, 0.57, 0.58, 1.66, 1.41, 1.21, 1.11, 1.07, 1.05, 1.02, 1.06, 2.03, 1.76, 1.7, 1.6, 1.53, 1.39, 1.39, 1.32, 1.26, 1.24, 1.32, 1.22, 1.22, 1.2, 1.19, 1.2, 1.2, 1.16, 2.2, 1.95, 1.9, 1.75, 1.64, 1.54, 1.47, 1.46, 1.42, 1.39, 1.45, 1.44, 1.42, 1.39, 1.39, 1.38, 1.39, 1.4, 2.44, 2.15, 2.07, 2.04, 2.03, 2.01, 1.99, 1.98, 1.98, 1.96, 1.94, 1.92, 1.92, 1.89, 1.9, 1.87, 1.87, 1.75, 1.7, 1.62, 1.51, 1.44, 1.41, 1.36, 1.36, 1.32, 1.45, 1.46, 1.48, 1.4, 1.5, 1.5];
const LOOSE = { Na: 1, K: 1, Rb: 1, Cs: 1, Ca: 2, Sr: 2, Ba: 2 };     // these sit beside a molecule as ions, however close they are
const ION = { ...LOOSE, Li: 1, Mg: 2, Zn: 2, F: -1, Cl: -1, Br: -1, I: -1 };
const plain = (els) => ['C', 'H', ...Object.keys(els).sort()].filter((e, i, a) => els[e] && a.indexOf(e) === i).map((e) => e + (els[e] > 1 ? els[e] : '')).join('');
/** Groups of atoms with no bond between them, largest first: [{ raw, name, q }]. raw keeps the file's own text. */
function pieces(raw) {
  const at = raw.map(([e, ...p]) => [LOOSE[e] ? -9 : RAD[SYM.indexOf(e)], ...p.map(Number)]), group = raw.map((_, i) => i);
  const root = (i) => { while (group[i] !== i) { group[i] = group[group[i]]; i = group[i]; } return i; };
  for (let i = 0; i < at.length; i++) for (let k = i + 1; k < at.length; k++) {
    const a = at[i], b = at[k], d = a[0] + b[0] + 0.4;
    if (d > 0 && (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2 < d * d) group[root(i)] = root(k);
  }
  const by = {}; raw.forEach((a, i) => { (by[root(i)] = by[root(i)] || []).push(a); });
  return Object.values(by).sort((a, b) => b.length - a.length).map((r) => ({ raw: r, name: plain(elements({ raw: r })), q: r.length === 1 ? ION[r[0][0]] || 0 : 0 }));
}
if (typeof module !== 'undefined') module.exports = { functions, readSig, suggestCores, guessTime, pieces };
