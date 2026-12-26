// The rules of paying a booking online, kept apart so they can be tested
// (supabase/functions/booking-pay). A booking is a job of a service shop (svc_*)
// or a stay in a hotel (stay: true, stay_*).

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const RZ = (p) => new RegExp(`^${p}_[A-Za-z0-9]{6,40}$`);

/** Rupees to whole paise. */
export const toPaise = (rupees) => Math.round(Number(rupees) * 100);

/** What the browser asked for, or null when it is not usable. */
export function readRequest(body) {
  const { action, token } = body || {};
  if (!['start', 'verify', 'check'].includes(action) || typeof token !== 'string' || !TOKEN.test(token)) return null;
  const stay = body.stay === true;
  if (action !== 'verify') return { action, token, stay };
  const orderId = String(body.razorpay_order_id || ''); const paymentId = String(body.razorpay_payment_id || ''); const signature = String(body.razorpay_signature || '');
  if (!RZ('order').test(orderId) || !RZ('pay').test(paymentId) || !/^[0-9a-f]{64}$/i.test(signature)) return null;
  return { action, token, stay, orderId, paymentId, signature };
}

/** Is this Razorpay order one we opened for this booking? Then what it pays. */
export function paymentOf(rzOrder, info, stay = false) {
  const of = stay ? 'stay' : 'booking';
  const kind = { [`${of}_advance`]: 'advance', [`${of}_bill`]: 'bill' }[rzOrder?.notes?.purpose];
  const paise = Number(rzOrder?.amount);
  if (!kind || !info?.id || String(rzOrder.notes.booking_id) !== String(info.id) || !(paise >= 100)) return null;
  return { kind, rupees: paise / 100 };
}

export async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)))).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compare without stopping at the first difference. */
export function sameText(a, b) {
  const x = String(a); const y = String(b).toLowerCase();
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i += 1) diff |= x.charCodeAt(i) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}
