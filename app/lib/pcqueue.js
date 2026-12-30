// The PC's job receiver comes with each version of this app, in the "pc" folder. This sends it over when the PC has an older one.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { Problem } = require('./device'), tar = require('./tar');
const DIR = path.join(__dirname, '..', 'pc'), FILES = ['ccq_agent.py', 'ccq_sleep.ps1'];

/** The version that came with this app, or 0 if none did. */
function bundled(dir = DIR) { try { return +/^VERSION = (\d+)/m.exec(fs.readFileSync(path.join(dir, FILES[0]), 'utf8'))[1]; } catch { return 0; } }

/** Sends it. The PC refuses while any job is running or waiting, and keeps the old one if the new one doesn't work.
 *  { updated, helper }: helper is "needs setup" when the part in Windows changed too, which only pc-setup.ps1 can replace. */
async function updatePc(device, dataDir, dir = DIR) {
  const body = tar(FILES.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')])), sum = crypto.createHash('sha256').update(body).digest('hex'), file = path.join(dataDir, 'pc-update.tar');
  fs.writeFileSync(file, body);
  try { return await device.ask(['update', sum], { input: file, timeout: 120000 }); } catch (e) {
    if (e.kind === 'agent' && /busy/.test(e.message)) throw new Problem('agent', 'The PC has a job running or waiting. Update it when that\'s done.');
    if (e.kind === 'agent' && /unknown command/.test(e.message)) throw new Problem('agent', 'The PC\'s job receiver is too old to update from here. Run the PC setup once more.');
    throw e;
  } finally { fs.rmSync(file, { force: true }); }
}
module.exports = { bundled, updatePc, DIR };
