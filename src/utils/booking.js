// Bookings for service businesses (supabase/service-bookings-forward.sql and
// service-quotes-forward.sql): the rules, words and sums every screen shares --
// the shop's page, the customer's booking and price pages, the worker's phone
// and the dashboard. PURE: no React, no
// network. Every day and time is the shop's own (India).
import { formatINR } from './currency.js';
import { contrast } from './dashboardShell.js';
import { isValidUpiVpa } from './upiLink.js';

const TZ = 'Asia/Kolkata';
const IST = 330 * 60000;
const int = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);

// ── The shop's choice ────────────────────────────────────────────────────────
/** 'visit' (we go to them), 'shop' (they come to us), 'quote' (they ask for a price, by date) or '' (no bookings). */
export function bookingMode(config) {
  const m = config?.booking?.mode;
  return config?.businessType === 'service' && ['visit', 'shop', 'quote'].includes(m) ? m : '';
}
/** The parts of the dashboard a shop uses: all of them until it turns one off. */
export function bookingParts(config) {
  const p = config?.booking?.parts || {}; const mode = bookingMode(config);
  return { calendar: p.calendar !== false, team: p.team !== false, quotes: mode === 'quote' || p.quotes !== false, back: p.back !== false };
}

/** Every rule filled in: the same limits and defaults as svc_rules. */
export function bookingRules(config) {
  const b = config?.booking || {};
  const mode = bookingMode(config);
  let open = int(b.open, 0, 1410, 600); let close = int(b.close, 30, 1440, 1200);
  if (close <= open) { open = 600; close = 1200; }
  return {
    mode, open, close,
    off: [...new Set((Array.isArray(b.off) ? b.off : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    gap: mode === 'quote' ? 0 : int(b.gap, 0, 120, mode === 'visit' ? 30 : 0),
    adv: int(b.adv, 0, 5000, 0),
    auto: b.auto === true,
    change: int(b.change, 0, 72, 3),
    ahead: mode === 'quote' ? int(b.ahead, 30, 365, 180) : int(b.ahead, 1, 60, 30),
    valid: int(b.valid, 1, 60, 7),
    event: mode === 'quote' && b.kind !== 'work',
    faq: (Array.isArray(b.faq) ? b.faq : []).filter((x) => String(x?.q || '').trim() && String(x?.a || '').trim()).slice(0, 12),
    areas: (Array.isArray(b.areas) ? b.areas : []).map((a) => String(a).trim()).filter(Boolean).slice(0, 40),
  };
}

// ── Services and prices ──────────────────────────────────────────────────────
/** f fixed, s starts at, v visit charge, q ask first. The same rule as svc_pk. */
export function priceKind(s) {
  if (['f', 's', 'v', 'q'].includes(s?.pk)) return s.pk;
  if (typeof s?.price !== 'number' || s.price <= 0) return 'q';
  return ['', 'perpiece'].includes(String(s.unit || '').replace(/\s+/g, '').toLowerCase()) ? 's' : 'q';
}
export const serviceMins = (s) => int(s?.mins, 15, 600, 60);
export const isShown = (s) => s?.inStock !== false;
/** Does the customer ask for a price here, instead of choosing a time? */
export const asksPrice = (s, mode) => mode === 'quote' || priceKind(s) === 'q';
export function priceText(s) {
  const k = priceKind(s); const p = Number(s?.price) || 0;
  if (k === 'q') return p > 0 ? `From ${formatINR(p)}` : 'Ask for a price';
  if (p <= 0) return 'Free';
  return k === 's' ? `From ${formatINR(p)}` : k === 'v' ? `${formatINR(p)} visit` : formatINR(p);
}
export const PRICE_KINDS = Object.freeze([['f', 'Fixed price'], ['s', 'Starts at'], ['v', 'Visit charge, then price'], ['q', 'Customer asks']]);

/** 90 -> "1 hr 30 min" */
export function durText(mins) {
  const h = Math.floor(mins / 60); const m = mins % 60;
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

// ── Days and times in India ──────────────────────────────────────────────────
/** An instant as the shop's day and minute: { d: '2026-12-27', m: 600 } */
export function atIndia(iso) {
  const t = new Date(new Date(iso).getTime() + IST);
  return { d: t.toISOString().slice(0, 10), m: t.getUTCHours() * 60 + t.getUTCMinutes() };
}
export const todayIndia = (now = Date.now()) => atIndia(now).d;
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
export const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const part = (d, opts) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', ...opts });
export const dayShort = (d) => part(d, { weekday: 'short' });
export const dayNum = (d) => Number(d.slice(8));
export const monthShort = (d) => part(d, { month: 'short' });
export const DAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

/** 600 -> "10:00 am" */
export function timeText(m) {
  const h = Math.floor(m / 60) % 24;
  return `${(h + 11) % 12 + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
/** "Today", "Tomorrow", "Sat 2 Jan" */
export function dayName(d, today = todayIndia()) {
  const n = daysBetween(today, d);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : `${dayShort(d)} ${dayNum(d)} ${monthShort(d)}`;
}
/** "Saturday, 2 January" */
export const dayLong = (d) => `${DAYS[weekday(d)]}, ${dayNum(d)} ${part(d, { month: 'long' })}`;
/** "Today, 10:00 am" */
export function whenText(iso, today) { const { d, m } = atIndia(iso); return `${dayName(d, today)}, ${timeText(m)}`; }
/** A job of a shop that quotes takes the whole day: its time is never shown. */
export const allDay = (b) => b?.mode === 'quote';
/** "Today, 10:00 am", or only the day for a whole-day job. */
export const bookWhen = (b, today) => (allDay(b) ? dayName(atIndia(b.start).d, today) : whenText(b.start, today));
export function untilText(iso, mins) { return timeText((atIndia(iso).m + mins) % 1440); }
export const clockText = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: TZ });

/** "9:00 am to 7:00 pm. Closed on Sunday." */
export function hoursText(r) {
  return `${timeText(r.open)} to ${timeText(r.close)}. ${r.off.length ? `Closed on ${r.off.map((d) => DAYS[d]).join(' and ')}.` : 'All days.'}`;
}
/** Free times grouped for the page: [['Morning', [...]], ...] */
export function dayParts(t) {
  return [['Morning', (m) => m < 720], ['Afternoon', (m) => m >= 720 && m < 1020], ['Evening', (m) => m >= 1020]]
    .map(([name, f]) => [name, t.filter(f)]).filter(([, l]) => l.length);
}

// ── Free dates (svc_days: { from, left: [teams free, day by day] }) ──────────
/** Teams free on this day; null when we were not told. */
export function leftOn(days, d) {
  const i = days?.from ? daysBetween(days.from, d) : -1;
  return i >= 0 && i < (days.left || []).length ? days.left[i] : null;
}
/** The next `n` Saturdays and Sundays that are open for booking. */
export function weekendDays(days, today, n = 6) {
  return (days?.left || []).map((_, i) => addDays(days.from, i)).filter((d) => d > today && [0, 6].includes(weekday(d))).slice(0, n);
}
/** Five weeks from the week of today; page 1 is the five after that. */
export function fiveWeeks(today, page = 0) {
  const first = addDays(today, page * 35 - weekday(today));
  const days = Array.from({ length: 35 }, (_, i) => addDays(first, i)); const last = days[34];
  const m = (d) => part(d, { month: 'long' });
  return { days, title: m(first) === m(last) ? `${m(first)} ${last.slice(0, 4)}` : `${m(first)} and ${m(last)} ${last.slice(0, 4)}` };
}
/** How a day looks in the customer's calendar: free, one team left, booked or closed. */
export const customerDay = (days, rules, today) => (d) => {
  const off = { off: true, cls: 'text-gray-500' };
  if (d <= today || daysBetween(today, d) > rules.ahead) return off;
  if (rules.off.includes(weekday(d))) return { ...off, t: 'Closed' };
  const n = leftOn(days, d);
  if (n === null) return off;
  if (n === 0) return { ...off, t: 'Booked' };
  return n === 1 ? { t: '1 left', cls: 'bg-amber-50 text-amber-900 hover:bg-amber-100' } : { t: 'Free', cls: 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100' };
};
export const weeksPage = (today, d) => (d ? Math.max(0, Math.floor((daysBetween(today, d) + weekday(today)) / 35)) : 0);

// ── A booking ────────────────────────────────────────────────────────────────
// A team keeps its whole name: "Ganesh's team", not "Ganesh's" (svc_first).
export const firstName = (n) => { const s = String(n || '').trim(); return /\bteam$/i.test(s) ? s : s.split(/\s+/)[0] || ''; };
/** The shop's address, with the city once. */
export const shopPlace = (address, city) => [address, city && !String(address || '').toLowerCase().includes(String(city).toLowerCase()) ? city : ''].filter(Boolean).join(', ');
/** The work in a few words: a job made from a price is named after what was asked for. */
export const workText = (b) => b?.title || (b?.lines || []).map((l) => l.name).join(' + ');
/** The words for a status, for the shop and the customer. */
export const STATUS = Object.freeze({
  unpaid:    { label: 'Paying now', tone: 'amber' },
  expired:   { label: 'Not paid', tone: 'gray' },
  new:       { label: 'New', tone: 'amber' },
  confirmed: { label: 'Confirmed', tone: 'teal' },
  going:     { label: 'On the way', tone: 'blue' },
  working:   { label: 'Working', tone: 'blue' },
  done:      { label: 'Done', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
});
/** A decorator sets up, everybody else works. */
export const stepLabel = (st, event = false) => (event && st === 'working' ? 'Setting up' : STATUS[st]?.label || st);
export const stepsOf = (mode) => (mode === 'visit' ? ['confirmed', 'going', 'working', 'done'] : ['confirmed', 'working', 'done']);
export const isLive = (b) => ['new', 'confirmed', 'going', 'working'].includes(b.st);
export const owes = (b) => b.st === 'done' && b.toPay > 0;
export const extraWaiting = (b) => (b.extras || []).find((x) => x.ok === null) || null;
export const HOW = Object.freeze({ cash: 'cash', upi: 'UPI', card: 'card', online: 'online' });

/** The next thing to press on a booking, for the shop or the person doing it. */
export function nextStep(b, event = false) {
  if (b.st === 'new') return { action: 'confirm', label: 'Confirm' };
  if (b.st === 'confirmed' && b.mode === 'visit') return { action: 'going', label: 'On the way' };
  if (b.st === 'confirmed' || b.st === 'going') return { action: 'start', label: event ? 'Start setting up' : 'Start work' };
  if (b.st === 'working') return { action: 'finish', label: 'Finish work' };
  if (owes(b)) return { action: 'paid', label: `Got cash ${formatINR(b.toPay)}`, p: { how: 'cash' } };
  return null;
}

// ── The dashboard's lists ────────────────────────────────────────────────────
const dayOf = (b) => atIndia(b.start).d;
export const FILTERS = Object.freeze([
  ['all', 'All', () => true],
  ['new', 'New', (b) => b.st === 'new'],
  ['today', 'Today', (b, t) => dayOf(b) === t && b.st !== 'cancelled'],
  ['next', 'Coming', (b, t) => dayOf(b) > t && isLive(b)],
  ['owe', 'To collect', (b) => owes(b)],
  ['done', 'Done', (b) => b.st === 'done'],
  ['cancelled', 'Cancelled', (b) => b.st === 'cancelled'],
]);
const RANK = { new: 0, working: 1, going: 1, unpaid: 2, confirmed: 2, done: 3, expired: 4, cancelled: 4 };
/** New first, then what is going on, then what comes; finished work newest first. */
export function sortBookings(list) {
  return [...list].sort((a, b) => (RANK[a.st] - RANK[b.st]) || (RANK[a.st] >= 3 ? Date.parse(b.start) - Date.parse(a.start) : Date.parse(a.start) - Date.parse(b.start)));
}
export function findBookings(list, q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return list;
  const digits = s.replace(/\D/g, '');
  return list.filter((b) => [b.name, workText(b), b.addr, `#${b.no}`].join(' ').toLowerCase().includes(s) || (digits.length >= 3 && b.phone.includes(digits)));
}

/** An advance the shop still waits for on a job that is on. */
export const advanceWaits = (b) => isLive(b) && b.advDue > 0 && !(b.advPaid > 0);
/** When the advance came, from the booking's own history. */
export const advanceAt = (b) => [...(b.log || [])].reverse().find((l) => /^Advance .*(paid online|received)/.test(l.what))?.at || null;

/** The numbers on Home and Payments. */
export function bookingMoney(list, today = todayIndia()) {
  const out = { received: 0, collect: 0, held: 0, later: 0, back: 0, today: [], owe: [], cash: new Map(), refund: [] };
  for (const b of list) {
    const paidToday = b.paidAt && atIndia(b.paidAt).d === today;
    const bill = Math.max(0, b.total - b.advPaid);
    if (paidToday && bill > 0) { out.received += bill; out.today.push({ b, amount: bill, how: b.how }); }
    const adv = b.advPaid > 0 ? advanceAt(b) : null;
    if (adv && atIndia(adv).d === today) { out.received += b.advPaid; out.today.push({ b, amount: b.advPaid, how: b.advHow || 'online', adv: true }); }
    if (owes(b)) { out.collect += b.toPay; out.owe.push(b); }
    if (isLive(b)) { out.held += b.advPaid; out.later += b.toPay; }
    if (b.cashWith && !b.cashGot) { const c = out.cash.get(b.cashWith) || { amount: 0, ids: [] }; c.amount += bill; c.ids.push(b.id); out.cash.set(b.cashWith, c); }
    if (b.st === 'cancelled' && b.advPaid > 0 && !b.advBack) { out.back += b.advPaid; out.refund.push(b); }
  }
  return out;
}

/** Is this person free for this booking's time? 'day off' | 'busy, Neha' | 'break' | 'free' */
export function personState(w, booking, board) {
  const { d } = atIndia(booking.start);
  if ((w.off || []).includes(d)) return 'day off';
  const a = Date.parse(booking.start); const z = a + booking.mins * 60000;
  const hit = (s, mins) => Date.parse(s) < z && Date.parse(s) + mins * 60000 > a;
  const other = board.bookings.find((x) => x.id !== booking.id && x.worker?.id === w.id && (isLive(x) || x.st === 'unpaid') && hit(x.start, x.mins));
  if (other) return `busy, ${firstName(other.name)}`;
  return board.breaks.some((k) => k.worker === w.id && hit(k.start, k.mins)) ? 'break' : 'free';
}
/** Teams with nothing on this day (one job a day each), for the calendar of a shop that quotes. */
export function freeTeams(board, d) {
  const on = board.bookings.filter((b) => (isLive(b) || b.st === 'unpaid') && d >= atIndia(b.start).d && d <= atIndia(Date.parse(b.start) + (b.mins - 1) * 60000).d);
  const free = board.team.filter((w) => !(w.off || []).includes(d) && !on.some((b) => b.worker?.id === w.id) && !board.breaks.some((k) => k.worker === w.id && atIndia(k.start).d === d));
  return Math.max(0, free.length - on.filter((b) => !b.worker).length);
}
/** "3 teams", or "3 in your team" when they are people. */
export const teamsText = (team) => (team.length > 1 && team.every((w) => /\bteam\b/i.test(w.name)) ? `${team.length} teams` : team.length === 1 ? (/\bteam\b/i.test(team[0].name) ? '1 team' : '1 person') : `${team.length} in your team`);
export const canDo = (w, ids) => !Array.isArray(w?.skills) || ids.every((id) => w.skills.includes(String(id)));
/** A person's list after one service is ticked or unticked (null = does everything). */
export function skillsAfter(w, id, on, allIds) {
  const now = new Set(Array.isArray(w.skills) ? w.skills : allIds.map(String));
  if (on) now.add(String(id)); else now.delete(String(id));
  return allIds.every((x) => now.has(String(x))) ? null : [...now];
}

// ── Prices the shop makes (svc_quotes) ───────────────────────────────────────
const sum = (items) => (items || []).reduce((a, i) => a + (Number(i.price) || 0), 0);
export const quoteTotal = (q) => Math.max(0, sum(q.items) - (Number(q.disc) || 0));
/** A quarter of the total, in round 500s. */
export const suggestAdvance = (total) => Math.min(total, Math.round((total * 0.25) / 500) * 500);
/** What the shop reads on a request: { label, tone, open } (open: still to be answered or sent). */
export function quoteState(q) {
  if (q.st === 'ask') return q.change ? { label: 'Wants a change', tone: 'amber', open: true } : { label: 'New', tone: 'amber', open: true };
  if (q.st === 'sent') return q.seenAt ? { label: 'Seen, no answer', tone: 'teal' } : { label: 'Sent', tone: 'blue' };
  return { late: { label: 'Price is too old', tone: 'gray' }, paying: { label: 'Paying now', tone: 'amber' }, yes: { label: 'Accepted', tone: 'green' }, off: { label: 'Cancelled later', tone: 'gray' }, no: { label: 'Lost', tone: 'gray' } }[q.st] || { label: q.st, tone: 'gray' };
}
const QRANK = { ask: 0, paying: 1, sent: 2, late: 2, yes: 3, off: 4, no: 4 };
/** To be answered first, then what waits for the customer, then the closed ones; newest first. */
export const sortQuotes = (list) => [...(list || [])].sort((a, b) => (QRANK[a.st] - QRANK[b.st]) || Date.parse(b.at) - Date.parse(a.at));
/** Why this price cannot be sent yet, or ''. */
export function quoteProblem(q) {
  const items = q.items || [];
  if (String(q.name || '').trim().length < 2) return 'Write the customer’s name.';
  if (!items.length) return 'Add what is included.';
  if (items.some((i) => String(i.name || '').trim().length < 2 || !(Number(i.price) > 0))) return 'Every line needs a name and a price.';
  if (quoteTotal(q) <= 0) return 'The discount is more than the price.';
  if ((Number(q.adv) || 0) > quoteTotal(q)) return 'The advance is more than the total.';
  if (!q.d) return 'Choose the date.';
  return '';
}
export const BUDGETS = Object.freeze({
  event: ['Under ₹15,000', '₹15,000 to ₹25,000', '₹25,000 to ₹50,000', 'Above ₹50,000'],
  work: ['Under ₹10,000', '₹10,000 to ₹20,000', 'Above ₹20,000', 'Not sure'],
});

// ── Money on the page of a shop without Razorpay ─────────────────────────────
export function upiLink({ upi, name, amount, no }) {
  if (!isValidUpiVpa(upi) || !(amount > 0)) return '';
  return `upi://pay?${new URLSearchParams({ pa: upi.trim(), pn: String(name || '').slice(0, 40), am: Number(amount).toFixed(2), cu: 'INR', tn: `Booking ${no}` })}`.replace(/\+/g, '%20');
}

// ── WhatsApp, one tap ────────────────────────────────────────────────────────
export function waTo(phone, text) {
  const n = String(phone || '').replace(/\D/g, '');
  const to = n.length === 10 ? `91${n}` : n;
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : '';
}
export const mapLink = (addr) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;
export const PAGE = 'https://www.pocketlink.store';
export const bookingUrl = (token) => `${PAGE}/booking/${token}`;
export const quoteUrl = (token) => `${PAGE}/quote/${token}`;
export const workUrl = (key) => `${PAGE}/work/${key}`;

/** What the shop sends the customer about this booking, at the step it is on. */
export function customerMessage(b, shopName, today) {
  const hi = `Hi ${firstName(b.name)},`; const work = workText(b); const when = bookWhen(b, today); const link = bookingUrl(b.token);
  const x = extraWaiting(b);
  if (x) return `${hi} we found one more thing: ${x.name}, ${formatINR(x.price)}. We will do it only if you say yes here:\n${link}\n\n${shopName}`;
  if (owes(b)) return `${hi} your work is done: ${work}. To pay: ${formatINR(b.toPay)}. See the bill and pay here:\n${link}\n\n${shopName}`;
  if (b.st === 'done') return `${hi} thank you for choosing ${shopName}. How was the work? Please tell us here:\n${link}`;
  if (b.st === 'cancelled') return `${hi} your booking for ${work} on ${when} is cancelled.\n\n${shopName}`;
  if (b.st === 'going') return `${hi} ${firstName(b.worker?.name) || 'our person'} is on the way to you for ${work}.\n${link}\n\n${shopName}`;
  if (b.st === 'new') return `${hi} we got your booking for ${work}, ${when}. We will confirm it soon.\n${link}\n\n${shopName}`;
  if (allDay(b)) return `${hi} your date is locked: ${work}, ${when}.${advanceWaits(b) ? ` Please pay the advance of ${formatINR(b.advDue)} here:` : ' See everything here:'}\n${link}\n\n${shopName}`;
  return `${hi} your booking is confirmed: ${work}, ${when}${b.worker?.name ? `, with ${firstName(b.worker.name)}` : ''}. See it, or change the time, here:\n${link}\n\n${shopName}`;
}
/** The price, or a reminder of it, for the shop to send in one tap. */
export function quoteMessage(q, shopName, again = false) {
  const hi = `Hi ${firstName(q.name)},`; const what = `${q.service}${q.d ? ` on ${dayLong(q.d)}` : ''}`; const link = quoteUrl(q.token);
  const until = q.validUntil ? ` It is good until ${dayNum(atIndia(q.validUntil).d)} ${monthShort(atIndia(q.validUntil).d)}.` : '';
  return again
    ? `${hi} did you see our price for ${what}?${until} See it and answer here:\n${link}\n\n${shopName}`
    : `${hi} your price for ${what} is ready: ${formatINR(quoteTotal(q))}.${until} See what is included and say yes here:\n${link}\n\n${shopName}`;
}
export const dueMessage = (person, service, shopName, pageUrl) =>
  `Hi ${firstName(person.name)}, it is time for your next ${service.name}. Choose a time that suits you here:\n${pageUrl}\n\n${shopName}`;
export const workerMessage = (w, shopName) =>
  `Hi ${firstName(w.name)}, this is your work list at ${shopName}. Open it every morning. Please do not share this link:\n${workUrl(w.key)}`;

/** A bill row in orders (svc_bill): shown under Bookings, not under price requests. */
export const isBookingRow = (o) => o?.status === 'delivered' && /^Booking \d+$/.test(String(o.notes || ''));

// ── Automatic WhatsApp (config.booking.msg, supabase/service-messages-forward.sql) ──
/** [event, name, when it goes, Coins, only for: a mode or a part] */
export const MESSAGES = Object.freeze([
  ['confirmed', 'Booking is confirmed', 'With the day, the time and a link to the booking.', 1],
  ['going', 'On the way', 'When the person taps "On the way".', 1, 'visit'],
  ['extra', 'Extra work needs a yes', 'With the price. They answer on their page.', 1],
  ['bill', 'Work is done, the bill', 'With what is left to pay, and the pay button.', 1],
  ['price', 'The price is ready', 'When you send a price from Quotes.', 1, 'quotes'],
  ['due', 'Next service is due', 'On the day it is needed again.', 3, 'back'],
]);
export const messagesFor = (config) => {
  const mode = bookingMode(config); const parts = bookingParts(config);
  return MESSAGES.filter(([, , , , only]) => !only || only === mode || parts[only]);
};
export const MSG_LANGS = Object.freeze([['en', 'English'], ['hi', 'हिंदी'], ['mr', 'मराठी']]);
/** Is this message approved by WhatsApp, in this language or at least in English? */
export const messageReady = (info, event, lang) => { const l = info?.ready?.[event] || []; return l.includes(lang) ? 'yes' : l.includes('en') ? 'english' : 'no'; };

// ── Alerts (svc_alerts) ──────────────────────────────────────────────────────
export function alertWords(a, today, mode = '') {
  const day = String(a.start || '');
  const when = !day ? '' : mode === 'quote' || day.length === 10 ? `, ${dayName(day.length === 10 ? day : atIndia(day).d, today)}` : `, ${whenText(day, today)}`;
  if (a.kind === 'ask' && !a.news) return { title: `${firstName(a.name) || 'A customer'} asked for a price`, detail: `${a.what}${when}` };
  if (a.kind === 'ask' || a.kind === 'answer') return { title: a.news || 'A customer answered', detail: `${a.what}${when}` };
  return a.kind === 'new'
    ? { title: `New booking from ${firstName(a.name) || 'a customer'}`, detail: `${a.what}${when}` }
    : { title: a.news || 'A customer changed a booking', detail: `${a.what}${when}` };
}
/** Which section an alert belongs to. */
export const alertTab = (a) => (a.kind === 'ask' || a.kind === 'answer' ? 'quotes' : 'bookings');
export const alertKey = (a) => `${a.id}|${a.kind}|${a.at}`;

/** '#rrggbb' mixed with another colour: t = how much of the second. */
export function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The shop's colours for booking screens, as CSS variables:
 *   --ac the shop colour, --bt the same made dark enough for white text,
 *   --tint a very light one behind text, --tx the colour of text on it,
 *   --deep the dark one of the page's top.
 * `night`: the shop uses the dark storefront look (config.theme.mode).
 */
export function brandVars(color, dark, night = false) {
  const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c.toLowerCase() : d);
  const ac = hex(color, '#0d9488');
  let bt = ac;
  for (let t = 0.1; contrast(bt, '#ffffff') < 4.6 && t < 0.8; t += 0.08) bt = mix(ac, '#000000', t);
  let tx = bt;
  if (night) for (let t = 0; contrast(tx, '#1c2621') < 5 && t < 1; t += 0.1) tx = mix(ac, '#ffffff', t);
  return { '--ac': ac, '--bt': bt, '--tx': tx, '--tint': night ? mix(ac, '#141c18', 0.84) : mix(ac, '#ffffff', 0.9), '--deep': mix(hex(dark, bt), '#0b1220', 0.55) };
}
