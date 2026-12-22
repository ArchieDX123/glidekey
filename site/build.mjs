// Writes public/index.html (Dutch) and public/en.html (English). Run: npm run build
import fs from 'node:fs';
const MAC = process.env.MAC === '1'; // switch on once the Mac version is built and tested
const WIN = 'M3 5.5 10.5 4.4v7.1H3zM11.5 4.25 21 3v8.5h-9.5zM3 12.5h7.5v7.1L3 18.5zM11.5 12.5H21V21l-9.5-1.25z';
const APPLE = 'M16.7 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8C6.3 7.5 4 9.2 4 12.9c0 3.8 2.9 8.1 4.9 8.1 1.1 0 1.6-.8 3-.8s1.8.8 3 .8c2.1 0 3.6-3.7 4-5-.1 0-2.2-.9-2.2-3.3zM14.4 5.9c.6-.8 1.1-1.9 1-2.9-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.7-1.3z';
const L = {
  nl: { file: 'index.html', other: ['/en', 'English', 'en'], title: 'Glidekey – bedien je computer met je stem', desc: 'Gratis app die je computer voor je bedient: zeg of typ wat er moet gebeuren. Werkt met je eigen API-key van Claude, ChatGPT, Gemini en meer.',
    nav: ['Zo werkt het', 'Veiligheid', 'Vragen', 'Downloaden'], h1: 'Zeg wat er moet gebeuren. Glidekey doet het.',
    lead: 'Een gratis app die klikt, typt en scrolt in je eigen programma’s. Je gebruikt je eigen API-key van Claude, ChatGPT, Gemini of een andere aanbieder.',
    win: 'Download voor Windows', mac: 'Download voor Mac', soon: 'Mac: bijna klaar', free: 'Gratis en open source. Je betaalt alleen je AI-aanbieder voor wat je verbruikt.',
    sheet: 'Omzet 2026', months: ['Juli', 'Augustus', 'September', 'Oktober', 'November'], fmt: n => n.toLocaleString('nl-BE'), alt: 'Glidekey werkt in een voorbeeldspreadsheet en typt “Omzet november”',
    how: 'Eén balk, boven alles wat je doet', steps: [
      ['Praat of typ', 'Druk op <kbd>Ctrl + Spatie</kbd> en zeg het zoals je het tegen een collega zou zeggen. Spraak wordt standaard op je eigen computer omgezet in tekst.', 'listen', 'De balk van Glidekey luistert'],
      ['Kijk mee en stuur bij', 'Je ziet elke stap. Zeg onderweg “nee, die andere” en hij past zich aan. Klik of typ je zelf, dan wacht hij.', 'busy', 'Glidekey laat zien wat hij aan het doen is'],
      ['Klaar', 'Je krijgt een kort antwoord. Wil je het liever leren? Vraag hoe het moet, dan tekent hij pijlen en cirkels op je scherm.', 'done', 'Glidekey vertelt dat de grafiek klaar is']],
    safe: 'Jij houdt het laatste woord', safeList: [['Vraagt het eerst', 'Voor versturen, verwijderen, betalen of installeren hoort hij je toestemming te vragen.'], ['Stopt meteen', 'Twee keer Esc of de stopknop, altijd.'], ['Blijft uit je wachtwoorden', 'Bekende wachtwoord-apps staan standaard op de verboden lijst. Je vult die zelf aan.'], ['Kan fouten maken', 'Het AI-model beslist wat riskant is en kan zich vergissen. Blijf meekijken.']], safeAlt: 'Glidekey vraagt toestemming voor het versturen van een mail',
    keys: 'Neem je eigen AI mee', keysP: 'Plak je key, test de verbinding en begin. Je key staat versleuteld op je eigen computer en gaat alleen naar de aanbieder die jij kiest. Glidekey heeft geen account, geen server en geen tracking.', more: 'en andere', keysAlt: 'Instellingen van Glidekey met de keuze van een aanbieder',
    faq: 'Goed om te weten', qs: [
      ['Wat kost het?', 'De app is gratis. Je aanbieder rekent per gebruik, want bij elke stap gaat er een screenshot naar het model. Stel bij je aanbieder een limiet in. Een abonnement zoals ChatGPT Plus of Claude Pro geeft normaal geen API-tegoed.'],
      ['Wat ziet de AI van mijn scherm?', 'Alles wat zichtbaar is op het scherm waar Glidekey werkt, gaat naar de aanbieder die je koos. Sluit dus vensters met gevoelige gegevens. Glidekey zelf bewaart geen screenshots.'],
      ['Wat hoort de microfoon?', 'Alleen als je hem aanzet. Het geluid blijft standaard op je computer, maar de tekst van wat hij hoort gaat naar je AI-aanbieder, ook als het voor iemand anders bedoeld was. Zet hem dus uit bij privégesprekken.'],
      ['Hoe snel is het?', 'Het meeste wachten is op het AI-model. Je kiest zelf tussen Snelst, Slimmer en Slimst. Spraak wordt meestal binnen een seconde na je zin omgezet in tekst.'],
      ['Waarom waarschuwt mijn computer bij het openen?', 'De app is nieuw en nog niet ondertekend met een betaald certificaat. Bij de download staat hoe je hem toch opent. De broncode is openbaar.'],
      ['Is dit van OpenAI?', 'Nee. Glidekey is geïnspireerd op ChatGPT Skydive, maar staat los van OpenAI, Anthropic, Google en andere aanbieders.']],
    dl: 'Download Glidekey', winP: 'Windows 10 en 11, 64-bit.', winSteps: ['Open het gedownloade bestand.', 'Zie je een blauwe waarschuwing? Kies <b>Meer informatie</b> en dan <b>Toch uitvoeren</b>.', 'Kies je aanbieder en plak je key.'], portable: 'Liever zonder installatie? Neem de draagbare versie.',
    macP: 'Voor Macs met een Apple-chip.', macSteps: ['Sleep Glidekey naar Apps en open hem.', 'Houdt macOS hem tegen? Kies in Systeeminstellingen > Privacy en beveiliging voor <b>Open toch</b>.', 'Geef toegang tot Toegankelijkheid en Schermopname.'], intel: 'Mac met Intel-chip? Neem deze versie.', macSoon: 'De Mac-versie is gebouwd, maar nog niet op een echte Mac getest. Ze komt hier zodra dat gelukt is.',
    foot: 'Glidekey is gratis en open source (MIT-licentie). Niet verbonden aan OpenAI, Anthropic, Google of andere aanbieders.', src: 'Broncode' },
  en: { file: 'en.html', other: ['/', 'Nederlands', 'nl'], title: 'Glidekey – control your computer with your voice', desc: 'Free app that operates your computer for you: say or type what needs doing. Works with your own API key from Claude, ChatGPT, Gemini and more.',
    nav: ['How it works', 'Safety', 'Questions', 'Download'], h1: 'Say what needs doing. Glidekey does it.',
    lead: 'A free app that clicks, types and scrolls in the programs you already use. Bring your own API key from Claude, ChatGPT, Gemini or another provider.',
    win: 'Download for Windows', mac: 'Download for Mac', soon: 'Mac: almost ready', free: 'Free and open source. You only pay your AI provider for what you use.',
    sheet: 'Revenue 2026', months: ['July', 'August', 'September', 'October', 'November'], fmt: n => n.toLocaleString('en-GB'), alt: 'Glidekey working in a sample spreadsheet',
    how: 'One bar, on top of everything you do', steps: [
      ['Talk or type', 'Press <kbd>Ctrl + Space</kbd> and say it the way you would to a colleague. By default, speech is turned into text on your own computer.', 'listen', 'The Glidekey bar is listening'],
      ['Watch and steer', 'You see every step. Say “no, the other one” along the way and it adapts. Click or type yourself and it waits.', 'busy', 'Glidekey shows what it is doing'],
      ['Done', 'You get a short answer. Rather learn it yourself? Ask how, and it draws arrows and circles on your screen.', 'done', 'Glidekey reports that the chart is ready']],
    safe: 'You have the last word', safeList: [['Asks first', 'It is told to get your permission before sending, deleting, paying or installing.'], ['Stops right away', 'Press Esc twice or hit the stop button, any time.'], ['Stays out of your passwords', 'Well-known password apps are on the blocked list by default. You can add more.'], ['Can make mistakes', 'The AI model judges what is risky and can be wrong. Keep watching.']], safeAlt: 'Glidekey asks permission to send an email',
    keys: 'Bring your own AI', keysP: 'Paste your key, test the connection and start. Your key is stored encrypted on your own computer and only goes to the provider you choose. Glidekey has no account, no server and no tracking.', more: 'and more', keysAlt: 'Glidekey settings showing the choice of provider',
    faq: 'Good to know', qs: [
      ['What does it cost?', 'The app is free. Your provider charges for usage, because every step sends a screenshot to the model. Set a spending limit with your provider. A subscription such as ChatGPT Plus or Claude Pro normally does not include API credit.'],
      ['What does the AI see of my screen?', 'Everything visible on the monitor Glidekey is working on goes to the provider you chose, so close windows with sensitive data. Glidekey itself does not keep screenshots.'],
      ['What does the microphone hear?', 'Only when you turn it on. By default the sound stays on your computer, but the text of what it hears goes to your AI provider, even if it was meant for someone else. Turn it off during private conversations.'],
      ['How fast is it?', 'Most of the waiting is for the AI model. You choose between Fastest, Smarter and Smartest. Speech usually turns into text within a second of your sentence.'],
      ['Why does my computer warn me when I open it?', 'The app is new and not yet signed with a paid certificate. The download section shows how to open it anyway. The source code is public.'],
      ['Is this made by OpenAI?', 'No. Glidekey is inspired by ChatGPT Skydive but is independent of OpenAI, Anthropic, Google and other providers.']],
    dl: 'Download Glidekey', winP: 'Windows 10 and 11, 64-bit.', winSteps: ['Open the downloaded file.', 'Blue warning? Choose <b>More info</b>, then <b>Run anyway</b>.', 'Pick your provider and paste your key.'], portable: 'Prefer not to install? Get the portable version.',
    macP: 'For Macs with an Apple chip.', macSteps: ['Drag Glidekey to Applications and open it.', 'Blocked by macOS? In System Settings > Privacy & Security, choose <b>Open Anyway</b>.', 'Allow Accessibility and Screen Recording.'], intel: 'Mac with an Intel chip? Get this version.', macSoon: 'The Mac version has been written but not yet tested on a real Mac. It will appear here once that works.',
    foot: 'Glidekey is free and open source (MIT licence). Not affiliated with OpenAI, Anthropic, Google or other providers.', src: 'Source code' },
};
L.nl.macSoon = 'De Mac-versie is geschreven, maar nog niet op een echte Mac getest. Ze komt hier zodra dat gelukt is.';
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const rev = [35400, 33900, 38700, 41200, 48616]; // sample figures: November is 18% above October
const size = n => { const [w, h] = { listen: [1312, 176], busy: [1312, 462], confirm: [1312, 666], done: [1312, 444], settings: [1878, 1040] }[n]; return `width="${w}" height="${h}"`; };
for (const [lang, t] of Object.entries(L)) {
  const img = (n, alt, x = '') => `<img src="/${n}-${lang}.webp" ${size(n)} alt="${alt}" ${x}>`;
  const macBtn = c => MAC ? `<a class="btn ${c}" data-os="mac" href="/download/mac">${icon(APPLE)}${t.mac}</a>` : `<span class="btn alt" data-os="mac" aria-disabled="true">${icon(APPLE)}${t.soon}</span>`;
  const buttons = `<div class="get" data-os-list><a class="btn" data-os="win" href="/download/windows">${icon(WIN)}${t.win}</a>${macBtn('')}</div>`;
  fs.writeFileSync(`public/${t.file}`, `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title><meta name="description" content="${t.desc}">
<meta property="og:title" content="${t.title}"><meta property="og:description" content="${t.desc}"><meta name="theme-color" content="#6cb4ff">
<link rel="icon" href="/favicon.png"><link rel="alternate" hreflang="${t.other[2]}" href="${t.other[0]}"><link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body>
<header><nav class="in"><a class="brand" href="#top"><img src="/logo.webp" width="36" height="36" alt="">Glidekey</a>${['how', 'safe', 'faq'].map((id, i) => `<a class="hide" href="#${id}">${t.nav[i]}</a>`).join('')}<a href="#download">${t.nav[3]}</a><a href="${t.other[0]}" lang="${t.other[2]}">${t.other[1]}</a></nav></header>
<main id="top">
<section class="band blue hero"><div class="in"><h1>${t.h1}</h1><p class="lead">${t.lead}</p>${buttons}<p class="small">${t.free}</p>
<div class="desk">${img('busy', t.alt, 'class="panel" fetchpriority="high"')}
<div class="win" aria-hidden="true"><div class="bar">${t.sheet}<i></i><i></i><i></i></div><div class="sheet"><table>${t.months.map((m, i) => `<tr><td>${m}</td><td>${t.fmt(rev[i])}</td></tr>`).join('')}</table><div class="chart">${rev.map(n => `<div style="height:${Math.round(n / 486.160)}%"></div>`).join('')}</div></div></div></div></div></section>
<section class="band" id="how"><div class="in"><h2>${t.how}</h2><div class="steps">${t.steps.map(([h, p, n, alt]) => `<div class="step"><div><h3>${h}</h3><p>${p}</p></div><div class="stage">${img(n, alt, 'loading="lazy"')}</div></div>`).join('')}</div></div></section>
<section class="band night" id="safe"><div class="in duo"><div><h2>${t.safe}</h2><ul>${t.safeList.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul></div>${img('confirm', t.safeAlt, 'loading="lazy"')}</div></section>
<section class="band"><div class="in duo wide">${img('settings', t.keysAlt, 'class="shot" loading="lazy"')}<div><h2>${t.keys}</h2><p style="margin-top:18px">${t.keysP}</p><ul class="names">${['Claude', 'ChatGPT', 'Gemini', 'OpenRouter', 'Grok', 'Mistral', 'Groq', 'DeepSeek', 'Qwen', 'Kimi', 'Ollama', 'LM Studio', t.more].map(n => `<li>${n}</li>`).join('')}</ul></div></div></section>
<section class="band" id="faq" style="padding-top:0"><div class="in ask"><h2>${t.faq}</h2><div>${t.qs.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></div></section>
<section class="band blue" id="download"><div class="in"><h2>${t.dl}</h2><div class="dl" data-os-list>
<div class="os" data-os="win"><h3>Windows</h3><p>${t.winP}</p><ol>${t.winSteps.map(s => `<li>${s}</li>`).join('')}</ol><a href="/download/windows-portable">${t.portable}</a><a class="btn" href="/download/windows">${icon(WIN)}${t.win}</a></div>
<div class="os" data-os="mac"><h3>Mac</h3>${MAC ? `<p>${t.macP}</p><ol>${t.macSteps.map(s => `<li>${s}</li>`).join('')}</ol><a href="/download/mac-intel">${t.intel}</a>${macBtn('')}` : `<p>${t.macSoon}</p>${macBtn('')}`}</div></div></div></section>
</main><footer><div class="in"><p>${t.foot}</p><a href="/source">${t.src}</a><a href="${t.other[0]}" lang="${t.other[2]}">${t.other[1]}</a></div></footer></body></html>`);
}
