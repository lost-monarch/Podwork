// What finished jobs cost, kept apart from the job list so removing a job doesn't lose it.
// Entry: { id, sig, cores, seconds, els: { C: 8, H: 10, ... }, other }. other is the average % of the PC that other programs used, if it's known.
const fs = require('fs'), path = require('path'), store = require('./store');

class History {
  constructor(dataDir) { this.file = path.join(dataDir, 'history.json'); this.list = store.load(this.file, []); if (!Array.isArray(this.list)) this.list = []; }

  /** Adds a finished job once. dir is the job's folder on this Mac. */
  add(j, dir) {
    if (j.state !== 'done' || !j.result || !(j.result.seconds > 0) || this.list.some((x) => x.id === j.remote)) return;
    const els = {};
    try {
      const L = fs.readFileSync(path.join(dir, j.inputs.find((f) => /\.xyz$/.test(f))), 'utf8').split('\n');
      L.slice(2, 2 + +L[0]).forEach((l) => { const e = l.trim().split(/\s+/)[0]; els[e] = (els[e] || 0) + 1; });
    } catch { return; }                              // the folder was moved, so this job can't be used
    this.list.push({ id: j.remote, sig: j.sig, cores: j.cores, seconds: j.result.seconds, els, ...(j.other ? { other: Math.round(j.other.sum / j.other.n) } : {}) });
    this.list = this.list.slice(-1000);
    store.save(this.file, this.list);
  }
}
module.exports = History;
