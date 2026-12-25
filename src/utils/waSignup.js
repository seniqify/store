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
  if (event === 'ERROR' || d.error_message) return { error: String(d.error_message || 'Something went wrong in Meta’s window.'), id: d.session_id || null };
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
      if (!r) return;
      said = r;
      if (r.done && code) finish();
    }
    w.addEventListener('message', hear);
    w.FB.login((response) => {
      code = response?.authResponse?.code || '';
      if (code) { if (said?.done) finish(); else timer = setTimeout(finish, 4000); return; }   // the server finds the number itself
      end(reject, new Error(said?.error ? `Meta said: ${said.error}` : 'Meta’s window was closed before the end. You can start again any time.'));
    }, { config_id: configId, response_type: 'code', override_default_response_type: true, extras: { version: 'v5' } });
  });
}
