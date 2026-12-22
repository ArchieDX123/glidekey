// One interface for mouse, keyboard and windows; the implementation depends on the system.
const impl = process.platform === 'darwin' ? await import('./mac.js') : await import('./win32.js');
export const { moveTo, mouseDown, mouseUp, wheel, cursor, parseCombo, keysDown, keysUp, typeChar, userInput, resetBaseline, pressed, buttonDown, escDown,
  foreground, windowAt, focusWindow, pidOf, processName, MODIFIERS } = impl;
export const isMac = process.platform === 'darwin';
