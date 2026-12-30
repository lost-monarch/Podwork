// Small JSON files, replaced in one step so a crash can't leave half a file.
const fs = require('fs');
module.exports = {
  load(file, fallback) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
    try { return JSON.parse(text); } catch { fs.copyFileSync(file, `${file}.damaged-${Date.now()}`); return fallback; }
  },
  save(file, data) {
    fs.writeFileSync(file + '.new', JSON.stringify(data, null, 1), { mode: 0o600 });
    fs.renameSync(file + '.new', file);
  },
};
