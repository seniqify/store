// Signing in with a PIN (supabase/pin-login-forward.sql).
//
// The PIN goes to store_login over HTTPS and nowhere else. The answer is a
// token that lasts some hours; every other call sends the token where it used
// to send the hash of the PIN (hashPin leaves a token as it is).
import { supabase } from '../lib/supabase';

const minutes = (s) => { const m = Math.max(1, Math.ceil(Number(s || 0) / 60)); return m === 1 ? '1 minute' : `${m} minutes`; };

/** What to tell the person. `wrong` is the page's own sentence for a wrong PIN. */
export function loginWords(r, wrong = 'That PIN did not match.') {
  if (r?.reason === 'locked') return `Too many wrong PINs. Please wait ${minutes(r.wait)}.`;
  if (r?.reason === 'wrong') return r.left <= 2 ? `${wrong} ${r.left === 1 ? '1 try' : `${r.left} tries`} left, then PIN entry pauses for 15 minutes.` : wrong;
  return 'Could not check the PIN. Check your internet and try again.';
}

/**
 * { ok: true, token, role, seconds } or { ok: false, reason: 'wrong' | 'locked' | 'offline' }.
 * staff: also waiters, the kitchen and the hotel team. Never throws.
 */
export async function storeLogin(slug, pin, staff = false) {
  try {
    const { data, error } = await supabase.rpc('store_login', { p_slug: slug, p_pin: String(pin), p_staff: staff });
    if (error) { console.error('store_login failed:', error.message); return { ok: false, reason: 'offline' }; }
    return data?.ok && data.token ? data : { ok: false, reason: 'wrong', left: 5, ...data };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

/** Ends the session on the server. A failure changes nothing here: it also ends by itself. */
export async function storeLogout(slug, token) {
  try { if (token) await supabase.rpc('store_logout', { p_slug: slug, p_token: token }); } catch { /* no internet */ }
}
