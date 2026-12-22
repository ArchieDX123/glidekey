const { contextBridge, ipcRenderer } = require('electron');
const INVOKE = ['get-settings', 'instruct', 'stop', 'confirm', 'composing', 'listen', 'new-chat', 'clear-drawings', 'hide', 'open-settings', 'use-now', 'copy',
  'panel-height', 'open-key-page', 'save', 'save-provider', 'list-models', 'test-provider', 'set-hotkey'];
const SEND = ['engine-reply', 'voice-level', 'voice-state', 'voice-audio', 'voice-text'];
const ON = ['agent', 'confirm', 'settings', 'listening', 'level', 'voice-state', 'focus-input', 'draw', 'cursor', 'tap', 'busy', 'call'];
contextBridge.exposeInMainWorld('glide', {
  call: (ch, ...a) => { if (!INVOKE.includes(ch)) throw new Error(ch); return ipcRenderer.invoke(ch, ...a); },
  send: (ch, d) => { if (SEND.includes(ch)) ipcRenderer.send(ch, d); },
  on: (ch, fn) => { if (ON.includes(ch)) ipcRenderer.on(ch, (_, d) => fn(d)); },
});
