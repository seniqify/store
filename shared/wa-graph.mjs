/**
 * shared/wa-graph.mjs - talking to Meta for a shop's own WhatsApp number.
 *
 *   sealToken / openToken   a shop's token is stored encrypted (AES-GCM; the key
 *                           is only in the server's secrets) and tied to the shop
 *   signedByMeta            is this webhook really from Meta?
 *   makeGraph               one place that calls graph.facebook.com
 *
 * No npm packages: Web Crypto and fetch only, so it runs in edge functions and
 * in the tests. Nothing here logs a token.
 */
export const GRAPH_VERSION = 'v27.0';
const enc = new TextEncoder();
const b64 = (bytes) => { let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function sealKey(secret) {
  if (String(secret || '').length < 32) throw new Error('WA_TOKEN_KEY is missing');
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function sealToken(token, secret, slug) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(slug) }, await sealKey(secret), enc.encode(token));
  return `v1.${b64(iv)}.${b64(ct)}`;
}
export async function openToken(sealed, secret, slug) {
  const [v, iv, ct] = String(sealed || '').split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('no token');
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(slug) }, await sealKey(secret), unb64(ct));
  return new TextDecoder().decode(raw);
}

/** X-Hub-Signature-256: sha256=<hmac of the body exactly as it came, with the app secret>. */
export async function signedByMeta(raw, header, appSecret) {
  const given = String(header || '').replace(/^sha256=/, '');
  if (!appSecret || !/^[0-9a-f]{64}$/i.test(given)) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const sig = Uint8Array.from(given.match(/../g), (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, sig, typeof raw === 'string' ? enc.encode(raw) : raw);
}

/** Meta's own error, with its number. */
export class GraphError extends Error {
  constructor(message, { code = 0, subcode = 0, status = 0, detail = '' } = {}) {
    super(message); this.name = 'GraphError'; this.code = code; this.subcode = subcode; this.status = status; this.detail = detail;
  }
}
/** Meta asks us to slow down: the same call may work in a minute. */
export const isSlowDown = (e) => [4, 80007, 130429, 131056].includes(Number(e?.code)) || Number(e?.status) === 429;
export const isTokenDead = (e) => Number(e?.code) === 190;

export function makeGraph({ fetch: f = fetch, version = GRAPH_VERSION, timeoutMs = 20000 } = {}) {
  const base = `https://graph.facebook.com/${version}`;
  async function call(method, path, { token, query, body, headers = {}, raw } = {}) {
    const url = new URL(path.startsWith('https://') ? path : `${base}/${path.replace(/^\//, '')}`);
    for (const [k, v] of Object.entries(query || {})) if (v != null) url.searchParams.set(k, String(v));
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let r; let text;
    try {
      r = await f(url.toString(), {
        method, signal: ctl.signal,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(raw !== undefined ? { body: raw } : body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      text = await r.text();
    } catch (e) {
      throw new GraphError(e?.name === 'AbortError' ? 'Meta did not answer' : 'Meta could not be reached', { status: 0 });
    } finally { clearTimeout(t); }
    let j = null;
    try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok || j?.error) {
      const e = j?.error || {};
      throw new GraphError(e.error_user_msg || e.message || `Meta answered ${r.status}`, { code: e.code, subcode: e.error_subcode, status: r.status, detail: e.error_data?.details || e.error_user_title || '' });
    }
    return j;
  }
  /** A photo a customer sent: its bytes. */
  async function media(id, token) {
    const m = await call('GET', id, { token });
    // Only Meta's own servers are ever given the shop's token.
    if (!/^https:\/\/([a-z0-9-]+\.)*(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net)\//i.test(String(m?.url))) throw new GraphError('No photo');
    const r = await f(m.url, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new GraphError(`Photo answered ${r.status}`, { status: r.status });
    return { bytes: new Uint8Array(await r.arrayBuffer()), mime: String(m.mime_type || r.headers.get('content-type') || 'application/octet-stream').split(';')[0] };
  }
  /** A sample photo for a template: Meta gives back a handle. */
  async function sampleHandle(imageUrl, { appId, token }) {
    const r = await f(imageUrl);
    if (!r.ok) throw new GraphError('The photo could not be opened');
    const mime = String(r.headers.get('content-type') || '').split(';')[0];
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!['image/jpeg', 'image/png'].includes(mime)) throw new GraphError('Meta takes only JPG and PNG photos. Choose another photo.');
    if (bytes.length > 5 * 1024 * 1024) throw new GraphError('This photo is larger than 5 MB. Choose another photo.');
    const s = await call('POST', `${appId}/uploads`, { token, query: { file_name: mime === 'image/png' ? 'photo.png' : 'photo.jpg', file_length: bytes.length, file_type: mime } });
    const h = await call('POST', s.id, { headers: { Authorization: `OAuth ${token}`, file_offset: '0' }, raw: bytes });
    if (!h?.h) throw new GraphError('Meta did not take the photo');
    return h.h;
  }
  return { get: (p, o) => call('GET', p, o), post: (p, o) => call('POST', p, o), del: (p, o) => call('DELETE', p, o), media, sampleHandle };
}

/** Meta's daily limit words -> a number. */
export function tierLimit(tier) {
  const t = String(tier ?? '').toUpperCase().replace(/^TIER_/, '');
  if (!t || t === 'NOT_SET') return null;
  if (t.includes('UNLIMITED')) return 1000000;
  const m = t.match(/^(\d+)(K)?$/);
  return m ? Number(m[1]) * (m[2] ? 1000 : 1) : null;
}
