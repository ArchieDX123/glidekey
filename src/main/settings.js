import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { PROVIDERS, provider, modelFor, isSpeedModel } from './providers/catalog.js';

export const DEFAULTS = {
  rev: 2,
  provider: 'anthropic',
  providers: {},                 // id -> { keyEnc, model, baseURL }
  lang: '',                      // '' = follow the system
  hotkey: process.platform === 'darwin' ? 'Alt+Space' : 'Control+Space',
  modelSpeed: 'default',         // fastest | default | thorough
  actionSpeed: 'balanced',       // deliberate | balanced | fast
  confirmMode: 'risky',          // risky | every
  alwaysAsk: '',                 // free text: extra things to ask about
  blockedApps: '1password.exe, bitwarden.exe, keepass.exe, keepassxc.exe, dashlane.exe, protonpass.exe',
  stepLimit: 60,
  coords: 'auto',                // auto | pixels | grid
  voice: { engine: 'local', cloudModel: '', lang: '', speak: false },
  style: { background: '#17191e', text: '#f4f5f7' },
  corner: 'center',
};
const VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const EFFORT = { fastest: 'low', default: 'low', thorough: 'medium' };
const file = () => path.join(app.getPath('userData'), 'settings.json');
let data;

export function load() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* first run */ }
  data = { ...structuredClone(DEFAULTS), ...saved, voice: { ...DEFAULTS.voice, ...saved.voice }, style: { ...DEFAULTS.style, ...saved.style } };
  if (!saved.rev) forgetSpeedModels(); // before rev 1 the heaviest model was stored as if the person had chosen it
  // Rev 2: the quickest model turned out to make too many mistakes to be the starting point.
  if ((saved.rev ?? 0) < 2) { if (data.modelSpeed === 'fastest') data.modelSpeed = 'default'; data.rev = 2; }
  return data;
}
/** Provider models that only came from a speed setting follow the speed again. */
function forgetSpeedModels() {
  for (const [id, own] of Object.entries(data.providers)) if (isSpeedModel(provider(id), own.model)) data.providers[id] = { ...own, model: undefined };
}
export const get = () => data ?? load();
export function save(patch) {
  const speed = get().modelSpeed;
  data = { ...get(), ...patch };
  if (data.modelSpeed !== speed) forgetSpeedModels();
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file() + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(file() + '.tmp', file());
}
export const language = () => get().lang || (app.getLocale().startsWith('nl') ? 'nl' : 'en');

/** Keys are encrypted with the system (DPAPI on Windows, Keychain on macOS) and never leave the main process. */
export function setKey(id, key) {
  if (key && !safeStorage.isEncryptionAvailable()) throw new Error('Encryption is not available; the key was not saved.');
  patchProvider(id, { keyEnc: key ? safeStorage.encryptString(key.trim()).toString('base64') : undefined });
}
export function getKey(id) {
  const enc = get().providers[id]?.keyEnc;
  if (!enc) return '';
  try { return safeStorage.decryptString(Buffer.from(enc, 'base64')); } catch { return ''; }
}
export function patchProvider(id, patch) {
  save({ providers: { ...get().providers, [id]: { ...get().providers[id], ...patch } } });
}
export function connection(id = get().provider) {
  const p = provider(id), own = get().providers[id] ?? {};
  return {
    providerId: id, name: p.name, key: getKey(id), model: own.model || modelFor(p, get().modelSpeed),
    baseURL: (p.editableURL && own.baseURL) || p.baseURL, effort: EFFORT[get().modelSpeed] ?? 'low', keyless: !!p.keyless,
  };
}
export const ready = () => { const c = connection(); return !!((c.key || c.keyless) && c.model); };

/** What windows may see: everything except the keys themselves. */
export function publicView() {
  const s = structuredClone(get());
  for (const v of Object.values(s.providers)) { v.hasKey = !!v.keyEnc; delete v.keyEnc; }
  return { ...s, language: language(), ready: ready(), catalog: PROVIDERS.map(p => ({ ...p, model: modelFor(p, s.modelSpeed) })), version: VERSION };
}
