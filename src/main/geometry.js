// Pure helpers: image sizing and coordinate mapping.

/** Largest size (same aspect) that every supported vision model accepts without resizing it itself. */
export function fitImage(width, height, maxEdge = 1568, maxTokens = 1568) {
  const fits = (w, h) =>
    Math.ceil(w / 28) * 28 <= maxEdge && Math.ceil(h / 28) * 28 <= maxEdge &&
    Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens;
  if (fits(width, height)) return { width, height };
  if (height > width) {
    const r = fitImage(height, width, maxEdge, maxTokens);
    return { width: r.height, height: r.width };
  }
  const aspect = width / height;
  let lo = 1, hi = width;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (fits(mid, Math.max(Math.round(mid / aspect), 1))) lo = mid; else hi = mid;
  }
  return { width: lo, height: Math.max(Math.round(lo / aspect), 1) };
}

/** Model point -> pixel in the screenshot. `normalized` models answer on a 0-1000 grid. */
export function toImagePoint(point, frame, normalized) {
  if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))
    throw new Error('coordinate must be [x, y] with two numbers');
  const [x, y] = normalized ? [point[0] / 1000 * frame.width, point[1] / 1000 * frame.height] : point;
  if (x < 0 || y < 0 || x > frame.width || y > frame.height)
    throw new Error(`coordinate [${point}] is outside the screenshot`);
  return [Math.min(x, frame.width - 1), Math.min(y, frame.height - 1)];
}

/** Screenshot pixel -> physical pixel on the virtual desktop. */
export function toScreenPoint([x, y], frame) {
  return [
    Math.round(frame.rect.x + x / frame.width * frame.rect.width),
    Math.round(frame.rect.y + y / frame.height * frame.rect.height),
  ];
}

/** Best match for a spoken or typed app name: exact, then start of the name, then a whole word. Unclear = none. */
export function findApp(apps, name) {
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
  const q = norm(name);
  if (!q) return null;
  const usable = apps.map(a => ({ a, n: norm(a.name) })).filter(x => !/\b(uninstall|verwijderen|deinstalleren)\b/.test(x.n));
  const distance = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; } return p.at(-1); };
  const shortest = l => l.sort((x, y) => x.n.length - y.n.length)[0]?.a;
  // Misheard names ("spottifi"): only when one app is clearly the closest.
  const misheard = () => {
    const near = usable.map(x => ({ a: x.a, n: x.n, d: distance(q.replaceAll(' ', ''), x.n.replaceAll(' ', '')) })).filter(x => x.d <= Math.floor(q.length / 4)).sort((x, y) => x.d - y.d);
    return near.length && (!near[1] || near[1].d > near[0].d || near[1].n === near[0].n) ? near[0].a : null;
  };
  return shortest(usable.filter(x => x.n === q)) ?? shortest(usable.filter(x => x.n.startsWith(q + ' '))) ?? shortest(usable.filter(x => ` ${x.n} `.includes(` ${q} `))) ?? misheard();
}
