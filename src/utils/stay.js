// Hotel rooms: the rules both sides share (the guest's page and the front desk).
// config.stay holds the room types, numbers, prices and rules. The database
// (supabase/hotel-rooms-forward.sql: stay_rules, stay_price, stay_bill) reads
// them in the same way and has the last word on what is free and what it costs.
import { formatINR } from './currency.js';
import { mapLink, mix } from './booking.js';
import { buildUpiLink } from './upiLink.js';

const DAY = 864e5;
const num = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
export const isDate = (d) => typeof d === 'string' && /^20\d\d-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

// ── Days ─────────────────────────────────────────────────────────────────────
const at = (d) => new Date(`${d}T00:00:00Z`);
const fmt = (d, o) => at(d).toLocaleDateString('en-IN', { timeZone: 'UTC', ...o });
/** The hotel's day changes at 5 in the morning, India time. */
export const stayToday = (now = Date.now()) => new Date(now + 0.5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(at(d).getTime() + n * DAY).toISOString().slice(0, 10);
export const nightsBetween = (a, b) => Math.round((at(b) - at(a)) / DAY);
export const weekday = (d) => at(d).getUTCDay();
export const dayText = (d) => `${fmt(d, { weekday: 'short' })} ${at(d).getUTCDate()} ${fmt(d, { month: 'short' })}`;
export const dayNear = (d, today) => ({ 0: 'Today', 1: 'Tomorrow', [-1]: 'Yesterday' }[nightsBetween(today, d)] ?? dayText(d));
export const monthText = (d) => fmt(d, { month: 'long', year: 'numeric' });
export const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const people = (n) => (n === 1 ? '1 person' : `${n} people`);
export const firstName = (s) => String(s || '').trim().split(/\s+/)[0] || '';
export const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toLowerCase() : '');
/** 960 -> '4:00 pm' */
export const tmText = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'am' : 'pm'}`;
export const when = (iso) => (iso ? `${new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })}, ${clock(iso)}` : '');

// ── The rules ────────────────────────────────────────────────────────────────
export const ASKS = ['Fresh towels', 'Clean my room', 'Extra blanket', 'Drinking water', 'Hot water is not coming', 'Help with bags'];
export const ETAS = ['Before 12 pm', '12 pm to 4 pm', '4 pm to 8 pm', 'After 8 pm'];
export const ID_KINDS = ['Aadhaar', 'Driving licence', 'Voter ID', 'Passport', 'PAN', 'Other'];
export const SOURCES = { page: 'Your page', phone: 'Phone', walkin: 'Walk-in', mmt: 'MakeMyTrip', goibibo: 'Goibibo', agoda: 'Agoda', booking: 'Booking.com', other: 'Other' };
export const isSite = (src) => ['mmt', 'goibibo', 'agoda', 'booking'].includes(src);
export const PAID_BY = { cash: 'Cash', upi: 'UPI', card: 'Card', online: 'Online', site: 'Travel site' };
export const ADV = [0, 10, 20, 30, 50, 100];
export const GST = [0, 5, 12, 18];

export function stayRules(config = {}) {
  const s = config?.stay && typeof config.stay === 'object' ? config.stay : {};
  const seen = new Set();
  const types = list(s.types).slice(0, 30).filter((t) => t && typeof t === 'object' && t.id).map((t) => {
    const rooms = [];
    for (const r of list(t.rooms).map((x) => String(x ?? '').trim())) {
      if (r && r.length <= 12 && !seen.has(r.toLowerCase()) && seen.size < 200) { seen.add(r.toLowerCase()); rooms.push(r); }
    }
    const base = num(t.base, 1, 20, 2);
    return { id: String(t.id), name: text(t.name, 60) || 'Room', about: text(t.about, 200), photos: list(t.photos).filter((p) => typeof p === 'string' && p), price: num(t.price, 0, 500000, 0), wknd: num(t.wknd, 0, 500000, 0), base, max: Math.max(base, num(t.max, 1, 20, base)), rooms };
  });
  const adv = num(s.adv, 0, 100, 20); const gst = num(s.gst, 0, 18, 0);
  return {
    on: config?.businessType === 'restaurant' && s.on === true && seen.size > 0,
    types,
    special: list(s.special).slice(0, 60).filter((x) => x && isDate(x.from) && isDate(x.to) && x.to >= x.from).map((x) => ({ name: text(x.name, 60), from: x.from, to: x.to, pct: num(x.pct, -90, 500, 0) })),
    adv: ADV.includes(adv) ? adv : 20,
    atHotel: s.atHotel !== false,
    pickKey: s.pickKey !== false,
    cancel: num(s.cancel, 0, 30, 2),
    gst: GST.includes(gst) ? gst : 0,
    bed: num(s.bed, 0, 20000, 0),
    bf: typeof s.bf === 'number' ? num(s.bf, 0, 5000, 0) : null,
    pick: s.pick && text(s.pick.from, 60) ? { from: text(s.pick.from, 60), price: num(s.pick.price, 0, 20000, 0) } : null,
    ahead: num(s.ahead, 7, 365, 150),
    out24: s.out24 === true,
    inAt: text(s.inAt, 20) || '12 noon',
    outAt: text(s.outAt, 20) || '11 am',
  };
}
export const stayOn = (config) => stayRules(config).on;
/** Rooms are written down, also while room bookings are switched off. */
export const staySetUp = (config) => stayRules({ ...config, stay: { ...config?.stay, on: true } }).on;
/** A hotel's address opens its rooms; its food menu is at ?menu, and a dish keeps its own page. A lodge has no menu. */
export const hotelView = (config, { pathname = '', search = '' } = {}) => stayOn(config) && !/\/[pc]\/[^/]+\/?$/.test(pathname) && (isLodge(config) || !new URLSearchParams(search).has('menu'));
/** Rooms and services only, no restaurant (utils/resort.js). */
export const isLodge = (config) => config?.stay?.kind === 'lodge';
export const allRooms = (rules) => rules.types.flatMap((t) => t.rooms);
export const typeOf = (rules, room) => rules.types.find((t) => t.rooms.includes(room)) || null;
export const outText = (rules) => (rules.out24 ? '24 hours after you come' : `before ${rules.outAt}`);
export const roomsText = (rooms) => `${rooms.length === 1 ? 'Room' : 'Rooms'} ${rooms.join(', ')}`;

// ── Prices ───────────────────────────────────────────────────────────────────
/** One night: the weekend price on Friday and Saturday nights, then the special days. */
export function nightPrice(rules, type, d) {
  if (!type) return 0;
  const p = [5, 6].includes(weekday(d)) && type.wknd > 0 ? type.wknd : type.price;
  const s = rules.special.find((x) => d >= x.from && d <= x.to);
  return s ? Math.round((p * (100 + s.pct)) / 1000) * 10 : p;
}
export const eachNight = (from, to) => Array.from({ length: Math.max(0, nightsBetween(from, to)) }, (_, i) => addDays(from, i));
export const typeTotal = (rules, type, from, to) => eachNight(from, to).reduce((a, d) => a + nightPrice(rules, type, d), 0);
export const roomFor = (rules, rooms, key = 'max') => rooms.reduce((a, r) => a + (typeOf(rules, r)?.[key] || 0), 0);

/** The bill of a booking that is not made yet, line by line as stay_bill makes it. */
export function draftBill(rules, { rooms, from, to, guests, bf = false, pick = false, rate = 0 }) {
  const n = nightsBetween(from, to);
  const lines = rooms.map((r) => ({ k: 'room', r, n, amt: rate > 0 ? rate * n : typeTotal(rules, typeOf(rules, r), from, to) }));
  const beds = rate > 0 ? 0 : Math.max(0, guests - roomFor(rules, rooms, 'base'));
  if (beds && rules.bed) lines.push({ k: 'bed', q: beds, n, amt: beds * rules.bed * n });
  if (rules.bf !== null && (rules.bf === 0 || bf)) lines.push({ k: 'bf', q: guests, n, amt: guests * rules.bf * n });
  if (rules.pick && pick) lines.push({ k: 'pick', t: rules.pick.from, amt: rules.pick.price });
  return { lines, beds, total: lines.reduce((a, l) => a + l.amt, 0) };
}
/** The first part, to the next 50 rupees. */
export const firstPart = (rules, total) => Math.min(total, Math.ceil((total * rules.adv) / 100 / 50) * 50);

export function lineText(l) {
  if (l.k === 'room') return `Room ${l.r}, ${many(l.n, 'night')}`;
  if (l.k === 'bed') return `${many(l.q, 'extra bed')}, ${many(l.n, 'night')}`;
  if (l.k === 'bf') return l.amt ? `Breakfast for ${l.q}, ${many(l.n, 'day')}` : 'Breakfast, included';
  if (l.k === 'pick') return `Pick up from ${l.t}`;
  if (l.k === 'food') return `Food${l.table ? ` at table ${l.table}` : ''}: ${l.t || 'waiting for the kitchen'}`;
  if (l.k === 'spa') return `${l.t}, ${dayText(l.d)} ${tmText(l.s)}`;
  if (l.k === 'act') return `${l.t}, ${people(l.q)}, ${dayText(l.d)} ${tmText(l.s)}`;
  if (l.k === 'keep') return 'Advance kept by the hotel';
  return l.t || '';
}

// ── Which rooms are free ─────────────────────────────────────────────────────
/** taken: [{ r, a, z }] from stay_shop: room r is gone from night a up to z. */
export const isFree = (taken, room, from, to) => !taken.some((x) => x.r === room && x.a < to && x.z > from);
export const freeRooms = (taken, rooms, from, to) => rooms.filter((r) => isFree(taken, r, from, to));
/** The first day after `from` when so many nights are free in one of these rooms. */
export function nextOpen(taken, rooms, from, nights, days = 60) {
  for (let i = 1; i <= days; i += 1) { const f = addDays(from, i); if (rooms.some((r) => isFree(taken, r, f, addDays(f, nights)))) return f; }
  return null;
}

// ── The front desk ───────────────────────────────────────────────────────────
export const isLive = (b) => b.st === 'booked' || b.st === 'in' || b.st === 'unpaid';
/** The same list as stay_shop makes, from the board the owner already has. */
export function takenOf(board, skip = null) {
  const out = [];
  for (const b of board?.bookings || []) {
    if (!isLive(b) || b.id === skip) continue;
    for (const [r, d] of b.nights) out.push({ r, a: d, z: addDays(d, 1) });
    if (b.st === 'in' && b.to < board.today) for (const r of b.rooms) out.push({ r, a: board.today, z: addDays(board.today, 1) });
  }
  for (const x of board?.rooms || []) if (x.st === 'shut') out.push({ r: x.r, a: board.today, z: x.till || addDays(board.today, 400) });
  return out;
}
export const inRoom = (board, room) => board.bookings.find((b) => b.st === 'in' && b.rooms.includes(room)) || null;
export const comingTo = (board, room) => board.bookings.find((b) => b.st === 'booked' && b.from <= board.today && b.to > board.today && b.rooms.includes(room)) || null;
/** 'guest' | 'leaving' | 'late' | 'shut' | 'dirty' | 'coming' | 'free' */
export function roomState(board, room) {
  const g = inRoom(board, room);
  if (g) return g.to < board.today ? 'late' : g.to === board.today ? 'leaving' : 'guest';
  const s = board.rooms.find((x) => x.r === room);
  if (s) return s.st;
  return comingTo(board, room) ? 'coming' : 'free';
}
export const STATE = { guest: 'Guest inside', leaving: 'Leaving today', late: 'Should have left', shut: 'Closed', dirty: 'To clean', coming: 'Coming today', free: 'Free' };

export function todayLists(board) {
  const { today, bookings } = board;
  return {
    arriving: bookings.filter((b) => b.st === 'booked' && b.from <= today && b.to > today),
    leaving: bookings.filter((b) => b.st === 'in' && b.to <= today),
    staying: bookings.filter((b) => b.st === 'in' && b.to > today),
    tomorrow: bookings.filter((b) => b.st === 'booked' && b.from === addDays(today, 1)),
  };
}

/** What waits for somebody at the front desk, the most urgent first. */
export function needsYou(board, foodWaiting = []) {
  const out = []; const { today } = board;
  for (const b of board.bookings) {
    const who = b.name; const rooms = roomsText(b.rooms);
    for (const a of b.asks || []) if (!a.done && b.st === 'in') out.push({ key: `ask${b.id}${a.k}`, rank: 1, kind: 'ask', b, ask: a, title: `${rooms}: ${a.t}`, sub: `${who}, ${clock(a.at)}`, at: a.at });
    if (b.saidAt) out.push({ key: `said${b.id}`, rank: 2, kind: 'said', b, title: `${who} says ${formatINR(b.saidAmt)} is paid by UPI`, sub: `${rooms}. Check your UPI app.`, at: b.saidAt });
    if (b.st === 'in' && b.leaveAt) out.push({ key: `leave${b.id}`, rank: 1, kind: 'leave', b, title: `${rooms} wants the bill`, sub: b.leaveT ? `${who}, leaving ${b.leaveT}` : who, at: b.leaveAt });
    if (b.bill?.back > 0 && (b.st === 'cancelled' || b.st === 'out')) out.push({ key: `back${b.id}`, rank: 3, kind: 'back', b, title: `Give back ${formatINR(b.bill.back)} to ${who}`, sub: b.st === 'cancelled' ? `Booking ${b.no} is cancelled` : `Stay ${b.no}, paid too much`, at: b.cancelAt || b.outAt });
    if (b.later && b.bill?.due > 0) out.push({ key: `later${b.id}`, rank: 5, kind: 'later', b, title: `${formatINR(b.bill.due)} still to come from ${who}`, sub: `${rooms}, left ${dayText(b.to)}`, at: b.outAt });
    if (b.st === 'in' && b.to < today) out.push({ key: `late${b.id}`, rank: 2, kind: 'late', b, title: `${rooms} should have left ${dayNear(b.to, today).toLowerCase()}`, sub: `${who}. Add a night, or check out.`, at: b.to });
    if (b.st === 'booked' && b.from < today) out.push({ key: `gone${b.id}`, rank: 4, kind: 'noshow', b, title: `${who} did not come`, sub: `${rooms}, from ${dayText(b.from)}`, at: b.from });
    if (b.fresh || (b.news && !b.saidAt && !(b.st === 'in' && (b.leaveAt || (b.asks || []).some((a) => !a.done))) && !(b.st === 'cancelled' && b.bill?.back > 0))) {
      out.push({ key: `new${b.id}`, rank: b.fresh ? 2 : 4, kind: 'news', b, title: b.news || `New booking: ${who}`, sub: `${rooms}, ${dayText(b.from)}, ${many(nightsBetween(b.from, b.to), 'night')}`, at: b.at });
    }
  }
  // foodWaiting: the room alerts of Kitchen and tables, already in words: { id, room, title, sub, at }.
  for (const f of foodWaiting) out.push({ key: `food${f.id}`, rank: 0, kind: 'food', room: f.room, title: f.title, sub: f.sub || '', at: f.at || '' });
  return out.sort((a, b) => a.rank - b.rank || String(b.at).localeCompare(String(a.at)));
}

/** The words of one alert of stay_alerts, for the bell and the pop-up. */
export const stayAlertWords = (a, today) => ({ title: a.kind === 'new' ? `New booking: ${a.name}` : a.news || `News from ${a.name}`, detail: `${a.what}, ${dayNear(a.from, today || stayToday()).toLowerCase() === 'today' ? 'today' : dayText(a.from)}` });

/** Leaving early: the bill for only the nights they slept here (at least one), as check-out makes it. */
export function cutBill(b, today) {
  const to = today > addDays(b.from, 1) ? today : addDays(b.from, 1);
  if (to >= b.to) return null;
  const was = nightsBetween(b.from, b.to); const n = nightsBetween(b.from, to);
  const lines = b.bill.lines.map((l) => {
    if (l.k === 'room') { const mine = b.nights.filter((x) => x[0] === l.r && x[1] < to); return { ...l, n: mine.length, amt: mine.reduce((a, x) => a + Number(x[2]), 0) }; }
    return l.k === 'bed' || l.k === 'bf' ? { ...l, n, amt: (l.amt / was) * n } : l;
  }).filter((l) => l.k !== 'room' || l.n > 0);
  const total = lines.reduce((a, l) => a + Number(l.amt), 0);
  return { ...b.bill, lines, total, due: Math.max(0, total - b.bill.paid), back: Math.max(0, b.bill.paid - total), to, n, gst: null };
}

/** The rooms floor by floor (101, 102 / 201, 202), or by type when the numbers do not say the floor. */
export function roomGroups(rules) {
  const rooms = allRooms(rules);
  if (rooms.length && rooms.every((r) => /^\d{3,4}$/.test(r))) {
    const by = new Map();
    for (const r of [...rooms].sort((a, b) => a - b)) { const k = Number(r.slice(0, -2)); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    const NAMES = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor'];
    return [...by].map(([k, list_]) => ({ name: NAMES[k] || `Floor ${k}`, rooms: list_ }));
  }
  return rules.types.filter((t) => t.rooms.length).map((t) => ({ name: t.name, rooms: t.rooms }));
}
/** The stays of one room in the days on the calendar: { b, a, n, cut } (column a, n nights wide). */
export function stayBars(board, room, from, days) {
  const end = addDays(from, days); const out = [];
  for (const b of board.bookings) {
    if (b.st === 'cancelled') continue;
    const mine = b.nights.filter((x) => x[0] === room).map((x) => x[1]).sort();
    if (b.st === 'in' && b.to < board.today && b.rooms.includes(room)) for (let d = b.to; d < board.today; d = addDays(d, 1)) mine.push(d);
    for (let i = 0; i < mine.length;) {
      let k = i; while (k + 1 < mine.length && mine[k + 1] === addDays(mine[k], 1)) k += 1;
      const a = mine[i]; const z = addDays(mine[k], 1);
      if (z > from && a < end) { const s = a < from ? from : a; out.push({ b, a: nightsBetween(from, s), n: nightsBetween(s, z > end ? end : z), cut: a < from }); }
      i = k + 1;
    }
  }
  return out;
}
/** Why this guest cannot get the key now, or null: { room, why: 'guest' | 'dirty' | 'shut', b, text } */
export function keyProblem(board, b) {
  for (const r of b.rooms) {
    const g = inRoom(board, r);
    if (g && g.id !== b.id) return { room: r, why: 'guest', b: g, text: `Room ${r} still has a guest: ${g.name}.` };
    const s = board.rooms.find((x) => x.r === r);
    if (s) return { room: r, why: s.st, text: s.st === 'dirty' ? `Room ${r} is not cleaned yet.` : `Room ${r} is closed${s.why ? `: ${s.why}` : ''}.` };
  }
  return null;
}

/** Money taken today at the desk and online, by how it was paid. */
export function moneyToday(board) {
  const by = {}; let sum = 0;
  for (const b of board.bookings) for (const p of b.pays || []) {
    if (p.how === 'site' || stayToday(Date.parse(p.at)) !== board.today) continue;
    by[p.how] = (by[p.how] || 0) + Number(p.amt); sum += Number(p.amt);
  }
  return { sum, by };
}
export const freeTonight = (board, rules) => freeRooms(takenOf(board), allRooms(rules), board.today, addDays(board.today, 1)).filter((r) => roomState(board, r) === 'free');

/** The guest register as sheet rows: the head first. */
export function registerRows(bookings) {
  const head = ['No', 'Name', 'Mobile', 'From (city)', 'Other guests', 'Guests', 'Rooms', 'Came', 'Left', 'ID', 'ID last 4', 'Nights', 'Bill', 'Paid', 'Booked through'];
  return [head, ...bookings.map((b) => [b.no, b.name, b.phone, b.city, b.others, b.guests, b.rooms.join(', '), when(b.inAt), b.outAt ? when(b.outAt) : 'Still here', b.kyc?.t || '', b.kyc?.no || '', nightsBetween(b.from, b.to), b.bill.total, b.bill.paid, SOURCES[b.src] || ''])];
}

// ── Setting up ───────────────────────────────────────────────────────────────
/** "101-106, 201, 203" -> ['101', … '106', '201', '203'] */
export function readRooms(v) {
  const out = [];
  for (const part of String(v || '').split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^([A-Za-z]*)\s*(\d{1,5})\s*(?:-|to|–)\s*([A-Za-z]*)\s*(\d{1,5})$/i.exec(part);
    if (m && (!m[3] || m[3].toLowerCase() === m[1].toLowerCase()) && +m[4] >= +m[2] && +m[4] - +m[2] < 100) {
      for (let i = +m[2]; i <= +m[4]; i += 1) out.push(m[1] + String(i).padStart(m[2].length, '0'));
    } else out.push(part.slice(0, 12));
  }
  return [...new Set(out)];
}
/** What is wrong with these settings, in words, or '' when they can be saved. */
export function setupProblem(types) {
  const seen = new Map();
  for (const t of types) {
    if (!String(t.name || '').trim()) return 'Give every room type a name.';
    if (!(Number(t.price) > 0)) return `Write the price of ${t.name}.`;
    if (!list(t.rooms).length) return `Write the room numbers of ${t.name}.`;
    for (const r of t.rooms) {
      const k = r.toLowerCase();
      if (seen.has(k)) return `Room ${r} is written twice.`;
      seen.set(k, true);
    }
  }
  return types.length ? '' : 'Add your first room type.';
}
/** Rooms that guests or bookings still use but the new list does not have. */
export function roomsInUse(board, types) {
  const have = new Set(types.flatMap((t) => list(t.rooms)));
  return [...new Set((board?.bookings || []).filter(isLive).flatMap((b) => b.rooms))].filter((r) => !have.has(r));
}

/** The questions on the guest page, answered from the rules when the hotel wrote none. */
export function stayFaq(config, rules) {
  const own = list(config?.stay?.faq).filter((x) => x?.q && x?.a);
  if (own.length) return own.slice(0, 12);
  const extra = rules.types.some((t) => t.max > t.base);
  return [
    { q: 'Can I cancel?', a: rules.cancel ? `Yes. You get all your money back up to ${many(rules.cancel, 'day')} before you come.${rules.adv ? ' After that the hotel keeps the first part.' : ''}` : 'Yes, until you check in. You get all your money back.' },
    { q: 'When can I come and when do I leave?', a: rules.out24 ? 'Come at any time. You can stay for 24 hours for every night you book.' : `Come after ${rules.inAt} and leave before ${rules.outAt}. To come early or leave late, please ask on WhatsApp.` },
    ...(extra ? [{ q: 'We are more people than the room is for', a: rules.bed ? `We add an extra bed for ${formatINR(rules.bed)} a night, up to the most people a room can take.` : 'You can be more, up to the most people a room can take, at no extra cost.' }] : []),
    { q: 'Which ID do I bring?', a: 'One ID for every adult: Aadhaar, driving licence, voter ID or passport. We look at it at the desk and write only the last 4 digits.' },
  ];
}

// ── How the page looks ───────────────────────────────────────────────────────
/** board: the wood the keys hang on; fob: the key tags and the buttons. */
export const LOOKS = {
  peacock: { name: 'Peacock and tomato', board: '#0d4a56', fob: '#d63c20' },
  indigo:  { name: 'Indigo and clay',    board: '#22305e', fob: '#b4481c' },
  maroon:  { name: 'Maroon and brass',   board: '#5a1a2b', fob: '#95600d' },
  forest:  { name: 'Forest and sky',     board: '#1f4531', fob: '#1d6a93' },
};
export function stayVars(config) {
  const l = LOOKS[config?.stay?.look] || LOOKS.peacock;
  return { '--board': l.board, '--fob': l.fob, '--act': l.fob, '--ink': mix(l.board, '#04161b', 0.42), '--soft': mix(l.board, '#6b6b6b', 0.55), '--rule': mix(l.board, '#ffffff', 0.82), '--wash': mix(l.board, '#ffffff', 0.92), '--mid': mix(l.board, '#ffffff', 0.86), '--shade': [1, 3, 5].map((i) => parseInt(mix(l.board, '#02181e', 0.55).slice(i, i + 2), 16)).join(' ') };
}
/** What only the page shows: short facts and distances. */
export function stayPage(config) {
  const s = config?.stay || {};
  return {
    facts: list(s.facts).filter((x) => x?.t && x?.d).slice(0, 12).map((x) => ({ t: text(x.t, 40), d: text(x.d, 120) })),
    far: list(s.far).map((x) => ({ t: text(x?.t, 40), km: Number(x?.km) })).filter((x) => x.t && x.km >= 0 && x.km <= 500).sort((a, b) => a.km - b.km).slice(0, 8),
  };
}
export const kmText = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km} km`);
/** The months to choose days from: { title, days: [date or null] }, the weeks that are over left out. */
export function months(today, ahead) {
  const out = []; const last = addDays(today, ahead); let m = `${today.slice(0, 7)}-01`;
  while (m <= last) {
    const next = `${addDays(m, 32).slice(0, 7)}-01`; const n = nightsBetween(m, next); const pad = weekday(m);
    const cells = [...Array(pad).fill(null), ...Array.from({ length: n }, (_, i) => addDays(m, i))];
    out.push({ title: monthText(m), days: cells.slice(m <= today ? Math.floor((pad + nightsBetween(m, today)) / 7) * 7 : 0) });
    m = next;
  }
  return out;
}

/** Where the hotel is, on a map: its own Google link, or a search for the address. */
export const hotelAddress = (config) => [config?.address, config?.city && !String(config.address || '').toLowerCase().includes(String(config.city).toLowerCase()) ? config.city : ''].filter(Boolean).join(', ');
export const hotelMap = (config) => (/^https:\/\//.test(config?.stay?.map || '') ? config.stay.map : hotelAddress(config) ? mapLink(`${config.businessName || ''} ${hotelAddress(config)}`) : '');
export const stayUpi = ({ upi, name, amount, no }) => (amount > 0 ? buildUpiLink({ upi, payeeName: String(name || '').slice(0, 40), amount, note: `Stay ${no}` }) || '' : '');

// ── WhatsApp texts, sent with one tap by the hotel ───────────────────────────
const lines = (...a) => a.filter(Boolean).join('\n');
export const stayLink = (token, origin = 'https://www.pocketlink.store') => `${origin}/stay/${token}`;
export function stayMessage(kind, b, { hotel, rules, address = '', map = '' }) {
  const link = stayLink(b.token); const hi = `Hello ${firstName(b.name)},`; const what = roomsText(b.rooms).toLowerCase();
  if (kind === 'booked') {
    return lines(hi, `Your booking at ${hotel} is confirmed: ${what}, ${dayText(b.from)} to ${dayText(b.to)} (${many(nightsBetween(b.from, b.to), 'night')}).`,
      `Come after ${rules.inAt} with an ID for every adult.`, b.bill.due > 0 && `Paid ${formatINR(b.bill.paid)}, to pay at the hotel ${formatINR(b.bill.due)}.`, address && `Address: ${address}`, map, `Your booking: ${link}`);
  }
  if (kind === 'room') return lines(hi, `Welcome to ${hotel}. This is your room page: order food, ask for towels or cleaning, and see your bill.`, link);
  if (kind === 'pay') return lines(hi, `${formatINR(b.advDue && !b.bill.paid ? b.advDue : b.bill.due)} is to be paid for your stay at ${hotel} (${what}, ${dayText(b.from)}). You can pay here:`, link);
  if (kind === 'bill' && b.bills?.length > 1) return lines(hi, `Thank you for staying at ${hotel}. Your ${b.bills.length} bills: ${b.bills.map((x) => `Bill ${x.no}, ${formatINR(x.total)}`).join('; ')}.`, link, 'We would be happy if you give us your stars there.');
  if (kind === 'bill') return lines(hi, `Thank you for staying at ${hotel}. Your bill of ${formatINR(b.bill.total)}:`, link, 'We would be happy if you give us your stars there.');
  if (kind === 'cancelled') return lines(hi, `Your booking ${b.no} at ${hotel} is cancelled.`, b.bill.back > 0 && `We give you back ${formatINR(b.bill.back)}.`);
  return lines(hi, link);
}
