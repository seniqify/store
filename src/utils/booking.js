// Bookings for service businesses (supabase/service-bookings-forward.sql): the
// rules, words and sums every screen shares -- the shop's page, the customer's
// booking page, the worker's phone and the dashboard. PURE: no React, no
// network. Every day and time is the shop's own (India).
import { formatINR } from './currency.js';
import { contrast } from './dashboardShell.js';
import { isValidUpiVpa } from './upiLink.js';

const TZ = 'Asia/Kolkata';
const IST = 330 * 60000;
const int = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);

// ── The shop's choice ────────────────────────────────────────────────────────
/** 'visit' (we go to them), 'shop' (they come to us) or '' (no bookings). */
export function bookingMode(config) {
  const m = config?.booking?.mode;
  return config?.businessType === 'service' && (m === 'visit' || m === 'shop') ? m : '';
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
    gap: int(b.gap, 0, 120, mode === 'visit' ? 30 : 0),
    adv: int(b.adv, 0, 5000, 0),
    auto: b.auto === true,
    change: int(b.change, 0, 72, 3),
    ahead: int(b.ahead, 1, 60, 30),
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

// ── A booking ────────────────────────────────────────────────────────────────
export const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
export const workText = (b) => (b?.lines || []).map((l) => l.name).join(' + ');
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
export const stepsOf = (mode) => (mode === 'visit' ? ['confirmed', 'going', 'working', 'done'] : ['confirmed', 'working', 'done']);
export const isLive = (b) => ['new', 'confirmed', 'going', 'working'].includes(b.st);
export const owes = (b) => b.st === 'done' && b.toPay > 0;
export const extraWaiting = (b) => (b.extras || []).find((x) => x.ok === null) || null;
export const HOW = Object.freeze({ cash: 'cash', upi: 'UPI', card: 'card', online: 'online' });

/** The next thing to press on a booking, for the shop or the person doing it. */
export function nextStep(b) {
  if (b.st === 'new') return { action: 'confirm', label: 'Confirm' };
  if (b.st === 'confirmed' && b.mode === 'visit') return { action: 'going', label: 'On the way' };
  if (b.st === 'confirmed' || b.st === 'going') return { action: 'start', label: 'Start work' };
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

/** The numbers on Home and Payments. */
export function bookingMoney(list, today = todayIndia()) {
  const out = { received: 0, collect: 0, held: 0, later: 0, back: 0, today: [], owe: [], cash: new Map(), refund: [] };
  for (const b of list) {
    const paidToday = b.paidAt && atIndia(b.paidAt).d === today;
    const bill = Math.max(0, b.total - b.advPaid);
    if (paidToday && bill > 0) { out.received += bill; out.today.push({ b, amount: bill, how: b.how }); }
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
export const canDo = (w, ids) => !Array.isArray(w?.skills) || ids.every((id) => w.skills.includes(String(id)));
/** A person's list after one service is ticked or unticked (null = does everything). */
export function skillsAfter(w, id, on, allIds) {
  const now = new Set(Array.isArray(w.skills) ? w.skills : allIds.map(String));
  if (on) now.add(String(id)); else now.delete(String(id));
  return allIds.every((x) => now.has(String(x))) ? null : [...now];
}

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
export const workUrl = (key) => `${PAGE}/work/${key}`;

/** What the shop sends the customer about this booking, at the step it is on. */
export function customerMessage(b, shopName, today) {
  const hi = `Hi ${firstName(b.name)},`; const work = workText(b); const when = whenText(b.start, today); const link = bookingUrl(b.token);
  const x = extraWaiting(b);
  if (x) return `${hi} we found one more thing: ${x.name}, ${formatINR(x.price)}. We will do it only if you say yes here:\n${link}\n\n${shopName}`;
  if (owes(b)) return `${hi} your work is done: ${work}. To pay: ${formatINR(b.toPay)}. See the bill and pay here:\n${link}\n\n${shopName}`;
  if (b.st === 'done') return `${hi} thank you for choosing ${shopName}. How was the work? Please tell us here:\n${link}`;
  if (b.st === 'cancelled') return `${hi} your booking for ${work} on ${when} is cancelled.\n\n${shopName}`;
  if (b.st === 'going') return `${hi} ${firstName(b.worker?.name) || 'our person'} is on the way to you for ${work}.\n${link}\n\n${shopName}`;
  if (b.st === 'new') return `${hi} we got your booking for ${work}, ${when}. We will confirm it soon.\n${link}\n\n${shopName}`;
  return `${hi} your booking is confirmed: ${work}, ${when}${b.worker?.name ? `, with ${firstName(b.worker.name)}` : ''}. See it, or change the time, here:\n${link}\n\n${shopName}`;
}
export const dueMessage = (person, service, shopName, pageUrl) =>
  `Hi ${firstName(person.name)}, it is time for your next ${service.name}. Choose a time that suits you here:\n${pageUrl}\n\n${shopName}`;
export const workerMessage = (w, shopName) =>
  `Hi ${firstName(w.name)}, this is your work list at ${shopName}. Open it every morning. Please do not share this link:\n${workUrl(w.key)}`;

/** A bill row in orders (svc_bill): shown under Bookings, not under price requests. */
export const isBookingRow = (o) => o?.status === 'delivered' && /^Booking \d+$/.test(String(o.notes || ''));

// ── Alerts (svc_alerts) ──────────────────────────────────────────────────────
export function alertWords(a, today) {
  return a.kind === 'new'
    ? { title: `New booking from ${firstName(a.name) || 'a customer'}`, detail: `${a.what}, ${whenText(a.start, today)}` }
    : { title: a.news || 'A customer changed a booking', detail: `${a.what}, ${whenText(a.start, today)}` };
}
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
