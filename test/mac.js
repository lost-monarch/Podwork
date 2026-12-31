const { _electron } = require('playwright-core');
(async () => {
  const app = await _electron.launch({ executablePath: '/Applications/Podwork.app/Contents/MacOS/Electron', args: [] }), w = await app.firstWindow();
  w.setDefaultTimeout(15000);
  await w.waitForTimeout(3000);
  const ok = w.locator('[role=dialog] button').last(); if (await ok.count()) { console.log('notice:', (await w.locator('[role=dialog]').innerText()).slice(0, 80)); await ok.click(); }
  await w.evaluate(async () => { const s = (await window.mac.load()).ok.settings; await window.mac.save({ ...s, seen: true, prefs: { ...(s.prefs || {}), project: 'kept' } }); });
  await w.getByText('is available').waitFor(); await w.screenshot({ path: '/tmp/shots/offer.png' });
  const gone = new Promise((r) => app.on('close', r));
  await w.getByRole('button', { name: 'Update', exact: true }).click();
  await Promise.race([gone, new Promise((_, no) => setTimeout(() => no(new Error('the app never quit to update')), 150000))]);
  console.log('PASS the app quit to be replaced');
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
