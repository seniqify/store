// The automatic WhatsApp messages of bookings, kept apart so they can be tested
// (supabase/functions/booking-messages, src/components/manage/booking).

export const BOOKING_EVENTS = ['confirmed', 'going', 'extra', 'bill', 'price', 'due'];
export const BOOKING_LANGS = ['en', 'hi', 'mr'];

/** The name of the secret that holds a template's link. */
export const templateSecret = (event, lang) => `SENIQIFY_BOOKING_${event.toUpperCase()}${lang === 'en' ? '' : `_${lang.toUpperCase()}`}_TEMPLATE_URL`;

/**
 * The templates there are: { urls: {confirmed: {en: 'https…'}}, have: {confirmed: ['en']} }.
 * @param {(name: string) => (string | undefined)} env
 */
export function readTemplates(env) {
  const urls = {}; const have = {};
  for (const event of BOOKING_EVENTS) {
    for (const lang of BOOKING_LANGS) {
      const url = String(env(templateSecret(event, lang)) || '').trim();
      if (!/^https:\/\//.test(url)) continue;
      (urls[event] ||= {})[lang] = url;
      (have[event] ||= []).push(lang);
    }
  }
  return { urls, have };
}

/** Compare two secrets without leaking how much of them matched. */
export function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
