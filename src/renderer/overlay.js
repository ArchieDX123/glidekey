const ink = document.getElementById('ink'), notes = document.getElementById('notes'), cursor = document.getElementById('cursor');
glide.on('busy', on => { document.body.classList.toggle('busy', on); if (!on) cursor.classList.remove('on'); });
glide.on('cursor', ({ x, y, ms }) => {
  cursor.style.transition = cursor.classList.contains('on') ? `transform ${ms}ms cubic-bezier(.2,.7,.3,1)` : 'none';
  cursor.classList.add('on');
  cursor.style.transform = `translate(${x * innerWidth}px, ${y * innerHeight}px)`;
});
glide.on('tap', () => { cursor.classList.remove('tap'); void cursor.offsetWidth; cursor.classList.add('tap'); });
/** White casing under the colour keeps lines readable on any background. */
function stroke(d, c) {
  for (const cls of ['halo', 'line']) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('pathLength', 1);
    if (cls === 'line') p.setAttribute('stroke', c);
    ink.append(p);
  }
}
function note(text, x, y) {
  const n = document.createElement('div');
  n.className = 'note'; n.textContent = text;
  notes.append(n);
  n.style.left = Math.max(6, Math.min(x, innerWidth - n.offsetWidth - 6)) + 'px';
  n.style.top = Math.max(6, Math.min(y, innerHeight - n.offsetHeight - 6)) + 'px';
}
glide.on('draw', ({ shapes, clear }) => {
  if (clear) { ink.replaceChildren(); notes.replaceChildren(); }
  for (const s of shapes) {
    const c = s.color || '#0a7cf0', [x, y] = [s.from[0] * innerWidth, s.from[1] * innerHeight];
    if (s.type === 'note') { note(s.text, x, y); continue; }
    const [u, v] = [s.to[0] * innerWidth, s.to[1] * innerHeight];
    if (s.type === 'circle') {
      const rx = Math.max(Math.abs(u - x) / 2, 8), ry = Math.max(Math.abs(v - y) / 2, 8), cx = (x + u) / 2, cy = (y + v) / 2;
      stroke(`M${cx - rx} ${cy}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0`, c);
    } else if (s.type === 'box') { const [l, r, t, b] = [Math.min(x, u), Math.max(x, u), Math.min(y, v), Math.max(y, v)], k = Math.min(10, (r - l) / 2, (b - t) / 2); stroke(`M${l + k} ${t}H${r - k}q${k} 0 ${k} ${k}V${b - k}q0 ${k} ${-k} ${k}H${l + k}q${-k} 0 ${-k} ${-k}V${t + k}q0 ${-k} ${k} ${-k}Z`, c); }
    else {
      stroke(`M${x} ${y}L${u} ${v}`, c);
      if (s.type === 'arrow') {
        const a = Math.atan2(v - y, u - x), p = k => `${u - 20 * Math.cos(a + k)} ${v - 20 * Math.sin(a + k)}`;
        stroke(`M${p(.5)}L${u} ${v}L${p(-.5)}`, c);
      }
    }
    if (s.text) note(s.text, s.type === 'arrow' || s.type === 'line' ? x : Math.min(x, u), (s.type === 'arrow' || s.type === 'line' ? y : Math.max(y, v)) + 14);
  }
});
