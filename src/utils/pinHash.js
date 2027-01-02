/**
 * What a shop call sends as p_hashed_pin: the session token from storeLogin,
 * as it is. A PIN is only hashed when it is a NEW one (sign-up, reset, a
 * waiter's PIN); the database turns a shop's PIN into bcrypt with its own salt.
 * The hash opens nothing (supabase/pin-login-forward.sql).
 */
const SALT = 'snq1_';
const TOKEN = /^5e5510[0-9a-f]{58}$/;

export async function hashPin(pin) {
  if (TOKEN.test(pin)) return pin;
  const encoder    = new TextEncoder();
  const data       = encoder.encode(SALT + String(pin));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
