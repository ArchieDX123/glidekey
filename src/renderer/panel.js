import { strings } from './i18n.js';
import { icon, ACTION_ICON } from './icons.js';
const $ = id => document.getElementById(id);
let S, T, status = 'idle', listening = false, paused = false, voice = {}, history = [], at = 0, step = null, startedAt = 0, ticker;

for (const [id, i] of [['mic', 'mic'], ['settings', 'sliders'], ['hide', 'close'], ['send', 'send'], ['stop', 'stop']]) $(id).append(icon(i));
const labelled = (id, i, text) => $(id).replaceChildren(icon(i, 15), text);

/** Pick the accent that stays readable on whatever background the person chose. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
}
function applyStyle(style, el = document.documentElement) {
  const light = luminance(style.background) > .3;
  const vars = { '--bg': style.background, '--fg': style.text, '--accent': light ? '#0a62b8' : '#6bb8ff', '--on-accent': light ? '#fff' : '#08182a', '--warn': light ? '#9a5200' : '#ffc061' };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
}
function applySettings(s) {
  S = s; T = { ...strings.en, ...strings[s.language] };
  document.documentElement.lang = s.language;
  applyStyle(s.style);
  for (const id of ['mic', 'stop', 'settings', 'hide', 'send']) { $(id).title = T[id]; $(id).ariaLabel = T[id]; }
  labelled('new', 'plus', T.newChat); labelled('copy', 'copy', T.copy); labelled('clear', 'eraser', T.clear);
  $('no').textContent = T.deny;
  render();
}
const busy = () => ['thinking', 'acting', 'confirm'].includes(status);
function describe({ action, detail = {} }) {
  const key = { left_click: 'click', middle_click: 'click', triple_click: 'double_click', left_mouse_down: 'left_click_drag', left_mouse_up: 'left_click_drag', zoom: 'screenshot', switch_display: 'screenshot', cursor_position: 'screenshot', hold_key: 'key' }[action] ?? action;
  const extra = ['type', 'key', 'hold_key'].includes(action) ? detail.text : detail.name ?? detail.url;
  return (T['a_' + key] ?? T.acting) + (extra ? ` ${['type'].includes(action) ? `“${String(extra).slice(0, 60)}”` : extra}` : '');
}
function render() {
  const p = $('panel');
  p.dataset.status = status;
  p.classList.toggle('busy', busy());
  p.classList.toggle('hearing', listening);
  const text = !!$('input').value.trim();
  $('stop').hidden = !busy() || text;
  $('send').hidden = !text;
  $('mic').ariaPressed = String(listening);
  $('input').placeholder = listening && voice.live ? voice.live : busy() ? T.placeholderBusy : T.placeholder;
  $('input').ariaLabel = T.placeholder;
  $('status').textContent = busy() ? '' : voice.loading != null ? T.loadingVoice.replace('{n}', voice.loading) : voice.busy ? T.hearing : listening ? T.listening : '';
  $('live').hidden = !busy() || status === 'confirm';
  if (busy()) {
    const s = status === 'acting' && step;
    $('live-icon').replaceChildren(icon(paused ? 'cursor' : s ? ACTION_ICON[s.action] ?? 'cursor' : 'spark', 16));
    $('live-text').textContent = paused ? T.pausedLong : s ? describe(s) : T.thinkingLong;
    if (!ticker) { startedAt = Date.now(); ticker = setInterval(tick, 500); tick(); }
  } else { clearInterval(ticker); ticker = null; }
}
function tick() { const s = Math.floor((Date.now() - startedAt) / 1000); $('live-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function show(id, text) { $(id).textContent = text; $('log').hidden = false; }
function speak(text) {
  if (!S.voice.speak || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text), lang = S.voice.lang || S.language;
  u.lang = lang;
  u.voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang)) ?? null;
  speechSynthesis.speak(u);
}
glide.on('agent', ev => {
  if (ev.user) { show('said', ev.user); $('reply').textContent = ''; speechSynthesis.cancel(); }
  if (ev.progress || ev.partial) show('reply', ev.progress ?? ev.partial);
  if ('paused' in ev) paused = ev.paused;
  if (ev.tokens) $('tokens').textContent = `${(ev.tokens.input + ev.tokens.output).toLocaleString(S.language)} ${T.tokens}`;
  if (ev.action) step = ev;
  if (ev.status === 'thinking') step = null;
  if (ev.action === 'draw') $('clear').hidden = false;
  if (ev.voiceError) show('reply', `${T.voiceFailed} ${ev.voiceError}`);
  if (ev.status) {
    status = ev.status;
    if (status === 'done') { show('reply', ev.text || T.done); speak(ev.text); status = 'idle'; }
    if (status === 'ignored') { show('reply', T.notForMe); status = 'idle'; }
    if (status === 'stopped') { show('reply', T.stopped); status = 'idle'; }
    if (status === 'error') show('reply', ev.error);
    if (!busy()) paused = false;
  }
  render();
});
glide.on('confirm', c => {
  $('ask').hidden = !c;
  if (!c) return;
  $('ask-icon').replaceChildren(icon({ send: 'send', delete: 'trash', purchase: 'cart', continue: 'clock', settings: 'sliders', step: 'cursor' }[c.kind] ?? 'shield'));
  $('ask-title').textContent = T['k_' + c.kind] ?? T.k_other;
  $('ask-text').textContent = c.summary;
  $('yes').textContent = c.kind === 'continue' ? T.continueBtn : T.allow;
});
glide.on('listening', on => { listening = on; if (!on) { wave(0); voice.live = ''; } render(); });
const bars = [...document.querySelectorAll('#wave i')], shape = [.45, .8, 1, .7, .4];
function wave(v) { bars.forEach((b, i) => { b.style.transform = `scaleY(${.16 + .84 * Math.min(1, v * shape[i] * (.75 + Math.random() * .5))})`; }); }
glide.on('level', wave);
glide.on('live', text => { voice.live = text; render(); });
glide.on('voice-state', v => {
  if (v.error) show('reply', `${T.voiceFailed} ${v.error}`);
  if ('loading' in v) voice.loading = v.loading < 100 ? v.loading : null;
  if (v.ready || v.error) voice.loading = null;
  if ('busy' in v) voice.busy = v.busy;
  render();
});
glide.on('settings', applySettings);
glide.on('focus-input', () => $('input').focus());

const input = $('input');
function submit() {
  const text = input.value.trim();
  if (!text) return;
  history.push(text); at = history.length;
  input.value = '';
  render();
  glide.call('instruct', text);
}
input.addEventListener('input', () => { glide.call('composing', !!input.value); render(); });
$('send').onclick = submit;
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  if (e.key === 'ArrowUp' && (at === history.length ? !input.value : true) && at > 0) { e.preventDefault(); input.value = history[--at]; }
  else if (e.key === 'ArrowDown' && at < history.length) { e.preventDefault(); input.value = history[++at] ?? ''; }
});
const toggleMic = () => glide.call('listen', !listening);
addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); toggleMic(); } });
$('mic').onclick = toggleMic;
$('stop').onclick = () => glide.call('stop');
$('settings').onclick = () => glide.call('open-settings');
$('hide').onclick = () => glide.call('hide');
$('yes').onclick = () => glide.call('confirm', true);
$('no').onclick = () => glide.call('confirm', false);
$('clear').onclick = () => { glide.call('clear-drawings'); $('clear').hidden = true; };
$('new').onclick = () => { glide.call('new-chat'); $('log').hidden = true; $('clear').hidden = true; $('tokens').textContent = $('said').textContent = $('reply').textContent = ''; status = 'idle'; render(); };
$('copy').onclick = async () => { await glide.call('copy', $('reply').textContent); labelled('copy', 'check', T.copied); setTimeout(() => labelled('copy', 'copy', T.copy), 1400); };

applySettings(await glide.call('get-settings'));
new ResizeObserver(() => glide.call('panel-height', $('panel').offsetHeight + 28)).observe($('panel'));
