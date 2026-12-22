// Renders src/renderer/logo.svg to the PNG files used by Windows and macOS.
import fs from 'node:fs';
import { app, BrowserWindow } from 'electron';
// No top-level await: Electron only becomes ready after this module has loaded.
app.whenReady().then(async () => {
const w = new BrowserWindow({ width: 1024, height: 1024, frame: false, transparent: true, show: false, useContentSize: true, webPreferences: { offscreen: true } });
const svg = fs.readFileSync('src/renderer/logo.svg').toString('base64');
await w.loadURL('data:text/html,' + encodeURIComponent(`<style>*{margin:0}html{background:transparent;overflow:hidden}</style><img width=1024 height=1024 src="data:image/svg+xml;base64,${svg}">`));
await new Promise(r => setTimeout(r, 400));
const png = (await w.webContents.capturePage()).resize({ width: 1024, height: 1024 });
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.png', png.toPNG());
fs.writeFileSync('src/renderer/icon.png', png.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
app.exit();
});
