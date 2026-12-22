// macOS only: shows which mouse and keyboard events reach a separate window, and which windows are on screen.
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { app, screen, systemPreferences } from 'electron';
const wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(1), 40000);
app.whenReady().then(async () => {
  const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
  const n = await import('../src/main/mac.js');
  const target = spawn(process.execPath, ['test/target.js'], { env: { ...process.env, TARGET_PORT: 45872, TARGET_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'probe-')) }, stdio: 'ignore' });
  const look = async () => { try { return await (await fetch('http://127.0.0.1:45872')).json(); } catch (e) { return String(e); } };
  for (let i = 0; i < 40 && typeof (await look()) === 'string'; i++) await wait(200);
  await wait(500);
  const report = async s => console.log(s, JSON.stringify({ look: await look(), cursor: n.cursor(), front: n.processName(n.foreground()), frontPid: n.foreground(), under: n.processName(n.windowAt(...n.cursor())), underPid: n.windowAt(...n.cursor()), target: target.pid }));
  const shot = f => { try { execFileSync('/usr/sbin/screencapture', ['-x', path.join(OUT, f)]); } catch (e) { console.log(e.message); } };
  console.log('trusted', systemPreferences.isTrustedAccessibilityClient(false), 'screen', systemPreferences.getMediaAccessStatus('screen'), JSON.stringify(screen.getPrimaryDisplay().bounds));
  await report('start'); shot('probe1.png');
  n.moveTo(200, 330); await wait(100); await report('moved');
  n.mouseDown(); await wait(60); n.mouseUp(); await wait(300); await report('clicked');
  n.typeChar('a'); await wait(300); await report('typed');
  console.log('focus', n.focusWindow(target.pid)); await wait(300); await report('focused');
  n.mouseDown(); await wait(60); n.mouseUp(); await wait(300); n.typeChar('b'); await wait(300); await report('clicked+typed'); shot('probe2.png');
  n.moveTo(500, 650); await wait(50); n.wheel(-3); await wait(700); await report('scrolled'); shot('probe3.png');
  target.kill(); app.exit();
});
