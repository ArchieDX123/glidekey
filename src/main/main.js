import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, Tray, clipboard, desktopCapturer, globalShortcut, ipcMain, nativeImage, nativeTheme, net, protocol, screen, session, shell, systemPreferences } from 'electron';
import * as settings from './settings.js';
import * as native from './native.js';
import { fitImage, findApp } from './geometry.js';
import { Computer, sleep } from './computer.js';
import { Agent, systemPrompt } from './agent.js';
import { createSession } from './providers/index.js';
import { api, net as http } from './providers/http.js';
import { provider, usesNormalizedCoords } from './providers/catalog.js';
import * as speech from './speech.js';
import { strings } from '../renderer/i18n.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEV_VISIBLE = !!process.env.GLIDEKEY_CAPTURABLE; // lets tests take pictures of the windows
const t = k => strings[settings.language()][k] ?? strings.en[k] ?? k;

// Chromium probes the hardware video codecs when a capture starts, which crashes the GPU process on some drivers.
// Glidekey reads raw frames and never needs them.
app.commandLine.appendSwitch('disable-accelerated-video-decode');
app.commandLine.appendSwitch('disable-accelerated-video-encode');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!process.env.GLIDEKEY_TEST && !app.requestSingleInstanceLock()) app.exit();
app.on('second-instance', () => showPanel(true));
app.on('window-all-closed', () => {});

const W = {};                   // panel, overlay, engine, settings
let agent, computer, tray, displayId, previousWindow = 0, composing = false, listening = false, confirmation = null, streamTimer, escTimer, lastEsc = 0, spokeAt = 0;

// ---------- windows ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
function serveApp() {
  protocol.handle('app', async req => {
    const rel = decodeURIComponent(new URL(req.url).pathname);
    const file = path.join(ROOT, rel);
    const allowed = [path.join(ROOT, 'src', 'renderer')].some(d => file.startsWith(d + path.sep));
    if (!allowed) return new Response('not found', { status: 404 });
    try {
      return new Response(await fs.readFile(file), { headers: {
        'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless', 'cross-origin-resource-policy': 'same-origin',
        'content-security-policy': "default-src 'self'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:",
      } });
    } catch { return new Response('not found', { status: 404 }); }
  });
}
function makeWindow(name, opts) {
  const w = new BrowserWindow({
    show: false, title: 'Glidekey', icon: path.join(ROOT, 'src', 'renderer', 'icon.png'), autoHideMenuBar: true, ...opts,
    webPreferences: { preload: path.join(ROOT, 'src', 'main', 'preload.cjs'), sandbox: true, contextIsolation: true, backgroundThrottling: false, ...opts.webPreferences },
  });
  w.setMenu(null);
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', e => e.preventDefault());
  // Invisible in screenshots, so the model never sees or operates Glidekey itself.
  if (name !== 'engine' && !DEV_VISIBLE) w.setContentProtection(true);
  w.loadURL(`app://glidekey/src/renderer/${name}.html`);
  W[name] = w;
  return w;
}
const send = (name, channel, data) => { const w = W[name]; if (w && !w.isDestroyed()) w.webContents.send(channel, data); };
const loaded = w => new Promise(r => (w.webContents.isLoadingMainFrame() ? w.webContents.once('did-finish-load', r) : r()));

const PANEL_W = 656;
function createPanel() {
  const w = makeWindow('panel', { width: PANEL_W, height: 92, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.on('moved', snapPanel);
  w.on('blur', () => { composing = false; });
  placePanel();
}
function placePanel(height = W.panel.getBounds().height) {
  const { workArea: a } = screen.getDisplayMatching(W.panel.isVisible() ? W.panel.getBounds() : activeDisplay().bounds);
  const x = { left: a.x + 8, right: a.x + a.width - PANEL_W - 8 }[settings.get().corner] ?? Math.round(a.x + (a.width - PANEL_W) / 2);
  W.panel.setBounds({ x, y: a.y + 4, width: PANEL_W, height: Math.min(height, a.height - 40) });
}
/** Dropped anywhere: snap to top left, top centre or top right of that monitor. */
function snapPanel() {
  const b = W.panel.getBounds(), { workArea: a } = screen.getDisplayMatching(b);
  const c = (b.x + b.width / 2 - a.x) / a.width;
  settings.save({ corner: c < 0.36 ? 'left' : c > 0.64 ? 'right' : 'center' });
  placePanel();
}
function rememberForeground() {
  const h = native.foreground();
  if (h && native.pidOf(h) !== process.pid) previousWindow = h;
}
function showPanel(focus = true) {
  rememberForeground();
  if (!W.panel.isVisible()) {
    displayId = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id;
    placePanel();
  }
  W.panel.showInactive();
  if (focus) { W.panel.focus(); send('panel', 'focus-input'); }
  warmUp();
}
function hidePanel() { setListening(false); W.panel.hide(); if (!agent?.running) clearDrawings(); giveFocusBack(); }
const togglePanel = () => (W.panel.isVisible() && W.panel.isFocused() ? hidePanel() : showPanel(true));
function giveFocusBack() { if (previousWindow) native.focusWindow(previousWindow); }

const titleBar = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#e8eaee' : '#23262d', height: 44 });
nativeTheme.on('updated', () => { if (W.settings && !W.settings.isDestroyed()) W.settings.setTitleBarOverlay(titleBar()); });
function openSettings() {
  if (W.settings && !W.settings.isDestroyed()) return W.settings.show();
  const w = makeWindow('settings', { width: 940, height: 740, minWidth: 720, minHeight: 520, title: `Glidekey – ${t('settings')}`,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16181c' : '#f5f6f8', titleBarStyle: 'hidden', titleBarOverlay: titleBar() });
  w.once('ready-to-show', () => w.show());
}
const activeDisplay = () => screen.getAllDisplays().find(d => d.id === displayId) ?? screen.getPrimaryDisplay();
const physicalRect = d => (native.isMac ? d.bounds : screen.dipToScreenRect(null, d.bounds));
async function showOverlay() {
  if (!W.overlay) {
    const w = makeWindow('overlay', { frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, enableLargerThanScreen: true });
    w.setIgnoreMouseEvents(true);
    w.setAlwaysOnTop(true, 'screen-saver', -1);
    await loaded(w);
  }
  W.overlay.setBounds(activeDisplay().bounds);
  W.overlay.showInactive();
  W.panel.moveTop();
}
const clearDrawings = () => { send('overlay', 'draw', { clear: true, shapes: [] }); if (!agent?.running) W.overlay?.hide(); };

// ---------- engine: hidden window for screen capture, microphone and speech recognition ----------
let rpcId = 0;
const rpc = new Map();
function engine(method, args) {
  return new Promise((resolve, reject) => {
    const id = ++rpcId;
    rpc.set(id, { resolve, reject });
    send('engine', 'call', { id, method, args });
  });
}
ipcMain.on('engine-reply', (e, { id, value, error }) => {
  if (e.sender !== W.engine?.webContents) return;
  const p = rpc.get(id); rpc.delete(id);
  if (p) error ? p.reject(new Error(error)) : p.resolve(value);
});
async function ensureCapture() {
  clearTimeout(streamTimer);
  const d = activeDisplay();
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  const all = screen.getAllDisplays();
  const src = sources.find(s => s.display_id === String(d.id)) ?? sources[all.findIndex(x => x.id === d.id)] ?? sources[0];
  await engine('capture', { sourceId: src.id });
}
function releaseCaptureSoon() { clearTimeout(streamTimer); streamTimer = setTimeout(() => engine('stopCapture').catch(() => {}), 60000); }
/** Opening the panel already starts the screen stream and the connection, so the first step does not wait for them. */
function warmUp() {
  if (!settings.ready() || agent?.running) return;
  ensureCapture().then(() => { if (!agent.running) releaseCaptureSoon(); }).catch(() => {});
  try { session.defaultSession.preconnect({ url: new URL(settings.connection().baseURL ?? 'https://api.anthropic.com').origin }); } catch { /* no valid address yet */ }
}
/** Installed apps, so open_app can start one directly instead of typing in the Start menu. */
let apps = [];
function listApps() {
  if (native.isMac) {
    for (const dir of ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(app.getPath('home'), 'Applications')])
      fs.readdir(dir).then(l => apps.push(...l.filter(f => f.endsWith('.app')).map(f => ({ name: f.slice(0, -4), id: path.join(dir, f) }))), () => {});
    return;
  }
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'], { windowsHide: true, maxBuffer: 1e7 }, (e, out) => {
    try { if (!e) apps = [JSON.parse(out)].flat().map(a => ({ name: a.Name, id: a.AppID })); } catch { /* the Start menu still works */ }
  });
}
/** Until another window is in front, or the time is up. */
async function newWindow(before, max) {
  native.pressed(); // forget our own keys
  for (const end = Date.now() + max; Date.now() < end; await sleep(25)) { computer.check(); const h = native.foreground(); if (h && h !== before) return true; }
  return false;
}
const SLOW_SETTLE = { idle: 450, quiet: 200, max: 1800 };
async function grab(region, settle) {
  const rect = physicalRect(activeDisplay());
  const crop = region && { width: rect.width * region.width, height: rect.height * region.height };
  let size = fitImage(rect.width, rect.height);
  if (crop) { // enlarge the crop to normal screenshot dimensions
    const k = Math.min(size.width / crop.width, size.height / crop.height);
    size = fitImage(Math.max(28, Math.round(crop.width * k)), Math.max(28, Math.round(crop.height * k)));
  }
  const data = await engine('grab', { ...size, region, settle: settle === true ? undefined : settle });
  return { data, frame: { ...size, rect } };
}

// ---------- agent ----------
const emit = ev => {
  send('panel', 'agent', ev);
  if (ev.status) {
    const busy = ev.status === 'thinking' || ev.status === 'acting';
    send('overlay', 'busy', busy);
    if (!busy) { clearInterval(escTimer); escTimer = null; releaseCaptureSoon(); }
  }
};
function watchEsc() {
  if (escTimer) return;
  let was = native.escDown();
  escTimer = setInterval(() => {
    const down = native.escDown();
    if (down && !was) { if (Date.now() - lastEsc < 1000) { lastEsc = 0; stopTask(); } else lastEsc = Date.now(); }
    was = down;
  }, 25);
}
function stopTask() { agent.stop(); confirmation?.(false); }

function askUser({ kind, summary }) {
  confirmation?.(false);
  return new Promise(resolve => {
    const signal = agent.signal;
    const done = ok => {
      if (confirmation !== done) return;
      confirmation = null;
      signal?.removeEventListener('abort', no);
      send('panel', 'confirm', null);
      native.resetBaseline();
      computer.expected = null;
      resolve(ok);
    };
    const no = () => done(false);
    confirmation = done;
    signal?.addEventListener('abort', no, { once: true });
    W.panel.showInactive();
    send('panel', 'confirm', { kind, summary });
    if (signal?.aborted) no();
  });
}
const blockedApps = () => settings.get().blockedApps.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const normalized = () => {
  const { coords } = settings.get();
  return coords === 'grid' || (coords === 'auto' && usesNormalizedCoords(settings.connection().model));
};
const HEX = /^#[0-9a-f]{6}$/i;

const tools = {
  async request_confirmation({ kind, summary }) {
    if (!summary) throw new Error('summary is missing');
    emit({ status: 'confirm' });
    const ok = await askUser({ kind, summary: String(summary) });
    emit({ status: 'acting' });
    return ok ? 'The user approved exactly this action.' : 'The user declined. Do not do it.';
  },
  async draw({ shapes = [], clear }) {
    const f = computer.frame;
    if (!f) throw new Error('Take a screenshot first.');
    const div = normalized() ? [1000, 1000] : [f.width, f.height];
    const rel = p => (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? [p[0] / div[0], p[1] / div[1]] : null);
    const list = shapes.map(s => ({ type: s.type, from: rel(s.from), to: rel(s.to), text: s.text ? String(s.text) : '', color: HEX.test(s.color) ? s.color : '' }));
    if (list.some(s => !s.from || (s.type !== 'note' && !s.to))) throw new Error('Every shape needs "from", and all but note need "to".');
    await showOverlay();
    send('overlay', 'draw', { shapes: list, clear: !!clear });
    return 'Drawn. The user can see it.';
  },
  async open_app({ name }) {
    if (!name) throw new Error('name is missing');
    const app = findApp(apps, name), before = native.foreground();
    if (app) {
      if (native.isMac) execFile('/usr/bin/open', [app.id], () => {}); else execFile('explorer.exe', [`shell:AppsFolder\\${app.id}`], () => {});
      const front = await newWindow(before, 2500);
      computer.nextSettle = SLOW_SETTLE;
      return front ? `Opened ${app.name}.` : `Started ${app.name}. If it is not in front, it may still be loading or already have been open.`;
    }
    if (native.isMac) throw new Error('No installed app with that name was found. Try its exact name, or look for it on the screen.');
    if (await computer.yieldToPerson(() => composing)) throw new Error('The user is using the computer; look at the screen and try again.');
    native.keysDown([91]); await sleep(20); native.keysUp([91]);
    await sleep(300);
    for (const ch of String(name).replace(/[\r\n\t]/g, ' ')) { computer.check(); native.typeChar(ch); await sleep(4); }
    await sleep(500);
    computer.check();
    native.keysDown([13]); native.keysUp([13]);
    await newWindow(native.foreground(), 900);
    computer.nextSettle = SLOW_SETTLE;
    return 'Start menu search confirmed with Enter. Check the screenshot.';
  },
  async open_url({ url }) {
    const u = new URL(url);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http and https addresses are allowed.');
    await shell.openExternal(u.href);
    await newWindow(native.foreground(), 400);
    computer.nextSettle = SLOW_SETTLE;
    return 'Opened in the default browser.';
  },
  async switch_display({ display }) {
    const d = screen.getAllDisplays()[display - 1];
    if (!d) throw new Error('That monitor does not exist.');
    displayId = d.id;
    await ensureCapture();
    await showOverlay();
    return `Now on monitor ${display}.`;
  },
  async set_panel_style({ background, text }) {
    const style = { ...settings.get().style };
    if (HEX.test(background)) style.background = background;
    if (HEX.test(text)) style.text = text;
    settings.save({ style });
    broadcastSettings();
    return 'Panel colours changed.';
  },
};

function setupAgent() {
  computer = new Computer({
    grab, blockedApps, normalized, ownPid: process.pid,
    speed: () => settings.get().actionSpeed,
    signal: () => agent.signal,
    onPause: on => emit({ paused: on }),
    onCursor: (x, y, ms) => { const r = physicalRect(activeDisplay()); send('overlay', 'cursor', { x: (x - r.x) / r.width, y: (y - r.y) / r.height, ms }); },
    onTap: () => send('overlay', 'tap'),
    keepFocusAway: async () => giveFocusBack(),
    passThrough: async () => {
      if (!W.panel.isVisible()) return () => {};
      W.panel.setIgnoreMouseEvents(true);
      return () => setTimeout(() => W.panel.setIgnoreMouseEvents(false), 60);
    },
  });
  agent = new Agent({
    computer, tools, emit,
    strict: () => settings.get().confirmMode === 'every',
    stepLimit: () => Math.max(5, settings.get().stepLimit),
    // Someone who is still finishing their sentence gets to do so before the first click.
    isComposing: () => composing || (listening && !agent.acted && Date.now() - spokeAt < 900),
    confirm: askUser,
    continueAfter: async n => { emit({ status: 'confirm' }); return askUser({ kind: 'continue', summary: t('continueAfter').replace('{n}', n) }); },
    prepare: async () => { clearDrawings(); await Promise.all([ensureCapture(), showOverlay()]); watchEsc(); giveFocusBack(); },
    makeSession: () => createSession({ ...settings.connection(), system: systemPrompt({
      normalized: normalized(),
      displays: screen.getAllDisplays().map((d, i) => `${i + 1}${d.id === activeDisplay().id ? ' (current)' : ''}: ${d.size.width}x${d.size.height}`).join(', '),
      alwaysAsk: settings.get().alwaysAsk.trim(), blocked: blockedApps().join(', '), date: new Date().toDateString(),
    }) }),
  });
}
function instruct(text, spoken = false) {
  text = String(text ?? '').trim();
  if (!text) return;
  composing = false;
  if (/^(stop|stoppen|halt|pauze|pause)[.!]*$/i.test(text) && agent.running) return stopTask();
  if (!settings.ready()) { emit({ status: 'error', error: t('noKey') }); return openSettings(); }
  if (native.isMac && (!systemPreferences.isTrustedAccessibilityClient(true) || ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen')))) return emit({ status: 'error', error: t('macAccess') });
  rememberForeground();
  emit({ user: text, ...(!agent.running && { status: 'thinking' }) });
  agent.instruct(text, { spoken });
}

// ---------- voice ----------
async function setListening(on) {
  if (on === listening) return;
  if (on && native.isMac) await systemPreferences.askForMediaAccess('microphone');
  listening = on;
  send('panel', 'listening', on);
  if (!on) speech.rest();
  try {
    await engine('listen', { on });
    if (on) await speech.start({ local: settings.get().voice.engine === 'local', onEvent: onSpeech });
  } catch (e) {
    engine('listen', { on: false }).catch(() => {});
    listening = false; send('panel', 'listening', false);
    onSpeech({ error: e.message });
  }
}
const voiceState = d => { send('panel', 'voice-state', d); send('settings', 'voice-state', d); };
function onSpeech(m) {
  if ('level' in m) { if (m.level) spokeAt = Date.now(); send('panel', 'level', m.level); }
  else if ('live' in m) { if (listening) send('panel', 'live', m.live); }
  else if ('text' in m) heard(m.text);
  else if (m.audio) cloudSpeech(m.audio);
  else { voiceState(m); if (m.fatal) setListening(false); }
}
async function cloudSpeech(pcm) {
  try { voiceState({ busy: true }); heard(await transcribeCloud(wav(pcm))); }
  catch (e) { emit({ voiceError: e.message }); }
  finally { voiceState({ busy: false }); }
}
function wav(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}
async function transcribeCloud(wav) {
  const v = settings.get().voice, c = settings.connection(v.engine);
  if (!c.key && !c.keyless) throw new Error(t('noVoiceKey'));
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', v.cloudModel || { openai: 'gpt-4o-transcribe', groq: 'whisper-large-v3-turbo', mistral: 'voxtral-mini-latest' }[v.engine] || 'whisper-1');
  form.append('language', v.lang || settings.language());
  const r = await api(`${c.baseURL.replace(/\/+$/, '')}/audio/transcriptions`, { key: c.key, form });
  return r.text;
}
ipcMain.on('mic', (e, block) => { if (e.sender === W.engine?.webContents && listening) speech.push(block); });
function heard(text) {
  text = String(text ?? '').trim();
  // Cloud models invent these on silence and noise.
  if (!listening || !/[\p{L}\p{N}]/u.test(text) || /^[[(*].*[\])*]$/.test(text) || /ondertitel(s|ing|d)|amara\.org|thanks for watching|bedankt voor het kijken/i.test(text)) return;
  if (/^(uh+m?|eh+m?|ehm|euh|h?mm+|um+|ja|oke|oké|ok|yeah|yes)[.!?, ]*$/i.test(text) && !confirmation) return; // not an instruction
  instruct(text, true);
}

// ---------- ipc from panel and settings ----------
const TRUSTED = ['panel', 'settings'];
const handle = (channel, fn) => ipcMain.handle(channel, (e, ...a) => {
  if (!TRUSTED.some(n => W[n]?.webContents === e.sender)) throw new Error('not allowed');
  return fn(...a);
});
function broadcastSettings() { for (const n of TRUSTED) send(n, 'settings', settings.publicView()); }

handle('get-settings', () => settings.publicView());
handle('instruct', text => instruct(text));
handle('stop', stopTask);
handle('confirm', ok => confirmation?.(!!ok));
handle('composing', on => { composing = !!on; });
handle('listen', on => setListening(!!on));
handle('new-chat', () => { stopTask(); agent.reset(); clearDrawings(); });
handle('clear-drawings', clearDrawings);
handle('hide', hidePanel);
handle('open-settings', openSettings);
handle('use-now', () => { W.settings?.close(); showPanel(true); });
handle('copy', text => clipboard.writeText(String(text)));
handle('panel-height', h => { if (Number.isFinite(h)) placePanel(Math.round(h)); });
handle('open-key-page', id => { const u = provider(id).keyUrl; if (u) shell.openExternal(u); });

const EDITABLE = ['provider', 'lang', 'modelSpeed', 'actionSpeed', 'confirmMode', 'alwaysAsk', 'blockedApps', 'stepLimit', 'coords', 'style'];
const RESTART = ['provider', 'lang', 'modelSpeed', 'alwaysAsk', 'blockedApps', 'coords'];
handle('save', patch => {
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => EDITABLE.includes(k)));
  if (patch.voice) { clean.voice = { ...settings.get().voice, ...patch.voice }; setListening(false); }
  settings.save(clean);
  if (RESTART.some(k => k in clean)) agent.reset(); // these are baked into the conversation
  buildTray();
  broadcastSettings();
});
handle('save-provider', (id, { key, model, baseURL }) => {
  if (key !== undefined) settings.setKey(id, key);
  if (model !== undefined) settings.patchProvider(id, { model: String(model).trim() });
  if (baseURL !== undefined && provider(id).editableURL) settings.patchProvider(id, { baseURL: String(baseURL).trim() });
  agent.reset();
  broadcastSettings();
});
handle('list-models', async id => createSession(settings.connection(id)).models());
/** Real round trip with a picture and tools, because that is what the app needs. */
handle('test-provider', async id => {
  const s = createSession({ ...settings.connection(id), system: 'This is a connection test. Do not call tools. Answer with one word: the main colour of the picture.' });
  const px = nativeImage.createFromBuffer(Buffer.alloc(64 * 64 * 4, Buffer.from([40, 40, 230, 255])), { width: 64, height: 64 });
  s.addUser('What colour is this picture?', px.toJPEG(90).toString('base64'));
  const t0 = Date.now(), r = await s.step({ signal: AbortSignal.timeout(60000) });
  return { ms: Date.now() - t0, text: r.text.slice(0, 80), sees: /red|rood|orange|crimson/i.test(r.text) };
});
handle('set-hotkey', key => {
  const old = settings.get().hotkey;
  globalShortcut.unregister(old);
  let ok = false;
  try { ok = globalShortcut.register(key, togglePanel); } catch { /* invalid combination */ }
  if (!ok) { globalShortcut.register(old, togglePanel); return false; }
  settings.save({ hotkey: key });
  buildTray(); broadcastSettings();
  return true;
});

// ---------- start ----------
function buildTray() {
  tray ??= new Tray(nativeImage.createFromPath(path.join(ROOT, 'src', 'renderer', 'icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip(`Glidekey (${settings.get().hotkey.replace('Control', 'Ctrl')})`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('open'), click: () => showPanel(true) },
    { label: t('settings'), click: openSettings },
    { type: 'separator' },
    { label: t('quit'), click: () => app.quit() },
  ]));
}
export async function start() {
  await app.whenReady();
  if (!['win32', 'darwin'].includes(process.platform)) throw new Error('Glidekey supports Windows and macOS.');
  settings.load();
  serveApp();
  http.fetch = (url, o) => net.fetch(url, { ...o, credentials: 'omit' });
  listApps();
  const mine = wc => Object.values(W).some(w => !w.isDestroyed() && w.webContents === wc);
  // Only our own windows get microphone and screen access; everything else is refused.
  const PERMS = ['media', 'display-capture'];
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => { if (process.env.GLIDEKEY_TEST) console.log('permission', perm, mine(wc)); cb(mine(wc) && PERMS.includes(perm)); });
  session.defaultSession.setPermissionCheckHandler((wc, perm) => PERMS.includes(perm) && (!wc || mine(wc)));
  displayId = screen.getPrimaryDisplay().id;
  setupAgent();
  const eng = makeWindow('engine', { width: 200, height: 200, skipTaskbar: true });
  createPanel();
  buildTray();
  tray.on('click', () => showPanel(true));
  const hotkeyOk = globalShortcut.register(settings.get().hotkey, togglePanel);
  await Promise.all([loaded(eng), loaded(W.panel)]);
  if (process.env.GLIDEKEY_TEST) return { W, agent, computer, settings, instruct, tools, engine, stopTask, showPanel, openSettings, showOverlay, ensureCapture, grab };
  showPanel(settings.ready());
  if (!settings.ready()) openSettings();
  if (!hotkeyOk) emit({ status: 'error', error: t('hotkeyTaken') });
}
app.on('before-quit', () => { agent?.stop(); });
app.on('will-quit', () => { globalShortcut.unregisterAll(); speech.stop(); });
if (!process.env.GLIDEKEY_TEST) start().catch(e => { console.error(e); app.exit(1); });
