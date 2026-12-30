// Podwork: the part that runs outside the window. It owns the files, the SSH connection and the job list.
const { app, BrowserWindow, Menu, Notification, clipboard, dialog, ipcMain, net, shell } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { Device, publicKey } = require('./lib/device'), { Direct } = require('./lib/direct'), store = require('./lib/store'), History = require('./lib/history');
const { Update } = require('./lib/update'), { bundled, updatePc, DIR: PCFILES } = require('./lib/pcqueue'), about = require('./package.json');

app.setPath('userData', process.env.ORCA_JOBS_DATA || path.join(app.getPath('appData'), 'ORCA Jobs'));     // the name from before Podwork, kept so nothing gets lost
const only = app.requestSingleInstanceLock();
if (!only) app.quit();

let win = null, settings, direct, pc, past, update, news;
const dataDir = () => app.getPath('userData');
const settingsFile = () => path.join(dataDir(), 'settings.json');
const resultsDir = () => process.env.ORCA_JOBS_RESULTS || path.join(os.homedir(), 'ORCA Jobs');
const tell = (name, ...data) => { if (win && !win.isDestroyed()) win.webContents.send(name, ...data); };

function open() {
  if (win) { if (win.isMinimized()) win.restore(); return win.focus(); }
  win = new BrowserWindow({ width: 1400, height: 880, minWidth: 900, minHeight: 600, title: 'Podwork', backgroundColor: '#ffffff', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());       // a file dropped outside the box must not replace the window
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

// Every answer to the window is { ok } or { error }, so a problem is always shown in words.
const handle = (name, fn) => ipcMain.handle(name, async (_, ...a) => { try { return { ok: await fn(...a) }; } catch (e) { return { error: e.message, kind: e.kind || '' }; } });

// ---- the app that opens results ----
/** Avogadro, if it's in one of the usual places. */
const avogadro = () => ['/Applications', path.join(os.homedir(), 'Applications')].flatMap((d) => ['Avogadro2.app', 'Avogadro.app'].map((n) => path.join(d, n))).find((f) => fs.existsSync(f)) || '';
async function pickViewer() {
  const r = await dialog.showOpenDialog(win, { title: 'Choose an app', message: 'Choose the app that should open results.', buttonLabel: 'Choose', defaultPath: '/Applications', properties: ['openFile'], filters: [{ name: 'Apps', extensions: ['app'] }] });
  return r.canceled ? '' : r.filePaths[0];
}
function openResult(id, viewer) {
  const j = direct.find(id), f = path.join(direct.dir(j), `${j.stem}.out`);
  if (!fs.existsSync(f)) throw new Error('The output file has been moved or deleted.');
  if (!/^\/.*\.app$/.test(viewer) || !fs.existsSync(viewer)) throw Object.assign(new Error('That app has been moved or deleted. Choose one again.'), { kind: 'viewer' });
  return new Promise((ok, no) => execFile('open', ['-a', viewer, f], (e) => (e ? no(new Error(`${path.basename(viewer, '.app')} couldn't open this file.`)) : ok(true))));
}

function setUp() {
  settings = store.load(settingsFile(), {});
  past = new History(dataDir());
  pc = new Device('pc', () => (settings.conn && settings.conn.pc) || {}, dataDir());
  direct = new Direct({ device: pc, dataDir: dataDir(), resultsDir, changed: (jobs) => tell('jobs', jobs, past.list),
    finished: (j) => {
      past.add(j, direct.dir(j)); tell('jobs', direct.jobs, past.list);
      if (j.state === 'cancelled' || !Notification.isSupported()) return;
      const n = new Notification({ title: `${j.mol}: ${j.state === 'done' ? 'finished' : 'failed'}`, body: j.what });
      n.on('click', open); n.show();
    },
    ...(process.env.ORCA_JOBS_POLL ? { poll: +process.env.ORCA_JOBS_POLL, retry: +process.env.ORCA_JOBS_POLL * 2 } : {}) });

  direct.jobs.slice().reverse().forEach((j) => past.add(j, direct.dir(j)));      // jobs from before 1.1

  const root = path.resolve(__dirname, '..', '..', '..');                         // NAME.app/Contents/Resources/app
  update = new Update({ fetch: (...a) => net.fetch(...a), base: about.updates, key: about.updateKey, version: about.version, bundle: root.endsWith('.app') ? root : '', dataDir: dataDir() });
  news = update.outcome();

  handle('check', () => update.check());
  handle('update', async () => { await update.install(); setTimeout(() => app.quit(), 300); });
  handle('pcfiles', async () => { const e = await shell.openPath(PCFILES); if (e) throw new Error('Couldn\'t open the folder.'); });
  handle('updatepc', () => { if (direct.active().length) throw new Error('A job is still on its way or running. Update the PC when it\'s done.'); return updatePc(pc, dataDir()); });
  handle('load', () => ({ avogadro: avogadro(), version: about.version, pcNew: bundled(), news, settings, jobs: direct.jobs, past: past.list, results: resultsDir().replace(os.homedir(), '~') }));
  handle('save', (x) => { settings = x; store.save(settingsFile(), settings); pc.last = null; });
  handle('send', (job) => { pc.settings(); if (!settings.conn.pc.trusted) throw new Error('Test the PC in Connections first, so you can confirm it\'s the right device.'); return direct.add(job); });
  handle('cancel', (id) => direct.cancel(id));
  handle('again', (id) => direct.again(id));
  handle('remove', (id) => direct.remove(id));
  handle('tail', (id) => direct.tail(id));
  handle('folder', async (id) => { const e = await shell.openPath(direct.dir(direct.find(id))); if (e) throw new Error('That folder has been moved or deleted.'); });
  handle('open', openResult);
  handle('pickviewer', pickViewer);
  handle('identity', () => { pc.last = null; return pc.identity(); });
  handle('ping', () => pc.ask(['ping']));
  // How busy the PC is. cpu is null when the PC's job receiver is older than this feature.
  handle('busy', async () => {
    const p = await pc.ask(['ping']);
    const version = p.version || 0;
    if (p.busy) return { version, job: true, cpu: null, top: [] };
    try { const x = await pc.ask(['load'], { timeout: 20000 }); return { version, job: false, cpu: Math.round(x.cpu), top: x.top || [] }; } catch (e) {
      if (e.kind !== 'agent') throw e;
      return { version, job: false, cpu: null, top: [], old: /unknown command/.test(e.message) };
    }
  });
  handle('wake', async () => { if (!await pc.wake()) throw new Error('Couldn\'t send the wake-up signal. Check the MAC address and this Mac\'s network.'); });
  handle('key', (file, create) => publicKey(file, create));
  handle('copy', (text) => clipboard.writeText(String(text)));
  direct.start();
}

app.on('second-instance', open);
app.on('activate', open);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => direct && direct.stop());
if (only) app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] }, { role: 'windowMenu' }]));
  setUp(); open();
});
