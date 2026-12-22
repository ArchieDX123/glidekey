// Native mouse, keyboard and window access on macOS through CoreGraphics, Carbon and the Objective-C runtime.
// A "window handle" is simply the process id of the app that owns the window.
import koffi from 'koffi';

const fw = n => koffi.load(`/System/Library/Frameworks/${n}.framework/${n}`);
const cg = fw('ApplicationServices'), cf = fw('CoreFoundation'), carbon = fw('Carbon'), objc = koffi.load('/usr/lib/libobjc.A.dylib'), sys = koffi.load('/usr/lib/libSystem.B.dylib');
fw('AppKit');
koffi.struct('GKPoint', { x: 'double', y: 'double' });
koffi.struct('GKRect', { x: 'double', y: 'double', width: 'double', height: 'double' });

const CFRelease = cf.func('void CFRelease(void *o)');
const CFStringCreateWithCString = cf.func('void *CFStringCreateWithCString(void *a, const char *s, uint32 enc)');
const CFArrayGetCount = cf.func('long CFArrayGetCount(void *a)');
const CFArrayGetValueAtIndex = cf.func('void *CFArrayGetValueAtIndex(void *a, long i)');
const CFDictionaryGetValue = cf.func('void *CFDictionaryGetValue(void *d, void *k)');
const CFNumberGetValue = cf.func('bool CFNumberGetValue(void *n, long type, _Out_ int32 *v)');
const CFDataGetBytePtr = cf.func('void *CFDataGetBytePtr(void *d)');

const CGEventCreate = cg.func('void *CGEventCreate(void *src)');
const CGEventGetLocation = cg.func('GKPoint CGEventGetLocation(void *e)');
const CGEventCreateMouseEvent = cg.func('void *CGEventCreateMouseEvent(void *src, uint32 type, GKPoint p, uint32 button)');
const CGEventCreateKeyboardEvent = cg.func('void *CGEventCreateKeyboardEvent(void *src, uint16 key, bool down)');
const CGEventCreateScrollWheelEvent2 = cg.func('void *CGEventCreateScrollWheelEvent2(void *src, uint32 units, uint32 count, int32 w1, int32 w2, int32 w3)');
const CGEventSetIntegerValueField = cg.func('void CGEventSetIntegerValueField(void *e, uint32 field, int64 v)');
const CGEventSetFlags = cg.func('void CGEventSetFlags(void *e, uint64 flags)');
const CGEventKeyboardSetUnicodeString = cg.func('void CGEventKeyboardSetUnicodeString(void *e, ulong n, const uint16 *s)');
const CGEventPost = cg.func('void CGEventPost(uint32 tap, void *e)');
const SecondsSince = cg.func('double CGEventSourceSecondsSinceLastEventType(int32 state, uint32 type)');
const ButtonState = cg.func('bool CGEventSourceButtonState(int32 state, uint32 button)');
const KeyState = cg.func('bool CGEventSourceKeyState(int32 state, uint16 key)');
const CGWindowListCopyWindowInfo = cg.func('void *CGWindowListCopyWindowInfo(uint32 option, uint32 rel)');
const CGRectFromDictionary = cg.func('bool CGRectMakeWithDictionaryRepresentation(void *d, _Out_ GKRect *r)');

// Events go to the session tap, so the hardware state (1) keeps showing only what the person does.
const HARDWARE = 1, SESSION_TAP = 1;
const post = e => { CGEventPost(SESSION_TAP, e); CFRelease(e); };

// ---------- mouse ----------
let held = null, lastClick = { t: 0, x: 0, y: 0, n: 0 }, flags = 0;
export function cursor() { const e = CGEventCreate(null), p = CGEventGetLocation(e); CFRelease(e); return [Math.round(p.x), Math.round(p.y)]; }
function mouse(type, [x, y], button = 0, clicks = 0) {
  const e = CGEventCreateMouseEvent(null, type, { x, y }, button);
  if (clicks) CGEventSetIntegerValueField(e, 1, clicks);
  CGEventSetFlags(e, flags);
  post(e);
}
const BUTTON = { left: [1, 2, 0, 6], right: [3, 4, 1, 7], middle: [25, 26, 2, 27] }; // down, up, number, dragged
export function moveTo(x, y) { const b = held && BUTTON[held]; mouse(b ? b[3] : 5, [x, y], b ? b[2] : 0); }
export function mouseDown(b = 'left') {
  const [x, y] = cursor(), again = Date.now() - lastClick.t < 400 && Math.hypot(x - lastClick.x, y - lastClick.y) < 4 && lastClick.b === b;
  lastClick = { t: Date.now(), x, y, b, n: again ? lastClick.n + 1 : 1 };
  held = b;
  mouse(BUTTON[b][0], [x, y], BUTTON[b][2], lastClick.n);
}
export function mouseUp(b = 'left') { held = null; mouse(BUTTON[b][1], cursor(), BUTTON[b][2], lastClick.n || 1); }
export function wheel(clicks, horizontal = false) {
  const n = Math.round(clicks * 3), e = CGEventCreateScrollWheelEvent2(null, 1, 2, horizontal ? 0 : n, horizontal ? -n : 0, 0);
  CGEventSetFlags(e, flags);
  post(e);
}

// ---------- keyboard ----------
const FLAG = { 55: 0x100000, 56: 0x20000, 58: 0x80000, 59: 0x40000 }; // cmd, shift, option, ctrl
export const MODIFIERS = Object.keys(FLAG).map(Number);
const KEY = {
  return: 36, enter: 36, kp_enter: 76, tab: 48, escape: 53, esc: 53, backspace: 51, delete: 117, del: 117, space: 49,
  home: 115, end: 119, page_up: 116, pageup: 116, prior: 116, page_down: 121, pagedown: 121, next: 121,
  left: 123, right: 124, down: 125, up: 126, arrowleft: 123, arrowright: 124, arrowdown: 125, arrowup: 126,
  shift: 56, shift_l: 56, shift_r: 56, ctrl: 59, control: 59, control_l: 59, control_r: 59, alt: 58, alt_l: 58, alt_r: 58, option: 58, altgr: 58,
  super: 55, super_l: 55, win: 55, windows: 55, meta: 55, cmd: 55, command: 55, caps_lock: 57, capslock: 57,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
  plus: '+', minus: '-', equal: '=', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';',
  apostrophe: "'", grave: '`', bracketleft: '[', bracketright: ']', underscore: '_',
};
const TISCopyCurrentKeyboardLayoutInputSource = carbon.func('void *TISCopyCurrentKeyboardLayoutInputSource()');
const TISGetInputSourceProperty = carbon.func('void *TISGetInputSourceProperty(void *s, void *k)');
const UCKeyTranslate = carbon.func('int32 UCKeyTranslate(void *layout, uint16 key, uint16 action, uint32 mods, uint32 kind, uint32 options, _Inout_ uint32 *dead, ulong max, _Out_ ulong *n, _Out_ uint16 *out)');
const LMGetKbdType = carbon.func('uint8 LMGetKbdType()');
/** Which key makes this character on the layout in use (AZERTY, QWERTY, ...). */
function layoutKey(ch) {
  const src = TISCopyCurrentKeyboardLayoutInputSource();
  if (!src) return null;
  try {
    const data = TISGetInputSourceProperty(src, koffi.decode(carbon.symbol('kTISPropertyUnicodeKeyLayoutData', 'void *'), 'void *'));
    if (!data) return null;
    const layout = CFDataGetBytePtr(data), kind = LMGetKbdType();
    for (const shift of [false, true]) for (let k = 0; k < 127; k++) {
      const dead = [0], n = [0], out = new Uint16Array(4);
      if (UCKeyTranslate(layout, k, 3, shift ? 2 : 0, kind, 1, dead, 4, n, out) === 0 && Number(n[0]) === 1 && String.fromCharCode(out[0]) === ch) return { k, shift };
    }
  } finally { CFRelease(src); }
  return null;
}
export function parseCombo(combo) {
  const text = String(combo ?? '');
  if (!text) throw new Error('empty key');
  const out = [];
  for (const part of text === '+' ? ['+'] : text.replace(/\+\+$/, '+plus').split('+').map(s => s.trim())) {
    let v = KEY[part.toLowerCase()] ?? part;
    if (typeof v === 'string') {
      if ([...v].length !== 1) throw new Error(`unknown key "${part}"`);
      const hit = layoutKey(v.toLowerCase());
      if (!hit) throw new Error(`key "${part}" is not on this keyboard layout; use type instead`);
      if (hit.shift && !out.includes(56)) out.push(56);
      v = hit.k;
    }
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
function key(k, down) {
  if (FLAG[k]) flags = down ? flags | FLAG[k] : flags & ~FLAG[k];
  const e = CGEventCreateKeyboardEvent(null, k, down);
  CGEventSetFlags(e, flags);
  post(e);
}
export const keysDown = ks => ks.forEach(k => key(k, true));
export const keysUp = ks => [...ks].reverse().forEach(k => key(k, false));
export function typeChar(ch) {
  const k = { '\n': 36, '\t': 48 }[ch];
  for (const down of [true, false]) {
    const e = CGEventCreateKeyboardEvent(null, k ?? 0, down);
    CGEventSetFlags(e, 0);
    if (k === undefined) CGEventKeyboardSetUnicodeString(e, ch.length, Uint16Array.from({ length: ch.length }, (_, i) => ch.charCodeAt(i)));
    post(e);
  }
}

// ---------- the person ----------
let baseline = Date.now(), checked = Date.now();
export function userInput() { const idleMs = SecondsSince(HARDWARE, 0xffffffff) * 1000; return { since: Date.now() - idleMs > baseline + 40, idleMs }; }
export function resetBaseline() { baseline = Date.now(); }
export function pressed() {
  const at = Date.now() - Math.min(...[1, 3, 10, 25].map(t => SecondsSince(HARDWARE, t))) * 1000, hit = at > checked;
  checked = Date.now();
  return hit;
}
export const buttonDown = () => [0, 1, 2].some(b => ButtonState(HARDWARE, b));
export const escDown = () => KeyState(HARDWARE, 53);

// ---------- windows ----------
const cls = objc.func('void *objc_getClass(const char *n)'), sel = objc.func('void *sel_registerName(const char *n)');
const sendPtr = objc.func('objc_msgSend', 'void *', ['void *', 'void *']);
const sendInt = objc.func('objc_msgSend', 'int32', ['void *', 'void *']);
const AXUIElementCreateApplication = cg.func('void *AXUIElementCreateApplication(int32 pid)');
const AXUIElementSetAttributeValue = cg.func('int32 AXUIElementSetAttributeValue(void *el, void *name, void *value)');
const TRUE = koffi.decode(cf.symbol('kCFBooleanTrue', 'void *'), 'void *');
const cfStr = s => CFStringCreateWithCString(null, s, 0x08000100);
const PID = cfStr('kCGWindowOwnerPID'), LAYER = cfStr('kCGWindowLayer'), BOUNDS = cfStr('kCGWindowBounds'), FRONTMOST = cfStr('AXFrontmost');
const num = (d, k) => { const v = CFDictionaryGetValue(d, k), o = [0]; return v && CFNumberGetValue(v, 3, o) ? o[0] : 0; };

export function foreground() {
  const front = sendPtr(sendPtr(cls('NSWorkspace'), sel('sharedWorkspace')), sel('frontmostApplication'));
  return front ? sendInt(front, sel('processIdentifier')) : 0;
}
export function windowAt(x, y) {
  const list = CGWindowListCopyWindowInfo(1 | 16, 0);
  if (!list) return 0;
  try {
    for (let i = 0, n = Number(CFArrayGetCount(list)); i < n; i++) {
      const w = CFArrayGetValueAtIndex(list, i), pid = num(w, PID), r = {};
      if (pid === process.pid && num(w, LAYER) > 0) continue; // our click-through panel and drawing layer
      if (CGRectFromDictionary(CFDictionaryGetValue(w, BOUNDS), r) && x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height) return pid;
    }
  } finally { CFRelease(list); }
  return 0;
}
export function focusWindow(pid) {
  // Through Accessibility, because macOS 14 and later ignore most requests from one app to activate another.
  const app = AXUIElementCreateApplication(pid);
  if (!app) return false;
  try { return AXUIElementSetAttributeValue(app, FRONTMOST, TRUE) === 0; } finally { CFRelease(app); }
}
export const pidOf = h => h;
const proc_pidpath = sys.func('int proc_pidpath(int pid, _Out_ uint8 *buf, uint32 size)');
export function processName(pid) {
  if (!pid) return '';
  const b = Buffer.alloc(4096), n = proc_pidpath(pid, b, b.length);
  return n > 0 ? b.toString('utf8', 0, n).split('/').pop().toLowerCase() : '';
}
