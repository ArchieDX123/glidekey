import { strings } from './i18n.js';
import { icon } from './icons.js';
let S, T, tab = 'model', models = {}, tested = {}, voiceProgress = '';
const $ = q => document.querySelector(q);

/** h('div.cls', { props }, ...children) */
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) if (v != null) (k in e ? (e[k] = v) : e.setAttribute(k, v));
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
let uid = 0;
const save = p => glide.call('save', p), saveVoice = p => save({ voice: p });
const card = (...kids) => h('div.card', {}, ...kids);

/** A setting: name and explanation, with its control below or (side) on the right. */
function item(label, control, { hint, side } = {}) {
  const target = control.matches('input,select,textarea') ? control : control.querySelector('input:not([type=radio]),select,textarea');
  const id = 'f' + ++uid;
  if (target) target.id = id;
  const name = target ? h('label.label', { htmlFor: id }, label) : h('span.label', { id }, label);
  if (!target) control.setAttribute('aria-labelledby', id);
  return h('div.item' + (side ? '.side' : ''), {}, h('div', {}, name, hint && h('span.hint', {}, hint)), control);
}
const segment = (name, options, value, onchange) => h('div.seg', { role: 'radiogroup' }, options.map(([v, text]) =>
  h('label', {}, h('input', { type: 'radio', name, checked: v === value, onchange: () => onchange(v) }), text)));
const select = (options, value, onchange) => h('span.select', {}, h('select', { onchange: e => onchange(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t))), icon('chevron', 18));
const toggle = (checked, onchange) => h('input.switch', { type: 'checkbox', role: 'switch', checked, onchange: e => onchange(e.target.checked) });
const providerName = p => (p.id === 'custom' && S.language === 'nl' ? 'Eigen server (OpenAI-compatibel)' : p.name);
const clean = e => String(e.message).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');

/** Text field with a searchable list; free text stays possible. */
function combo(input, options) {
  const list = h('div', { role: 'listbox', hidden: true });
  const box = h('div.combo', {}, input, list);
  let at = -1;
  const pick = v => { input.value = v; close(); input.dispatchEvent(new Event('change')); };
  const close = () => { list.hidden = true; input.ariaExpanded = 'false'; at = -1; };
  const open = all => {
    const q = all ? '' : input.value.toLowerCase(), hits = options().filter(m => m.toLowerCase().includes(q)).slice(0, 300);
    if (!hits.length) return close();
    list.replaceChildren(...hits.map(m => h('div', { role: 'option', 'aria-selected': String(m === input.value), onmousedown: e => { e.preventDefault(); pick(m); } }, m)));
    list.hidden = false; input.ariaExpanded = 'true';
  };
  input.setAttribute('role', 'combobox');
  input.onclick = () => open(true);
  input.oninput = () => open(false);
  input.onblur = close;
  input.onkeydown = e => {
    if (e.key === 'Escape') return close();
    if (e.key === 'Enter' && at >= 0 && !list.hidden) { e.preventDefault(); return pick(list.children[at].textContent); }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    if (list.hidden) open(true);
    const n = list.children.length;
    if (!n) return;
    at = (at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    [...list.children].forEach((c, i) => { c.ariaSelected = String(i === at); if (i === at) c.scrollIntoView({ block: 'nearest' }); });
  };
  return { box, open };
}

const MAIN = ['anthropic', 'openai', 'google', 'openrouter'];
const pages = {
  model() {
    const p = S.catalog.find(x => x.id === S.provider), own = S.providers[p.id] ?? {};
    const choose = async id => { await save({ provider: id }); draw(); };
    const tiles = h('div.tiles', { role: 'radiogroup', 'aria-label': T.provider }, MAIN.map(id => {
      const x = S.catalog.find(c => c.id === id), [, name, by] = x.name.match(/^(\w+)(?: \((.+)\))?/);
      return h('button.tile', { role: 'radio', 'aria-checked': String(id === p.id), onclick: () => choose(id) }, h('span.mono', {}, { anthropic: 'Cl', openai: 'GP', google: 'Ge', openrouter: 'Or' }[id]), h('span', {}, h('strong', {}, name), h('small', {}, by ?? T.manyModels)), S.providers[id]?.hasKey && h('span.tick', { title: T.keyReady }, icon('check', 17)));
    }));
    const others = S.catalog.filter(x => !MAIN.includes(x.id));
    const more = select([['', T.chooseMore], ...others.map(x => [x.id, providerName(x) + (S.providers[x.id]?.hasKey ? '  ✓' : '')])], MAIN.includes(p.id) ? '' : p.id, v => v && choose(v));

    const out = h('div.out', { role: 'status' });
    const say = (text, cls = '') => { out.className = 'out ' + cls; out.textContent = text; };
    const pill = h('span.pill');
    const state = () => { const has = S.providers[p.id]?.hasKey; pill.className = 'pill' + (tested[p.id] || has ? ' ok' : ''); pill.textContent = tested[p.id] ? T.connected : has ? T.keyReady : p.keyless ? '' : T.notConnected; pill.hidden = !pill.textContent; };
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: own.hasKey ? T.keySaved : T.keyPaste });
    const model = h('input', { value: own.model ?? p.model ?? '', spellcheck: false, autocomplete: 'off' });
    const url = p.editableURL && h('input', { value: own.baseURL || p.baseURL, placeholder: 'https://…/v1', spellcheck: false });
    const pickModel = combo(model, () => models[p.id] ?? []);
    async function commit() {
      const patch = { model: model.value, ...(url && { baseURL: url.value }), ...(key.value.trim() && { key: key.value.trim() }) };
      key.value = '';
      tested[p.id] = false;
      await glide.call('save-provider', p.id, patch);
      S = await glide.call('get-settings');
      if (patch.key) { key.placeholder = T.keySaved; remove.hidden = false; }
      state();
    }
    for (const f of [key, model, url]) if (f) f.onchange = () => commit().catch(e => say(clean(e), 'bad'));
    const busy = async (b, fn) => { b.disabled = true; try { await commit(); await fn(); } catch (e) { say(clean(e), 'bad'); } b.disabled = false; };
    const load = h('button.btn', { onclick: () => busy(load, async () => {
      models[p.id] = await glide.call('list-models', p.id);
      say(T.modelsFound.replace('{n}', models[p.id].length), 'ok');
      model.focus(); pickModel.open(true);
    }) }, T.loadModels);
    const go = h('button.btn.primary', { hidden: true, onclick: () => glide.call('use-now') }, T.startNow);
    const test = h('button.btn.primary', { onclick: () => busy(test, async () => {
      say(T.testing);
      const r = await glide.call('test-provider', p.id);
      if (!r.sees) return say(T.testBlind.replace('{x}', r.text), 'bad');
      tested[p.id] = true; state();
      say(T.testOk.replace('{ms}', r.ms), 'ok');
      test.classList.remove('primary'); go.hidden = false;
    }) }, T.test);
    const remove = h('button.btn', { hidden: !own.hasKey, title: T.removeKey, ariaLabel: T.removeKey, onclick: async () => { tested[p.id] = false; await glide.call('save-provider', p.id, { key: '' }); draw(); } }, icon('trash', 17));
    state();
    return [tiles, card(item(T.moreProviders, more, { side: true })),
      card(h('div.head', {}, providerName(p), pill),
        url && item(T.baseURL, url),
        item(T.apiKey, h('div.line', {}, key, remove, p.keyUrl && h('button.btn', { onclick: () => glide.call('open-key-page', p.id) }, T.getKey, icon('external', 15))), { hint: T.keyNote }),
        item(T.model, h('div.line', {}, pickModel.box, load), { hint: T.modelNote }),
        h('div.foot', {}, test, go, out)),
      card(item(T.modelSpeed, segment('ms', ['fastest', 'default', 'thorough'].map(v => [v, T[v]]), S.modelSpeed, v => save({ modelSpeed: v })), { hint: T.modelSpeedNote }),
        item(T.coords, segment('co', [['auto', T.coordsAuto], ['pixels', T.coordsPixels], ['grid', T.coordsGrid]], S.coords, v => save({ coords: v })), { hint: T.coordsNote }))];
  },
  voice() {
    const v = S.voice, local = v.engine === 'local';
    const langs = [['', T.langAuto], ['nl', 'Nederlands'], ['en', 'English'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['it', 'Italiano'], ['pt', 'Português'], ['pl', 'Polski'], ['tr', 'Türkçe'], ['uk', 'Українська'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['ja', '日本語'], ['zh', '中文']];
    return [card(
      item(T.voiceEngine, select([['local', T.voiceLocal], ['openai', 'OpenAI'], ['groq', 'Groq'], ['mistral', 'Mistral'], ['custom', providerName({ id: 'custom', name: 'Custom (OpenAI-compatible)' })]], v.engine, async e => { await saveVoice({ engine: e, cloudModel: '' }); draw(); }), { side: true, hint: local ? T.voiceNote : T.voiceCloudNote }),
      local ? item(T.voiceModel, select([['onnx-community/whisper-base', T.wBase], ['onnx-community/whisper-small', T.wSmall]], v.model, m => saveVoice({ model: m })), { side: true, hint: voiceProgress || null })
        : item(T.cloudModel, h('input', { value: v.cloudModel, onchange: e => saveVoice({ cloudModel: e.target.value.trim() }) })),
      item(T.voiceLang, select(langs, v.lang, l => saveVoice({ lang: l })), { side: true })),
    card(item(T.speak, toggle(v.speak, on => saveVoice({ speak: on })), { side: true, hint: T.speakNote }))];
  },
  control() {
    const keys = combo => h('span.keys', {}, combo.split('+').map(k => h('kbd', {}, k.replace('Control', 'Ctrl'))));
    const slot = h('div.line', {}, keys(S.hotkey)), hint = h('span.hint', {}, T.hotkeyNote);
    const change = h('button.btn', { onclick: () => { change.textContent = T.hotkeyPress; change.classList.add('primary'); } }, T.change);
    const reset = () => { change.textContent = T.change; change.classList.remove('primary'); };
    change.onblur = reset;
    change.onkeydown = async e => {
      if (!change.classList.contains('primary') || e.key === 'Tab') return;
      e.preventDefault();
      if (e.key === 'Escape') return reset();
      const k = e.code === 'Space' ? 'Space' : /^Key|^Digit/.test(e.code) ? e.code.slice(-1) : /^F\d+$/.test(e.code) ? e.code : null;
      const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
      if (!k || (!mods.length && !/^F\d+$/.test(k))) return;
      const combo = [...mods, k].join('+'), ok = await glide.call('set-hotkey', combo);
      hint.textContent = ok ? T.saved : T.hotkeyBad;
      if (ok) slot.replaceChildren(keys(combo), change);
      reset();
    };
    slot.append(change);
    return [card(h('div.item.side', {}, h('div', {}, h('span.label', {}, T.hotkey), hint), slot),
      item(T.actionSpeed, segment('as', ['deliberate', 'balanced', 'fast'].map(v => [v, T[v]]), S.actionSpeed, v => save({ actionSpeed: v })), { side: true })),
    card(item(T.stepLimit, h('input.num', { type: 'number', min: 5, max: 1000, value: S.stepLimit, onchange: e => save({ stepLimit: Math.min(1000, Math.max(5, Number(e.target.value) || 60)) }) }), { side: true, hint: T.stepLimitNote }),
      item(T.language, select([['', T.langAuto], ['nl', 'Nederlands'], ['en', 'English']], S.lang, async v => { await save({ lang: v }); draw(); }), { side: true }))];
  },
  safety() {
    const mode = (v, i) => h('label.tile', {}, h('input', { type: 'radio', name: 'cm', checked: S.confirmMode === v, onchange: () => save({ confirmMode: v }) }), icon(i, 22), h('span', {}, h('strong', {}, T[v + 'Short']), h('small', {}, T[v + 'Note'])));
    return [h('div.pick', { role: 'radiogroup', 'aria-label': T.confirmMode }, mode('risky', 'shield'), mode('every', 'cursor')),
      card(item(T.alwaysAsk, h('textarea', { rows: 2, value: S.alwaysAsk, placeholder: T.alwaysAskPh, onchange: e => save({ alwaysAsk: e.target.value }) })),
        item(T.blockedApps, h('textarea', { rows: 2, value: S.blockedApps, spellcheck: false, onchange: e => save({ blockedApps: e.target.value }) }), { hint: T.blockedNote })),
      h('div.notice', {}, icon('alert', 20), h('p', {}, T.safetyNote))];
  },
  look() {
    const presets = { graphite: ['#17191e', '#f4f5f7'], white: ['#ffffff', '#1b1e24'], midnight: ['#0f1b33', '#eef3fb'], forest: ['#12261f', '#eef6f1'] };
    const now = S.style, set = async (background, text) => { await save({ style: { background, text } }); S.style = { background, text }; draw(); };
    const mini = h('div.mini', {}, h('div', {}, h('img', { src: 'logo.svg', alt: '' }), h('span', {}, T.placeholder), icon('mic', 18)), h('p', {}, h('small', {}, T.previewSaid), T.previewReply));
    mini.style.setProperty('--pbg', now.background); mini.style.setProperty('--pfg', now.text);
    const colour = k => h('input', { type: 'color', value: now[k], onchange: e => set(k === 'background' ? e.target.value : now.background, k === 'text' ? e.target.value : now.text) });
    return [card(h('div.stage', { 'aria-label': T.preview }, mini),
      item(T.panelColour, h('div.swatches', {}, Object.entries(presets).map(([n, [b, f]]) => { const i = h('i'); i.style.background = b; return h('button.swatch', { 'aria-pressed': String(b === now.background && f === now.text), onclick: () => set(b, f) }, i, T[n]); })), { hint: T.panelColourNote })),
    card(item(T.background, colour('background'), { side: true }), item(T.textColor, colour('text'), { side: true }))];
  },
};
const TABS = { model: ['Model', 'key'], voice: ['Voice', 'mic'], control: ['Control', 'cursor'], safety: ['Safety', 'shield'], look: ['Look', 'palette'] };
function draw(focus) {
  T = { ...strings.en, ...strings[S.language] };
  document.documentElement.lang = S.language;
  $('nav header').replaceChildren(h('img', { src: 'logo.svg', alt: '' }), 'Glidekey');
  $('nav [role=tablist]').replaceChildren(...Object.entries(TABS).map(([k, [n, i]]) => h('button', { role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; draw(true); } }, icon(i, 18), T['tab' + n])));
  $('nav small').textContent = `${T.version} ${S.version}`;
  const top = $('main').scrollTop, n = TABS[tab][0];
  $('main').replaceChildren(h('div.drag'), h('div.page', {}, h('h1', {}, T['tab' + n]), h('p.sub', {}, T['sub' + n]), ...pages[tab]().filter(Boolean)));
  $('main').scrollTop = focus ? 0 : top;
  if (focus) $('nav [aria-selected=true]').focus();
}
glide.on('settings', s => { S = s; });
glide.on('voice-state', v => { if (v.loading != null) voiceProgress = `${v.loading}% / ${v.mb} MB`; if (v.ready) voiceProgress = ''; });
S = await glide.call('get-settings');
draw();
