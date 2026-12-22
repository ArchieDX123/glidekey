// Native mouse, keyboard and window access on Windows through user32/kernel32.
import koffi from 'koffi';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

const MOUSEINPUT = koffi.struct({ dx: 'int32', dy: 'int32', mouseData: 'int32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
const KEYBDINPUT = koffi.struct({ wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
const INPUT = koffi.struct('GK_INPUT', { type: 'uint32', u: koffi.union({ mi: MOUSEINPUT, ki: KEYBDINPUT }) });
const POINT = koffi.struct('GK_POINT', { x: 'int32', y: 'int32' });
koffi.struct('GK_LASTINPUT', { cbSize: 'uint32', dwTime: 'uint32' });

const SendInput = user32.func('uint32 __stdcall SendInput(uint32 n, GK_INPUT *inputs, int size)');
const GetCursorPos = user32.func('bool __stdcall GetCursorPos(_Out_ GK_POINT *p)');
const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int i)');
const GetLastInputInfo = user32.func('bool __stdcall GetLastInputInfo(_Inout_ GK_LASTINPUT *p)');
const GetAsyncKeyState = user32.func('int16 __stdcall GetAsyncKeyState(int vk)');
const VkKeyScanW = user32.func('int16 __stdcall VkKeyScanW(uint16 ch)');
const MapVirtualKeyW = user32.func('uint32 __stdcall MapVirtualKeyW(uint32 code, uint32 type)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t h)');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr_t h)');
const WindowFromPoint = user32.func('intptr_t __stdcall WindowFromPoint(GK_POINT p)');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)');
const GetTickCount = kernel32.func('uint32 __stdcall GetTickCount()');
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, _Out_ uint16 *buf, _Inout_ uint32 *size)');

const SIZE = koffi.sizeof(INPUT);
let lastInjected = 0;

function send(inputs) {
  const n = SendInput(inputs.length, inputs, SIZE);
  lastInjected = GetTickCount();
  if (n !== inputs.length) throw new Error('Windows blocked the input (the target app may run as administrator)');
}
const mouse = (dwFlags, extra = {}) =>
  ({ type: 0, u: { mi: { dx: 0, dy: 0, mouseData: 0, dwFlags, time: 0, dwExtraInfo: 0, ...extra } } });
const kbd = (wVk, wScan, dwFlags) => ({ type: 1, u: { ki: { wVk, wScan, dwFlags, time: 0, dwExtraInfo: 0 } } });

export function moveTo(x, y) {
  const vx = GetSystemMetrics(76), vy = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
  // Aim at the pixel centre so rounding never lands on a neighbour.
  const dx = Math.floor(((x - vx) * 65536 + 32768) / vw), dy = Math.floor(((y - vy) * 65536 + 32768) / vh);
  send([mouse(0x0001 | 0x8000 | 0x4000, { dx, dy })]);
}
const DOWN = { left: 0x2, right: 0x8, middle: 0x20 }, UP = { left: 0x4, right: 0x10, middle: 0x40 };
export const mouseDown = (b = 'left') => send([mouse(DOWN[b])]);
export const mouseUp = (b = 'left') => send([mouse(UP[b])]);
export const wheel = (clicks, horizontal = false) =>
  send([mouse(horizontal ? 0x1000 : 0x800, { mouseData: Math.round(clicks * 120) })]);

export function cursor() { const p = {}; GetCursorPos(p); return [p.x, p.y]; }

const VK = {
  return: 13, enter: 13, kp_enter: 13, tab: 9, escape: 27, esc: 27, backspace: 8, delete: 46, del: 46, insert: 45,
  home: 36, end: 35, page_up: 33, pageup: 33, prior: 33, page_down: 34, pagedown: 34, next: 34,
  left: 37, up: 38, right: 39, down: 40, arrowleft: 37, arrowup: 38, arrowright: 39, arrowdown: 40, space: 32,
  shift: 16, shift_l: 16, shift_r: 16, ctrl: 17, control: 17, control_l: 17, control_r: 17,
  alt: 18, alt_l: 18, option: 18, altgr: 165, alt_r: 165,
  super: 91, super_l: 91, win: 91, windows: 91, meta: 91, cmd: 91, command: 91, menu: 93,
  caps_lock: 20, capslock: 20, print: 44, printscreen: 44, pause: 19,
  plus: '+', minus: '-', equal: '=', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';',
  apostrophe: "'", grave: '`', bracketleft: '[', bracketright: ']', underscore: '_',
  volumeup: 175, volumedown: 174, volumemute: 173, playpause: 179,
};
for (let i = 1; i <= 24; i++) VK['f' + i] = 111 + i;
const EXTENDED = new Set([33, 34, 35, 36, 37, 38, 39, 40, 44, 45, 46, 91, 93, 165]);
export const MODIFIERS = [16, 17, 18, 91];
const MODS = { 1: 16, 2: 17, 4: 18 };

/** "ctrl+shift+s" -> list of virtual keys, modifiers first. Independent of keyboard layout. */
export function parseCombo(combo) {
  const text = String(combo ?? '');
  if (!text) throw new Error('empty key');
  const parts = text === '+' ? ['+'] : text.replace(/\+\+$/, '+plus').split('+').map(s => s.trim());
  const out = [];
  for (const part of parts) {
    let v = VK[part.toLowerCase()] ?? part;
    if (typeof v === 'string') {
      if ([...v].length !== 1) throw new Error(`unknown key "${part}"`);
      if (/[a-z0-9]/i.test(v)) v = v.toUpperCase().charCodeAt(0);
      else {
        const scan = VkKeyScanW(v.charCodeAt(0));
        if (scan === -1) throw new Error(`key "${part}" is not on this keyboard layout; use type instead`);
        for (const bit of [1, 2, 4]) if ((scan >> 8) & bit && !out.includes(MODS[bit])) out.push(MODS[bit]);
        v = scan & 0xff;
      }
    }
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
let escInjected = 0;
const key = (vk, up) => kbd(vk, MapVirtualKeyW(vk, 0) & 0xff, (EXTENDED.has(vk) ? 1 : 0) | (up ? 2 : 0));
export function keysDown(vks) { if (vks.includes(27)) escInjected = Date.now(); send(vks.map(v => key(v, false))); }
export function keysUp(vks) { if (vks.includes(27)) escInjected = Date.now(); send([...vks].reverse().map(v => key(v, true))); }

export function typeChar(ch) {
  if (ch === '\n') return send([key(13, false), key(13, true)]);
  if (ch === '\t') return send([key(9, false), key(9, true)]);
  const ev = [];
  for (let i = 0; i < ch.length; i++) { const c = ch.charCodeAt(i); ev.push(kbd(0, c, 4), kbd(0, c, 6)); }
  send(ev);
}

/** Real (not injected by us) input since the last baseline, and how long ago. */
export function userInput() {
  const li = { cbSize: 8, dwTime: 0 };
  GetLastInputInfo(li);
  return { since: ((li.dwTime - lastInjected) | 0) > 40, idleMs: (GetTickCount() - li.dwTime) >>> 0 };
}
/** Was any key or mouse button pressed since the last call? */
export function pressed() {
  let hit = false;
  for (let vk = 1; vk < 255; vk++) if (GetAsyncKeyState(vk) !== 0) hit = true;
  return hit;
}
export const buttonDown = () => [1, 2, 4].some(vk => (GetAsyncKeyState(vk) & 0x8000) !== 0);
export function resetBaseline() { lastInjected = GetTickCount(); }
/** Physical Esc key state; ignores the agent's own Esc. */
export const escDown = () => Date.now() - escInjected > 300 && (GetAsyncKeyState(27) & 0x8000) !== 0;

export const foreground = () => Number(GetForegroundWindow());
export const windowAt = (x, y) => Number(WindowFromPoint({ x, y }));
export const focusWindow = h => IsWindow(h) && SetForegroundWindow(h);
export function pidOf(hwnd) { const p = [0]; GetWindowThreadProcessId(hwnd, p); return p[0]; }
const names = new Map();
export function processName(hwnd) {
  if (!hwnd) return '';
  const pid = pidOf(hwnd);
  const hit = names.get(pid);
  if (hit && Date.now() - hit.t < 30000) return hit.name;
  let name = '';
  const h = OpenProcess(0x1000, false, pid);
  if (Number(h)) {
    const buf = new Uint16Array(1024), size = [1024];
    if (QueryFullProcessImageNameW(h, 0, buf, size)) name = String.fromCharCode(...buf.subarray(0, size[0])).split('\\').pop().toLowerCase();
    CloseHandle(h);
  }
  names.set(pid, { name, t: Date.now() });
  return name;
}
