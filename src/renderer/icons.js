// One icon family: 24 px grid, 1.7 px rounded strokes.
const P = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.500a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" stroke="none"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  sliders: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>',
  close: '<path d="M6.5 6.500l11 11M17.5 6.500l-11 11"/>',
  plus: '<path d="M12 5.500v13M5.5 12h13"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.500v-.5a1.5 1.5 0 0 0-1.5-1.500H6A2.5 2.5 0 0 0 3.5 6v8A1.5 1.5 0 0 0 5 15.500h.5"/>',
  check: '<path d="M5 12.500l4.5 4.500L19 7.5"/>',
  eraser: '<path d="M8.5 19.500h11M5 14.500l9-9a2 2 0 0 1 2.8 0l2.7 2.700a2 2 0 0 1 0 2.800l-8.5 8.500H8.500L5 17.300a2 2 0 0 1 0-2.800zM10 9.500l5.5 5.5"/>',
  cursor: '<path d="M5 4.500l14 5.5-6 2.5-2.5 6z"/>',
  keyboard: '<rect x="3" y="6.5" width="18" height="11" rx="2.5"/><path d="M7 10.500h.01M10.3 10.500h.01M13.7 10.500h.01M17 10.500h.01M8.5 14h7"/>',
  scroll: '<rect x="7.5" y="3.5" width="9" height="17" rx="4.5"/><path d="M12 7.500v3"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  pen: '<path d="M4 20l1-4.500L16.5 4a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.800L8.5 19z"/>',
  window: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9h17"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.500V12l3 2"/>',
  spark: '<path d="M12 3.500l1.9 5.100a2.5 2.5 0 0 0 1.5 1.500l5.1 1.9-5.1 1.900a2.5 2.5 0 0 0-1.5 1.500L12 20.500l-1.9-5.100a2.5 2.5 0 0 0-1.5-1.500L3.5 12l5.1-1.900a2.5 2.5 0 0 0 1.5-1.500z"/>',
  shield: '<path d="M12 3.500l7.5 2.800v5.200c0 4.6-3.1 7.8-7.5 9-4.4-1.2-7.5-4.4-7.5-9V6.300z"/><path d="M9 12l2.2 2.200L15.2 10"/>',
  palette: '<path d="M12 3.500a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.9 1.9-1.8 0-1.2-1-1.5-1-2.5 0-.9.7-1.5 1.7-1.500h2.200a3.7 3.7 0 0 0 3.7-3.700c0-4.2-3.9-7.5-8.5-7.500z"/><path d="M8 11.500h.01M11 8h.01M15.5 8.500h.01"/>',
  key: '<circle cx="8" cy="15.5" r="4"/><path d="M11 12.500l8-8M16 7.500l2.5 2.5"/>',
  alert: '<path d="M12 8.500v4.500M12 16.300h.01"/><circle cx="12" cy="12" r="8.5"/>',
  trash: '<path d="M4.5 6.500h15M9 6.500V4.500h6v2M6.5 6.500l.8 12a1.5 1.5 0 0 0 1.5 1.400h6.400a1.5 1.5 0 0 0 1.5-1.400l.8-12M10 10.500v5.500M14 10.500v5.5"/>',
  cart: '<path d="M3.5 4.500h2l2.2 10.500h9.600l2-7.500H6.2"/><circle cx="9" cy="19" r="1.3"/><circle cx="16" cy="19" r="1.3"/>',
  external: '<path d="M13.5 4.500h6v6M19.5 4.500l-8 8M10 5.500H6.500a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V14"/>',
  chevron: '<path d="M7 10l5 5 5-5"/>',
};
export function icon(name, size = 20) {
  const t = document.createElement('template');
  t.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? P.alert}</svg>`;
  return t.content.firstChild;
}
/** What the assistant is doing right now -> icon */
export const ACTION_ICON = {
  screenshot: 'eye', zoom: 'eye', left_click: 'cursor', right_click: 'cursor', middle_click: 'cursor', double_click: 'cursor', triple_click: 'cursor', mouse_move: 'cursor',
  left_click_drag: 'cursor', left_mouse_down: 'cursor', left_mouse_up: 'cursor', scroll: 'scroll', type: 'keyboard', key: 'keyboard', hold_key: 'keyboard', wait: 'clock',
  open_app: 'window', open_url: 'window', switch_display: 'window', draw: 'pen',
};
