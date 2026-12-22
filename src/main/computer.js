import * as native from './native.js';
import { toImagePoint, toScreenPoint } from './geometry.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export class Stopped extends Error { constructor(reason) { super(reason); this.reason = reason; } }

const SPEED = {
  deliberate: { move: 380, settle: 220, char: 18 },
  balanced: { move: 70, settle: 25, char: 1 },
  fast: { move: 0, settle: 8, char: 0 },
};

/** Runs single mouse/keyboard actions, and backs off whenever the person uses their own mouse or keyboard. */
export class Computer {
  /** hooks: { grab, blockedApps, ownPid, speed, normalized, onCursor, onTap, onPause, passThrough, keepFocusAway, signal } */
  constructor(hooks) { this.h = hooks; this.frame = null; this.expected = null; }

  begin() { native.resetBaseline(); native.pressed(); this.expected = null; }
  get speed() { return SPEED[this.h.speed()] ?? SPEED.balanced; }
  check() { if (this.h.signal()?.aborted) throw new Stopped(this.h.signal().reason ?? 'stop'); }

  personActive() {
    const { since } = native.userInput();
    if (!since) return false;
    const [x, y] = native.cursor();
    if (this.expected) {
      const d = Math.hypot(x - this.expected[0], y - this.expected[1]);
      if (d > 0 && d < 8) return false; // sensor jitter, not a person
    }
    return true;
  }
  /**
   * Wait until the person lets go. Returns true if they clicked, typed or switched windows, so the screen must be
   * looked at again. Only moving the mouse holds the action for a moment, but does not cancel it.
   */
  async yieldToPerson(shouldHold = () => false) {
    let stepped = false, paused = false;
    const window = native.foreground();
    for (;;) {
      const hold = shouldHold(), active = this.personActive();
      if (native.pressed() && active) stepped = true;
      if (!hold && !(active && native.userInput().idleMs < (stepped ? 700 : 150))) break;
      this.check();
      if (hold || native.foreground() !== window) stepped = true;
      if (stepped && !paused) { paused = true; this.h.onPause(true); }
      await sleep(30);
    }
    if (paused) this.h.onPause(false);
    native.resetBaseline();
    this.expected = native.cursor();
    return stepped;
  }

  blocked(name) { const bare = s => s.replace(/\.exe$/, ''); return this.h.blockedApps().some(b => bare(b) === bare(name)); }
  forbid(hwnd) {
    const pid = native.pidOf(hwnd);
    if (pid && pid === this.h.ownPid) throw new Error('This is a Glidekey window. You may not operate it; leave it to the user.');
    const name = native.processName(hwnd);
    if (name && this.blocked(name)) throw new Error(`${name} is on the user's blocked list. Do not operate it.`);
  }
  /** settle: how long to wait for the picture to stand still. false = the screen is already quiet. */
  async screenshot(region, settle = this.nextSettle) {
    this.nextSettle = undefined;
    const name = native.processName(native.foreground());
    if (name && this.blocked(name)) throw new Error(`${name} is open and on the user's blocked list, so no screenshot was taken. Ask the user to close it.`);
    const shot = await this.h.grab(region, settle);
    if (!region) this.frame = shot.frame;
    return shot.data;
  }

  point(c) {
    if (!this.frame) throw new Error('Take a screenshot first.');
    return toScreenPoint(toImagePoint(c, this.frame, this.h.normalized()), this.frame);
  }
  async glide([x, y]) {
    const [x0, y0] = native.cursor(), ms = this.speed.move, t0 = Date.now();
    this.h.onCursor(x, y, ms);
    for (let t = 0; ms && (t = (Date.now() - t0) / ms) < 1;) {
      this.check();
      const e = 1 - (1 - t) ** 3;
      native.moveTo(Math.round(x0 + (x - x0) * e), Math.round(y0 + (y - y0) * e));
      await sleep(8);
    }
    native.moveTo(x, y);
    this.expected = native.cursor();
    await sleep(this.speed.settle);
    this.check();
  }
  async withMods(text, fn) {
    const mods = text ? native.parseCombo(text) : [];
    if (mods.some(v => !native.MODIFIERS.includes(v))) throw new Error('Clicks can only hold shift, ctrl, alt or super.');
    if (mods.length) native.keysDown(mods);
    try { await fn(); } finally { if (mods.length) native.keysUp(mods); }
  }
  /** Mouse work: skip our own panel (it is invisible to the model) and refuse blocked apps. */
  async mouse(points, fn) {
    const release = await this.h.passThrough();
    try {
      for (const p of points.length ? points : [native.cursor()]) this.forbid(native.windowAt(...p));
      if (native.isMac) await this.activate(native.windowAt(...points[0] ?? native.cursor()));
      await fn();
    } finally { release(); }
  }
  /** On a Mac the first click on a window behind only brings it forward, so do that beforehand. */
  async activate(app) {
    if (!app || app === native.foreground()) return;
    native.focusWindow(app);
    for (const end = Date.now() + 400; Date.now() < end && native.foreground() !== app;) await sleep(20);
    await sleep(60);
  }
  async keyboard(fn) {
    if (native.pidOf(native.foreground()) === this.h.ownPid) { await this.h.keepFocusAway(); await sleep(60); }
    this.forbid(native.foreground());
    await fn();
  }

  /** Returns { text, image? }. Throws on failure. */
  async run(name, a = {}) {
    try { return await this.perform(name, a); } finally { native.pressed(); } // our own keys do not count as the person's
  }
  async perform(name, a) {
    this.check();
    const click = (button, times) => {
      const p = a.coordinate && this.point(a.coordinate);
      return this.mouse(p ? [p] : [], () => this.withMods(a.text, async () => {
        if (p) await this.glide(p);
        this.h.onTap();
        for (let i = 0; i < times; i++) {
          native.mouseDown(button); await sleep(12); native.mouseUp(button);
          if (i < times - 1) await sleep(45);
        }
      }));
    };
    switch (name) {
      case 'screenshot': return { text: 'Screenshot:', image: await this.screenshot() };
      case 'zoom': {
        const [x0, y0, x1, y1] = a.region ?? [];
        const [p, q] = [[x0, y0], [x1, y1]].map(c => toImagePoint(c, this.frame ?? {}, this.h.normalized()));
        if (q[0] - p[0] < 2 || q[1] - p[1] < 2) throw new Error('region is empty');
        const f = this.frame;
        return { text: 'Zoomed view (coordinates still refer to the full screenshot):',
          image: await this.screenshot({ x: p[0] / f.width, y: p[1] / f.height, width: (q[0] - p[0]) / f.width, height: (q[1] - p[1]) / f.height }) };
      }
      case 'left_click': await click('left', 1); break;
      case 'right_click': await click('right', 1); break;
      case 'middle_click': await click('middle', 1); break;
      case 'double_click': await click('left', 2); break;
      case 'triple_click': await click('left', 3); break;
      case 'mouse_move': { const p = this.point(a.coordinate); await this.mouse([p], () => this.glide(p)); break; }
      case 'left_mouse_down': await this.mouse([], async () => native.mouseDown()); break;
      case 'left_mouse_up': native.mouseUp(); break;
      case 'left_click_drag': {
        const p = this.point(a.start_coordinate), q = this.point(a.coordinate);
        await this.mouse([p, q], () => this.withMods(a.text, async () => {
          await this.glide(p);
          native.mouseDown();
          try {
            await sleep(60);
            for (let i = 1; i <= 14; i++) { native.moveTo(Math.round(p[0] + (q[0] - p[0]) * i / 14), Math.round(p[1] + (q[1] - p[1]) * i / 14)); await sleep(12); }
            this.h.onCursor(q[0], q[1], 100);
            await sleep(60);
          } finally { native.mouseUp(); this.expected = native.cursor(); }
        }));
        break;
      }
      case 'cursor_position': {
        if (!this.frame) throw new Error('Take a screenshot first.');
        const [x, y] = native.cursor(), f = this.frame, g = this.h.normalized() ? [1000, 1000] : [f.width, f.height];
        return { text: `[${Math.round((x - f.rect.x) / f.rect.width * g[0])}, ${Math.round((y - f.rect.y) / f.rect.height * g[1])}]` };
      }
      case 'scroll': {
        const dir = a.scroll_direction, n = Math.min(Math.max(Math.round(a.scroll_amount ?? 3), 1), 50);
        if (!['up', 'down', 'left', 'right'].includes(dir)) throw new Error('scroll_direction must be up, down, left or right');
        const p = a.coordinate && this.point(a.coordinate);
        await this.mouse(p ? [p] : [], () => this.withMods(a.text, async () => {
          if (p) await this.glide(p);
          for (let i = 0; i < n; i++) { this.check(); native.wheel(dir === 'up' || dir === 'right' ? 1 : -1, dir === 'left' || dir === 'right'); await sleep(10); }
        }));
        break;
      }
      case 'type': {
        if (typeof a.text !== 'string') throw new Error('text is missing');
        await this.keyboard(async () => {
          const chars = [...a.text.replace(/\r\n?/g, '\n')];
          for (let i = 0; i < chars.length; i++) {
            // Never keep typing into a window that took over, or over the person's own typing.
            if (i % 16 === 0) {
              this.check();
              if (this.personActive()) {
                const at = native.cursor();
                if (this.expected && (at[0] !== this.expected[0] || at[1] !== this.expected[1]) && !native.buttonDown()) { this.expected = at; native.resetBaseline(); } // only the mouse moved
                else throw new Stopped('person');
              }
              if (i) this.forbid(native.foreground());
            }
            native.typeChar(chars[i]);
            if (this.speed.char) await sleep(this.speed.char); else if (i % 24 === 23) await sleep(4);
          }
        });
        break;
      }
      case 'key': {
        const vks = native.parseCombo(a.text), n = Math.min(Math.max(a.repeat ?? 1, 1), 100);
        await this.keyboard(async () => {
          for (let i = 0; i < n; i++) { this.check(); native.keysDown(vks); await sleep(10); native.keysUp(vks); await sleep(12); }
        });
        break;
      }
      case 'hold_key': {
        const vks = native.parseCombo(a.text), end = Date.now() + Math.min(a.duration ?? 1, 300) * 1000;
        await this.keyboard(async () => {
          native.keysDown(vks);
          try { while (Date.now() < end) { this.check(); await sleep(30); } } finally { native.keysUp(vks); }
        });
        break;
      }
      case 'wait': {
        const end = Date.now() + Math.min(a.duration ?? 1, 300) * 1000;
        while (Date.now() < end) { this.check(); await sleep(50); }
        break;
      }
      default: throw new Error(`Unknown action "${name}"`);
    }
    await sleep(this.speed.settle);
    return { text: 'OK' };
  }
}
