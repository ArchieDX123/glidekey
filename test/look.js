// Pictures of every screen in light and dark. Does not touch the mouse.
import fs from 'node:fs';
import path from 'node:path';
import { app, nativeTheme } from 'electron';
const OUT = process.env.OUT;
app.setPath('userData', path.join(OUT, 'data-look'));
process.env.GLIDEKEY_TEST = '1'; process.env.GLIDEKEY_CAPTURABLE = '1';
const EN = {"Zet de cijfers van november in een grafiek": "Put the November figures in a chart", "Omzet november": "November revenue", "Ik open Excel en selecteer kolom B.": "I am opening Excel and selecting column B.", "Mail aan Sanne met onderwerp \"Offerte november\" en 1 bijlage.": "Email to Sanne with subject \"November quote\" and 1 attachment.", "De grafiek staat naast de tabel. November was de beste maand, met 18% meer omzet dan oktober.": "The chart is next to the table. November was the best month, with 18% more revenue than October."};
const T = s => (process.env.LANG_UI === 'en' ? EN[s] : s);
const wait = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(1), 40000);
(async () => {
  const { start } = await import('../src/main/main.js');
  const g = await start();
  g.settings.save({ lang: process.env.LANG_UI ?? 'nl', provider: 'anthropic', style: { background: '#17191e', text: '#f4f5f7' } });
  const shot = async (w, f) => fs.writeFileSync(path.join(OUT, f), (await w.webContents.capturePage()).toPNG());
  g.W.panel.webContents.on('console-message', e => console.log('panel:', e.message)); g.W.panel.reload(); await wait(700); g.W.panel.showInactive();
  const say = (ch, d) => g.W.panel.webContents.send(ch, d);
  await wait(300); await shot(g.W.panel, 'p1.png');
  say('listening', true); for (let i = 0; i < 6; i++) { say('level', .8); await wait(60); } await shot(g.W.panel, 'p2.png'); say('listening', false);
  say('agent', { user: T('Zet de cijfers van november in een grafiek'), status: 'thinking' }); await wait(350); await shot(g.W.panel, 'p3.png');
  say('agent', { status: 'acting' }); say('agent', { action: 'type', detail: { text: T('Omzet november') }, tokens: { input: 8200, output: 320 } }); say('agent', { progress: T('Ik open Excel en selecteer kolom B.') }); await wait(300); await shot(g.W.panel, 'p4.png');
  say('agent', { status: 'confirm' }); say('confirm', { kind: 'send', summary: T('Mail aan Sanne met onderwerp "Offerte november" en 1 bijlage.') }); await wait(350); await shot(g.W.panel, 'p5.png');
  say('confirm', null); say('agent', { status: 'done', text: T('De grafiek staat naast de tabel. November was de beste maand, met 18% meer omzet dan oktober.') }); await wait(350); await shot(g.W.panel, 'p6.png');
  for (const theme of ['light', 'dark']) {
    nativeTheme.themeSource = theme;
    g.openSettings(); await wait(900);
    const js = c => g.W.settings.webContents.executeJavaScript(c);
    for (let i = 0; i < 5; i++) { await js(`document.querySelectorAll('nav button')[${i}].click()`); await wait(260); await shot(g.W.settings, `s-${theme}-${i}.png`); }
    if (theme === 'light') { await js(`document.querySelectorAll('nav button')[0].click();document.querySelector('main').scrollTop=999`); await wait(200); await shot(g.W.settings, 's-light-5.png'); }
    g.W.settings.close(); await wait(150);
  }
  app.exit(0);
})().catch(e => { console.log(e.stack); app.exit(1); });
