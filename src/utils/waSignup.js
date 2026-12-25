/**
 * Meta's own window where a shop signs in and picks its WhatsApp number
 * (Embedded Signup, "coexistence": the number stays on the phone). PocketLink
 * never sees the password. The window answers twice: Facebook's callback gives a
 * code that works for 5 minutes, and a message from the window says which number
 * was chosen. The server checks both with Meta (shared/wa-shop.mjs, connect).
 */
const VERSION = 'v27.0';
let loading = null;

/** Load Meta's script. Call it before the tap that opens the window, or the browser blocks the window. */
export function loadMeta(appId, w = window) {
  if (w.FB && w.__waApp === appId) return Promise.resolve(w.FB);
  loading ||= new Promise((resolve, reject) => {
    const fail = () => { loading = null; reject(new Error('Meta’s window could not be loaded. Turn off your ad blocker for this page and try again.')); };
    const timer = setTimeout(fail, 15000);
    w.fbAsyncInit = () => {
      clearTimeout(timer);
      w.FB.init({ appId, autoLogAppEvents: true, xfbml: true, version: VERSION });
      w.__waApp = appId;
      resolve(w.FB);
    };
    const s = w.document.createElement('script');
    s.src = 'https://connect.facebook.net/en_US/sdk.js'; s.async = true; s.crossOrigin = 'anonymous'; s.onerror = () => { clearTimeout(timer); fail(); };
    w.document.head.appendChild(s);
  });
  return loading;
}

/** Only messages that really come from Facebook. */
export function fromMeta(origin) {
  try { const u = new URL(origin); return u.protocol === 'https:' && (u.hostname === 'facebook.com' || u.hostname.endsWith('.facebook.com')); } catch { return false; }
}

// Meta's numbers for the reasons a shop can do something about, in plain words.
// https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/errors
const WHY = [
  [[3441045, 3441077], 'Meta says this number is not ready yet. Keep using it normally in WhatsApp Business and try again later.'],
  [[4563015], 'Update WhatsApp Business on your phone, then start again.'],
  [[2655095, 2655048, 3441130, 3441069], 'This number is not on the WhatsApp Business app. Move it from WhatsApp to WhatsApp Business on your phone first, then start again.'],
  [[3441049, 2655094, 3441079, 3441095], 'This number is connected to another service. In WhatsApp Business open Settings, Account, Business Platform and disconnect it. Wait 15 minutes, then start again.'],
  [[3441093, 3441145, 3441055], 'This number is still being disconnected from another service. That can take a day. Please try again later.'],
  [[3441107, 3441126, 2655111], 'Meta has not opened this for PocketLink yet. Nothing changed on your number. Please try again later.'],
  [[3441033, 3441046, 3441151], 'Too many tries. Wait a while, then start again.'],
];
export const whyNot = (code) => WHY.find(([codes]) => codes.includes(Number(code)))?.[1] || '';

/** What the window said: { done, waba_ids, phone_number_id, business_id } | { cancelled } | { error } | null. */
export function readSignup(raw) {
  let m;
  try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  if (m?.type !== 'WA_EMBEDDED_SIGNUP') return null;
  const d = m.data || {};
  const event = String(m.event || '');
  if (event.startsWith('FINISH')) {
    const ids = [...(Array.isArray(d.messaging_account_ids) ? d.messaging_account_ids : []), ...(Array.isArray(d.waba_ids) ? d.waba_ids : []), d.waba_id].filter(Boolean).map(String);
    return { done: true, waba_ids: [...new Set(ids)], phone_number_id: d.phone_number_id ? String(d.phone_number_id) : '', business_id: d.business_id ? String(d.business_id) : '' };
  }
  if (event === 'ERROR' || d.error_message) return { error: whyNot(d.error_code) || `Meta said: ${d.error_message || 'something went wrong in its window.'}`, id: d.session_id || null };
  if (event === 'CANCEL') return { cancelled: true, step: d.current_step || null };
  return null;
}

/** Open the window. Must run inside the tap. Resolves { code, waba_ids, phone_number_id, business_id }. */
export function openSignup({ configId }, w = window) {
  return new Promise((resolve, reject) => {
    let said = null; let code = ''; let timer = null;
    const end = (f, v) => { clearTimeout(timer); w.removeEventListener('message', hear); f(v); };
    const finish = () => end(resolve, { code, waba_ids: said?.waba_ids || [], phone_number_id: said?.phone_number_id || '', business_id: said?.business_id || '' });
    function hear(e) {
      if (!fromMeta(e.origin)) return;
      const r = readSignup(e.data);
      if (!r || (r.cancelled && said?.error)) return;   // closing the window after an error: the error is the reason
      said = r;
      if (r.done && code) finish();
    }
    w.addEventListener('message', hear);
    w.FB.login((response) => {
      code = response?.authResponse?.code || '';
      if (code) { if (said?.done) finish(); else timer = setTimeout(finish, 4000); return; }   // the server finds the number itself
      end(reject, new Error(said?.error || 'Meta’s window was closed before the end. You can start again any time. If Meta said your number is not ready, keep using it in WhatsApp Business for a while first.'));
    }, { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { version: 'v5' } });
  });
}
