/**
 * Small words and numbers for the WhatsApp page (pure; tested). Times are the
 * shop's, in India, whatever clock the computer has.
 */
const TZ = 'Asia/Kolkata';
const f = (o) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, ...o });
const clock = f({ hour: 'numeric', minute: '2-digit', hour12: true });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY = 86400000;

export const clockOf = (at) => clock.format(new Date(at)).toLowerCase();
/** 2026-12-25, the day in India. */
export const dayOf = (at = Date.now()) => dayKey.format(new Date(at));
export function dayWord(at, now = Date.now()) {
  const d = dayOf(at);
  if (d === dayOf(now)) return 'Today';
  if (d === dayOf(now - DAY)) return 'Yesterday';
  if (d === dayOf(now + DAY)) return 'Tomorrow';
  const t = new Date(at);
  return Math.abs(now - t) < 6 * DAY && t < now ? f({ weekday: 'long' }).format(t) : f({ day: 'numeric', month: 'short', ...(d.slice(0, 4) === dayOf(now).slice(0, 4) ? {} : { year: 'numeric' }) }).format(t);
}
/** Beside a chat: the time today, else the day. */
export const listTime = (at, now = Date.now()) => (!at ? '' : dayOf(at) === dayOf(now) ? clockOf(at) : dayWord(at, now));
export const fullTime = (at, now = Date.now()) => `${dayWord(at, now)}, ${clockOf(at)}`;
export const monthWord = (now = Date.now()) => f({ month: 'long' }).format(new Date(now));
export const longDay = (now = Date.now()) => f({ weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(now));
export const hourNow = (now = Date.now()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(now)));
/** A day and a time the shop typed, as a moment. */
export const momentOf = (date, time) => new Date(`${date}T${time}:00+05:30`);

/** How long the shop can still write freely: "for 23 hours", or '' when it is over. */
export function leftText(until, now = Date.now()) {
  const ms = new Date(until || 0) - now;
  if (!(ms > 0)) return '';
  const min = Math.ceil(ms / 60000);
  if (min >= 90) { const h = Math.round(min / 60); return `for ${h} hours`; }
  return min >= 60 ? 'for 1 hour' : `for ${min} minute${min === 1 ? '' : 's'}`;
}

/** +91 98000 00021. Other countries: +digits. */
export function phoneText(p) {
  const d = String(p ?? '').replace(/\D/g, '');
  const ten = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 10 ? d : '';
  return ten ? `+91 ${ten.slice(0, 5)} ${ten.slice(5)}` : d ? `+${d}` : '';
}
export const chatName = (c) => c?.name || phoneText(c?.phone) || 'Customer';

/** A group of customers in words. `cats` = the shop's own categories. */
export function groupWords(key, cats = []) {
  const WORDS = {
    all: ['All customers', 'Everyone who ordered from you'], repeat: ['Bought 2 or more times', 'Your regular buyers'],
    quiet: ['Not seen for 30 days', 'Bring them back'], big: ['Big spenders', 'Spent more than ₹3,000'], cart: ['Left a cart this week', 'Added items but did not order'],
  };
  if (WORDS[key]) return { name: WORDS[key][0], sub: WORDS[key][1] };
  const id = String(key).replace(/^cat:/, '');
  const c = (cats || []).find((x) => String(x.id) === id);
  return { name: `Bought from ${c?.label || id}`, sub: 'Good for matching items' };
}
export const canGet = (g) => Math.max(0, (Number(g?.total) || 0) - (Number(g?.no) || 0) - (Number(g?.stop) || 0) - (Number(g?.off) || 0));

/** Send now: how many go out today, how many after that. */
export function splitDays(n, room, limit) {
  const today = Math.min(n, Math.max(0, room));
  const later = n - today;
  return { today, later, days: later > 0 && limit > 0 ? Math.ceil(later / limit) : 0 };
}
export const QUALITY = { GREEN: 'High', YELLOW: 'Medium', RED: 'Low' };
/** *bold* and ~struck~ as WhatsApp shows them: [{ t, b?, s? }]. */
export function waParts(text) {
  return String(text ?? '').split(/(\*[^*\n]+\*|~[^~\n]+~)/).filter((p) => p !== '').map((p) => (p.length > 2 && p[0] === '*' ? { t: p.slice(1, -1), b: true } : p.length > 2 && p[0] === '~' ? { t: p.slice(1, -1), s: true } : { t: p }));
}
