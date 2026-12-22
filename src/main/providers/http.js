/** The app swaps in Chromium's network stack: it keeps connections open between rounds. */
export const net = { fetch: (...a) => fetch(...a) };
export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(signal.reason); }, { once: true });
});

export async function api(url, { key, body, signal, form, retries = 2 } = {}) {
  const headers = {};
  if (key) headers.authorization = `Bearer ${key}`;
  if (body) headers['content-type'] = 'application/json';
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      const timeout = AbortSignal.timeout(180000);
      res = await net.fetch(url, {
        method: body || form ? 'POST' : 'GET', headers, body: form ?? (body && JSON.stringify(body)),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (e) {
      if (signal?.aborted) throw e;
      if (e.name === 'TimeoutError' || attempt >= retries) throw new ApiError(0, `${new URL(url).host}: ${e.cause?.code ?? e.message}`);
      await sleep(500 * 2 ** attempt, signal);
      continue;
    }
    if (res.ok) return res.json();
    const text = await res.text();
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const after = Number(res.headers.get('retry-after'));
      await sleep(Math.min((after || 2 ** attempt) * 1000, 20000), signal);
      continue;
    }
    let msg = text;
    try { const j = JSON.parse(text); const x = Array.isArray(j) ? j[0] : j; msg = x.error?.message ?? x.message ?? x.error ?? text; } catch { /* plain text */ }
    if (typeof msg !== 'string') msg = JSON.stringify(msg);
    throw new ApiError(res.status, msg.slice(0, 600));
  }
}
