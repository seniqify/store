// Web Push, with nothing but WebCrypto (app install + order alerts, 20 December 2026).
//
// Used by supabase/functions/push-send (Deno) and by the tests (Node), so it
// imports nothing. Two standards:
//
//   VAPID (RFC 8292)       an ES256 JWT that says the push comes from PocketLink.
//                          The push service (Google's, Apple's, Mozilla's)
//                          checks it against the public key the browser
//                          subscribed with.
//   aes128gcm (RFC 8291)   the message is encrypted for that one browser with
//                          its own keys (p256dh, auth), so the push service
//                          carries it without being able to read it.
//
// sendPush() answers { ok, status, gone }: gone = the browser unsubscribed or
// the subscription expired (404 / 410), so the caller deletes it.

const enc = new TextEncoder();

export function b64urlToBytes(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64url(bytes) {
  let bin = '';
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts) {
  const n = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
  return new Uint8Array(bits);
}

/** The VAPID private key (32-byte d) and public key (65-byte point), as a signing key. */
async function vapidKey(publicKeyB64, privateKeyB64) {
  const pub = b64urlToBytes(publicKeyB64);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be an uncompressed P-256 point');
  const jwk = {
    kty: 'EC', crv: 'P-256', d: privateKeyB64,
    x: bytesToB64url(pub.slice(1, 33)), y: bytesToB64url(pub.slice(33, 65)), ext: true,
  };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** The Authorization header for one push service: vapid t=<JWT>, k=<public key>. */
export async function vapidHeader(endpoint, { publicKey, privateKey, subject }, nowSec = Math.floor(Date.now() / 1000)) {
  const aud = new URL(endpoint).origin;
  const header = bytesToB64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = bytesToB64url(enc.encode(JSON.stringify({ aud, exp: nowSec + 12 * 3600, sub: subject })));
  const signingInput = `${header}.${claims}`;
  const key = await vapidKey(publicKey, privateKey);
  // WebCrypto signs ECDSA as raw r||s (64 bytes): exactly what a JWS wants.
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signingInput)));
  return `vapid t=${signingInput}.${bytesToB64url(sig)}, k=${publicKey}`;
}

/**
 * Encrypt one message for one subscription (RFC 8291, one aes128gcm record).
 * `keys` = the subscription's { p256dh, auth }, base64url. Returns the request
 * body: salt(16) | record size(4) | key id length(1) | our public key(65) | ciphertext.
 * `fixed` (tests only) pins the salt and our key pair.
 */
export async function encryptPayload(keys, payload, fixed = {}) {
  const uaPublic = b64urlToBytes(keys.p256dh);
  const authSecret = b64urlToBytes(keys.auth);
  if (uaPublic.length !== 65) throw new Error('bad p256dh');
  if (authSecret.length < 16) throw new Error('bad auth');

  const asPair = fixed.keyPair || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asPair.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPair.privateKey, 256));

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const salt = fixed.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const body = typeof payload === 'string' ? enc.encode(payload) : payload;
  const plain = concat(body, new Uint8Array([2]));   // 0x02: the last (only) record, no padding
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));

  const rs = 4096;
  const header = concat(salt, new Uint8Array([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255, asPublic.length]), asPublic);
  return concat(header, cipher);
}

/**
 * Send one push. `sub` = { endpoint, p256dh, auth }; `message` = an object,
 * sent as JSON (public/sw.js reads it). urgency 'high' for orders.
 */
export async function sendPush(sub, message, vapid, { ttl = 86400, urgency = 'high', fetchImpl = fetch } = {}) {
  const endpoint = String(sub?.endpoint || '');
  if (!/^https:\/\//.test(endpoint)) return { ok: false, status: 0, gone: true, error: 'bad endpoint' };
  try {
    const body = await encryptPayload({ p256dh: sub.p256dh, auth: sub.auth }, JSON.stringify(message));
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: urgency,
      },
      body,
    });
    const gone = res.status === 404 || res.status === 410;
    let error = '';
    if (!res.ok) { try { error = (await res.text()).slice(0, 200); } catch { /* none */ } }
    return { ok: res.ok, status: res.status, gone, error };
  } catch (e) {
    return { ok: false, status: 0, gone: false, error: String(e?.message || e).slice(0, 200) };
  }
}
