// Puts the visitor's own system first. Everything works without this script.
if (/Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2) for (const g of document.querySelectorAll('[data-os-list]')) g.append(g.querySelector('[data-os=win]'));
