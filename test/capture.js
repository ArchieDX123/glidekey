// Starts and switches screen capture a few times; fails if the GPU process crashes. Does not touch the mouse.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { app, desktopCapturer, nativeImage, screen } from 'electron';
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'gk-cap-')));
process.env.GLIDEKEY_TEST = '1';
if (process.env.FLAGS) for (const f of process.env.FLAGS.split(' ')) { const [k, v] = f.split('='); app.commandLine.appendSwitch(k, v); }
const wait = ms => new Promise(r => setTimeout(r, ms));
let gone = 0;
app.on('child-process-gone', (_, d) => { if (d.type === 'GPU') { gone++; console.log('  GPU gone', d.exitCode); } });
setTimeout(() => { console.log('timeout'); app.exit(1); }, 30000);
(async () => {
  const { start } = await import('../src/main/main.js');
  const g = await start(), ds = screen.getAllDisplays();
  await wait(500);
  const step = async (n, f) => { const b = gone, t = Date.now(); try { const v = await f(); await wait(900); console.log(n, gone - b ? 'CRASH' : 'ok', v ?? '', Date.now() - t - 900, 'ms'); } catch (e) { console.log(n, 'error', e.message); } };
  if (!process.env.FULL) {
    await step('getSources 0x0', async () => { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }); });
    await step('getSources 16x16', async () => { await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 16, height: 16 } }); });
    await step('overlay', () => g.showOverlay());
    const s = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 16, height: 16 } }); await wait(700);
    for (const x of s) await step('stream ' + x.id, () => g.engine('capture', { sourceId: x.id }));
  }
  await step('full', async () => { await g.ensureCapture(); const a = await g.grab(); return `${a.frame.width}x${a.frame.height} ${a.data.length}`; });
  // The panel must not show up in what the model gets.
  g.settings.save({ style: { background: '#ff00ff', text: '#ff00ff' } });
  g.W.panel.reload(); await wait(600); g.showPanel(false); await g.ensureCapture(); await wait(900);
  const pic = nativeImage.createFromBuffer(Buffer.from((await g.grab()).data, 'base64')).toBitmap();
  let magenta = 0;
  for (let i = 0; i < pic.length; i += 4) if (pic[i] > 200 && pic[i + 1] < 60 && pic[i + 2] > 200) magenta++;
  const own = (await g.W.panel.webContents.capturePage()).toBitmap();
  let real = 0;
  for (let i = 0; i < own.length; i += 4) if (own[i] > 200 && own[i + 1] < 60 && own[i + 2] > 200) real++;
  console.log('panel visible:', g.W.panel.isVisible(), '- panel pixels on it:', real, '- in the screenshot:', magenta);
  if (magenta > 200 || real < 2000) gone++;
  console.log(gone ? 'FAILED' : 'OK'); app.exit(gone ? 1 : 0);
})();
