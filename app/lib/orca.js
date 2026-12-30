// Reads the main numbers from an ORCA output. Follows ccq_results.py, so both give the same answers.
const fs = require('fs'), readline = require('readline');

module.exports = async function readOrca(file) {
  const r = {}, look = [], words = [];
  let freqs = [], ir = [], orb = [], block = '', open = false, scan = false, m;
  for await (const s of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) {
    const t = s.trim();
    if ((m = /^\|\s*\d+>\s*!\s*(.*)/.exec(s))) words.push(m[1].split('#')[0].trim());
    else if (t === 'VIBRATIONAL FREQUENCIES') { block = 'freq'; freqs = []; }
    else if (t === 'IR SPECTRUM') { block = 'ir'; ir = []; }
    else if (t === 'ORBITAL ENERGIES') { block = 'orb'; orb = []; }
    else if (t === 'NORMAL MODES' || t === 'RAMAN SPECTRUM' || t.startsWith('* MULLIKEN')) block = '';
    else if (block === 'freq' && (m = /^\s*\d+:\s+(-?\d+\.\d+)\s+cm\*\*-1/.exec(s))) freqs.push(+m[1]);
    else if (block === 'ir' && (m = /^\s*\d+:\s+(-?\d+\.\d+)\s+\S+\s+(\d+\.\d+)\s+\S+\s+\(/.exec(s))) ir.push([+m[1], +m[2]]);
    else if (block === 'orb' && (m = /^\s*\d+\s+(\d\.\d+)\s+-?\d+\.\d+\s+(-?\d+\.\d+)/.exec(s))) orb.push([+m[1], +m[2]]);
    else if (s.includes('SPIN UP ORBITALS')) open = true;
    else if ((m = /^\s*Program Version\s+(\S+)/.exec(s))) r.version = m[1];
    else if ((m = /^\s*FINAL SINGLE POINT ENERGY.*?\s(-?\d+\.\d+)/.exec(s))) r.energy = +m[1];
    else if ((m = /^\s*Final Gibbs free energy\s+\.+\s+(-?\d+\.\d+)/.exec(s))) r.gibbs = +m[1];
    else if ((m = /^\s*Magnitude \(Debye\)\s+:\s+(-?\d+\.\d+)/.exec(s))) r.dipole = +m[1];
    else if (s.includes('THE OPTIMIZATION HAS CONVERGED')) r.optimized = true;
    else if (s.includes('did not converge but reached the maximum number')) r.optimized = false;
    else if (/SCF NOT CONVERGED|wavefunction not fully converged/i.test(s)) r.scf = true;
    else if (s.includes('RELAXED SURFACE SCAN')) scan = true;
    else if ((m = /^\s*TOTAL RUN TIME: (\d+) days (\d+) hours (\d+) minutes (\d+) seconds/.exec(s))) r.seconds = ((+m[1] * 24 + +m[2]) * 60 + +m[3]) * 60 + +m[4];
  }
  if (freqs.length) {
    r.imaginary = freqs.filter((x) => x < 0);
    const want = /\bOptTS\b|\bNEB-TS\b/i.test(words.join(' ')) ? 1 : 0, n = r.imaginary.length;
    if (n !== want) look.push(`${n} imaginary mode${n === 1 ? '' : 's'}, expected ${want}`);
  }
  if (ir.length) r.peaks = ir.filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const full = orb.filter((o) => o[0] > 0).map((o) => o[1]), empty = orb.filter((o) => o[0] === 0).map((o) => o[1]);
  if (full.length && empty.length && !open) r.gap = Math.min(...empty) - Math.max(...full);
  if (r.optimized === false) look.push('the geometry didn\'t converge');
  if (r.scf) look.push('the SCF had trouble converging');
  if (scan) look.push('scan: the energy shown is only the last point');
  if (!('energy' in r)) look.push('no final energy found');
  r.look = look;
  return r;
};
