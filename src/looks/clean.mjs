/**
 * The small checks every value of a Studio design goes through (design.mjs,
 * blocks.mjs): a word from a list, a number in its range, a colour, a photo, a day.
 * Pure: no React, no network.
 */
export const list = (...a) => Object.freeze(a);
export const HEX = /^#[0-9a-f]{6}$/i;
export const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
export const arr = (v) => (Array.isArray(v) ? v : []);
export const pick = (v, all, other = all[0]) => (all.includes(v) ? v : other);
export const num = (v, least, most, other) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(most, Math.max(least, n)) : other; };
export const whole = (v, least, most) => { const n = num(v, least, most); return n === undefined ? undefined : Math.round(n); };
export const words = (v, n) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
/** More than one line is allowed here. */
export const lines = (v, n) => (typeof v === 'string' ? v.replace(/[<>\r]/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
/** Writes a setting only when it says something. 0 is a setting too. */
export const put = (o, k, v) => { if (v !== '' && v !== undefined && v !== null && v !== false) o[k] = v; };
/** 'cover', 'p1' to 'p12' (the shop's own photos), 'c1' to 'c6' (its categories), or 'f:' and the name of a file of the team. */
export const isPhoto = (v) => typeof v === 'string' && /^(cover|p([1-9]|1[0-2])|c[1-6]|f:[a-z0-9-]{5,60}\.(jpg|png|webp))$/.test(v);
export const photo = (v) => (isPhoto(v) ? v : '');
/** A photo of an owner: a link to it, on our own storage or on this site. */
export const photoUrl = (v) => (typeof v === 'string' && v.length < 600 && (/^https:\/\/[^\s"'<>]+$/.test(v) || /^\/[^\s"'<>/][^\s"'<>]*$/.test(v)) ? v : '');
export const video = (v) => typeof v === 'string' && /^[\w-]{11}$/.test(v);

/* ── days ───────────────────────────────────────────────────────────────── */
/** '2027-11-01', and there is such a day. */
export const isDay = (v) => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const day = (v) => (isDay(v) ? v : '');
/** The end of that day in India. */
export const dayEnd = (v) => new Date(`${v}T23:59:59+05:30`);
/** { from, to, yr }: from and until which day something shows; `yr`: again every year. Empty when it always shows. */
export function cleanDays(given) {
  const o = obj(given); const out = {}; const from = day(o.from), to = day(o.to);
  put(out, 'from', from); put(out, 'to', to && (!from || to >= from) ? to : '');
  if (o.yr === true && out.from && out.to) out.yr = true;
  return out;
}
/** Does it show on this day ('2027-11-01')? The last day counts. */
export function dayOn(o, today) {
  if (!o?.from && !o?.to) return true;
  if (o.yr && o.from && o.to) { const a = o.from.slice(5), b = o.to.slice(5), t = today.slice(5); if (o.to.slice(0, 4) - o.from.slice(0, 4) > 1) return true; return a <= b && o.from.slice(0, 4) === o.to.slice(0, 4) ? t >= a && t <= b : t >= a || t <= b; }
  return (!o.from || today >= o.from) && (!o.to || today <= o.to);
}
