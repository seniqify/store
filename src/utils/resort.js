// A lodge with services, or a resort: housekeeping, spa, activities, and bills in
// parts. What the guest's page, the front desk and the staff's phones share, on
// top of utils/stay.js. The database (supabase/resort-forward.sql: stay_more,
// stay_lines, stay_left, stay_settle) reads the settings in the same way and has
// the last word on what is free and what it costs.
import { formatINR } from './currency.js';
import { addDays, dayNear, dayText, firstName, lineText, many, nightsBetween, people, stayRules, tmText } from './stay.js';

const list = (v) => (Array.isArray(v) ? v : []);
const num = (v, lo, hi, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const sum = (l, f) => l.reduce((a, x) => a + Number(f(x)), 0);
const two = (n) => Math.round(n * 100) / 100;

// ── The settings ─────────────────────────────────────────────────────────────
/** What housekeeping does when the owner has written no list: the requests every hotel had before. */
export const HOUSE_START = [['clean', 'Clean my room'], ['towels', 'Fresh towels'], ['blanket', 'Extra blanket'], ['water', 'Drinking water'], ['hot', 'Hot water is not coming'], ['bags', 'Help with bags']].map(([id, t]) => ({ id, t, price: 0 }));
export const HOUSE_PAID = [['Laundry, one bag', 150], ['Ironing, 5 clothes', 100], ['Room heater, one night', 200]];
export const SPA_IDEAS = [['Full body massage', 60], ['Head and shoulder massage', 30], ['Foot massage', 30], ['Steam bath', 30]];
export const ACT_IDEAS = ['Boat ride', 'Bonfire', 'Morning walk', 'Swimming pool', 'Horse ride', 'Cycle ride'];
export const STOP_WHY = ['Rain', 'Strong wind', 'Staff not here', 'Repair'];

/** 'lodge': rooms and services, no restaurant. Everything else is a 'resort'. */
export const placeKind = (config) => (config?.stay?.kind === 'lodge' ? 'lodge' : 'resort');

/** config.stay.house | spa | act, cleaned as stay_more does it; `photo` and `about` are only for the pages. */
export function serviceRules(config = {}) {
  const s = config?.stay && typeof config.stay === 'object' ? config.stay : {};
  const items = (l, f) => list(l).slice(0, 40).filter((x) => x && typeof x === 'object' && x.id && String(x.t ?? '').trim()).map((x) => ({ id: String(x.id), t: text(x.t, 60), ...f(x) }));
  const show = (x) => ({ on: x.on !== false, photo: typeof x.photo === 'string' ? x.photo : '', about: text(x.about, 160) });
  const lodge = placeKind(config) === 'lodge';
  const sp = s.spa && typeof s.spa === 'object' ? s.spa : {}; const ac = s.act && typeof s.act === 'object' ? s.act : {};
  const from = num(sp.from, 0, 1380, 600); const l1 = num(sp.l1, 0, 1440, 0);
  const gst = num(s.sgst, 0, 18, 0);
  return {
    kind: lodge ? 'lodge' : 'resort',
    house: Array.isArray(s.house) ? items(s.house, (x) => ({ price: num(x.price, 0, 100000, 0) })) : HOUSE_START.map((x) => ({ ...x })),
    spa: !lodge && sp.on === true ? { from, to: Math.max(from + 30, num(sp.to, 30, 1440, 1140)), l1, l2: Math.max(l1, num(sp.l2, 0, 1440, 0)), items: items(sp.items, (x) => ({ price: num(x.price, 0, 200000, 0), mins: num(x.mins, 10, 300, 30), ...show(x) })) } : null,
    act: !lodge && ac.on === true ? { items: items(ac.items, (x) => ({ price: num(x.price, 0, 200000, 0), seats: num(x.seats, 1, 500, 10), times: [...new Set(list(x.times).filter((m) => Number.isInteger(m) && m >= 0 && m < 1440))].slice(0, 24).sort((a, b) => a - b), ...show(x) })) } : null,
    gst: typeof s.sgst === 'number' && [0, 5, 12, 18].includes(gst) ? gst : stayRules(config).gst,
  };
}
/** The database's own list, with the photos and words of the page. */
export function withPhotos(more, config) {
  const own = serviceRules(config || {});
  const add = (part) => (more?.[part] ? { ...more[part], items: more[part].items.map((x) => ({ photo: '', about: '', ...own[part]?.items.find((y) => y.id === x.id), ...x })) } : null);
  return more ? { ...more, spa: add('spa'), act: add('act') } : own;
}
/** What the room page has, in words: 'food, spa, activities, housekeeping and your bill'. */
export function roomPageWords(more, config) {
  const on = (p) => (more?.[p]?.items || []).some((x) => x.on !== false);
  const food = more?.kind !== 'lodge' && config?.stay?.food !== false && list(config?.products).some((p) => p?.name && p.inStock !== false);
  return `${[food && 'food', on('spa') && 'spa', on('act') && 'activities', 'housekeeping'].filter(Boolean).join(', ')} and your bill`;
}
/** What is wrong with these settings, in words, or '' when they can be saved. */
export function serviceProblem(stay) {
  const name = (x) => String(x?.t ?? '').trim(); const lodge = stay.kind === 'lodge';
  if (list(stay.house).some((x) => !name(x))) return 'Give every housekeeping service a name.';
  if (!lodge && stay.spa?.on) {
    const l = list(stay.spa.items);
    if (!l.length) return 'Add your first treatment, or switch the spa off.';
    if (l.some((x) => !name(x))) return 'Give every treatment a name.';
    const free = l.find((x) => !(Number(x.price) > 0)); if (free) return `Write the price of ${name(free)}.`;
  }
  if (!lodge && stay.act?.on) {
    const l = list(stay.act.items);
    if (!l.length) return 'Add your first activity, or switch activities off.';
    if (l.some((x) => !name(x))) return 'Give every activity a name.';
    const idle = l.find((x) => !list(x.times).length); if (idle) return `When does ${name(idle)} take place? Add a time.`;
  }
  return '';
}
/** What is saved: names without spaces around them, whole numbers, times in order. */
export function cleanServices(draft) {
  const whole = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
  const clean = (l) => list(l).map((x) => ({ ...x, t: String(x.t || '').trim(), price: whole(x.price), ...(x.times ? { times: [...x.times].sort((a, b) => a - b) } : {}), ...('seats' in x ? { seats: Math.max(1, whole(x.seats)) } : {}) }));
  return { ...(draft.house ? { house: clean(draft.house) } : {}), ...(draft.spa ? { spa: { ...draft.spa, items: clean(draft.spa.items) } } : {}), ...(draft.act ? { act: { ...draft.act, items: clean(draft.act.items) } } : {}) };
}
/** Half hours of a day, to choose from: [600, '10:00 am'] */
export const halfHours = (from = 0, to = 1410) => Array.from({ length: Math.floor((to - from) / 30) + 1 }, (_, i) => from + i * 30).map((m) => [m, tmText(m)]);

// ── The parts of a bill ──────────────────────────────────────────────────────
export const PARTS = ['room', 'food', 'serv', 'bar'];
export const PART = { room: 'Room', food: 'Restaurant', serv: 'Services', bar: 'Bar' };
export const partNames = (bill) => PARTS.filter((p) => bill.parts.includes(p)).map((p) => PART[p]).join(', ');
const tax = (l) => two(l.amt - l.amt / (1 + (l.g || 0) / 100));

/** The bill that already has the room on it, or null: then nights, dates and people are fixed. */
export const roomBilled = (b) => (b.bills || []).find((x) => x.lines.some((l) => ['room', 'bed', 'bf'].includes(l.k)))?.no ?? null;

/** Leaving early: what is left to bill when only the nights they slept here count (at least one). */
export function cutLeft(b, today) {
  const to = today > addDays(b.from, 1) ? today : addDays(b.from, 1);
  if (to >= b.to || roomBilled(b) !== null) return null;
  const was = nightsBetween(b.from, b.to); const n = nightsBetween(b.from, to);
  const lines = b.left.map((l) => {
    if (l.k === 'room') { const mine = b.nights.filter((x) => x[0] === l.r && x[1] < to); const x = { ...l, n: mine.length, amt: sum(mine, (y) => y[2]) }; return { ...x, tax: tax(x) }; }
    if (l.k === 'bed' || l.k === 'bf') { const x = { ...l, n, amt: (l.amt / was) * n }; return { ...x, tax: tax(x) }; }
    return l;
  }).filter((l) => l.k !== 'room' || l.n > 0);
  return { lines, to, n };
}

/** In a few words what is in this part: the nights, or the first names. */
function partWords(id, lines) {
  if (id === 'room') { const n = Math.max(0, ...lines.filter((l) => l.k === 'room').map((l) => l.n)); if (n) return many(n, 'night'); }
  const names = [...new Set(lines.filter((l) => !['gst', 'tip', 'round'].includes(l.k)).map((l) => (l.k === 'bf' ? 'Breakfast' : l.t || lineText(l))))];
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
}
/** The boxes to tick: { id, name, sum, sub, lines, on: numbers of the bills that have this part }. */
export function billParts(b, { kind = 'resort', lines = b.left } = {}) {
  return PARTS.map((id) => {
    const mine = lines.filter((l) => l.p === id);
    return { id, name: `${PART[id]} bill`, lines: mine, sum: two(sum(mine, (l) => l.amt)), sub: partWords(id, mine), on: (b.bills || []).filter((x) => x.parts.includes(id)).map((x) => x.no) };
  }).filter((p) => p.sum || p.on.length || kind !== 'lodge' || p.id === 'room' || p.id === 'serv');
}
/** The number of the bill a line is already on, or null. */
export const billOf = (b, key) => (b.bills || []).find((x) => (x.lines || []).some((l) => l.key === key))?.no || null;
/** Spa and activities that are booked but not over yet: ask before the guest goes. */
export const stillBooked = (b) => (b.serv || []).filter((x) => x.st === 'ok' && !x.past).map((x) => ({ ...x, bill: billOf(b, `s${x.id}`) }));
/** What is open on the bills: { due, back, open: not on a bill yet }. */
export function billMoney(b) {
  const bills = b.bills || [];
  return { due: two(sum(bills, (x) => Math.max(0, x.due))), over: bills.find((x) => x.due < 0) || null, open: two(sum(b.left || [], (l) => l.amt)), pool: Number(b.pool) || 0 };
}

const GROUP = [
  ['Room', (l) => l.p === 'room'], ['Restaurant', (l) => l.p === 'food'], ['Bar', (l) => l.p === 'bar'],
  ['Spa', (l) => l.k === 'spa'], ['Activities', (l) => l.k === 'act'], ['House services', (l) => l.k === 'house'], ['Other services', () => true],
];
/** The same dish ordered twice is one line; so are the GST and the rounding of several orders. */
function merged(lines) {
  const by = new Map();
  for (const l of lines) {
    const key = l.k === 'dish' && !l.off ? `d|${l.t}|${l.each}|${l.table || ''}` : ['gst', 'round', 'tip'].includes(l.k) ? `${l.k}|${l.g}` : l.key + (l.off ? '|off' : '');
    const was = by.get(key);
    by.set(key, was ? { ...was, amt: two(was.amt + Number(l.amt)), tax: two((was.tax || 0) + (l.tax || 0)), ...(l.n === undefined ? {} : { n: was.n + l.n }) } : { ...l, amt: Number(l.amt) });
  }
  return [...by.values()].filter((l) => l.amt || l.k === 'bf');
}
const LAST = { tip: 1, gst: 2, round: 3 };
/** The lines of a bill, group by group: [{ name, sum, lines }]. */
export function billGroups(lines) {
  const left = [...lines]; const out = [];
  for (const [name, is] of GROUP) {
    const mine = []; for (let i = 0; i < left.length;) { if (is(left[i])) mine.push(...left.splice(i, 1)); else i += 1; }
    const l = merged(mine).sort((a, b) => (LAST[a.k] || 0) - (LAST[b.k] || 0));
    if (l.length) out.push({ name, sum: two(sum(l, (x) => x.amt)), lines: l });
  }
  return out;
}
/** One line in words. Taken back after it was on a bill: it comes with a minus. */
export function billLine(l) {
  const w = l.k === 'dish' ? `${l.t}${Math.abs(l.n) === 1 && l.off ? '' : ` x ${Math.abs(l.n)}`}${l.table ? `, table ${l.table}` : ''}`
    : l.k === 'gst' ? `GST ${Number(l.g)}%` : l.k === 'tip' ? 'Tip' : l.k === 'round' ? 'Rounded'
      : l.k === 'room' && l.n < 1 ? `Room ${l.r}` : l.k === 'room' || l.k === 'bed' || l.k === 'bf' ? lineText({ ...l, n: Math.max(1, Math.abs(l.n)) }) : lineText(l);
  return l.off ? `Taken back: ${w}` : w;
}
/** The GST of a bill, rate by rate: [{ g, base, tax, half }], for the company's books. */
export function billTax(lines) {
  const by = new Map();
  for (const l of lines) if (l.tax) by.set(Number(l.g), (by.get(Number(l.g)) || 0) + Number(l.tax));
  return [...by].filter(([g, t]) => g > 0 && Math.abs(t) >= 0.005).sort((a, b) => a[0] - b[0]).map(([g, t]) => ({ g, tax: two(t), half: two(t / 2), base: two((t * 100) / g) }));
}
export const billNo = (b, x) => `${b.no}-${x.no}`;

// ── Housekeeping ─────────────────────────────────────────────────────────────
/** All the work of today as cards: { todo, doing, done }. Given to somebody counts as being done. */
export function houseBoard(house, today, who = '') {
  const cards = [
    ...list(house?.rooms).map((r) => ({ key: `c${r.room}`, what: 'clean', room: r.room, t: 'Clean after check-out', who: r.who || '', go: r.go, at: r.at, amt: 0,
      sub: r.next ? `${r.next.name} comes ${r.next.from <= today ? r.next.eta?.toLowerCase() || 'today' : dayNear(r.next.from, today).replace(/^T/, 't')}` : 'Nobody is waiting for it', soon: Boolean(r.next && r.next.from <= today) })),
    ...list(house?.asks).map((a) => ({ key: `a${a.b}${a.k}`, what: 'ask', b: a.b, k: a.k, room: a.room, t: a.t, who: a.who || '', go: a.go, at: a.at, done: a.done, amt: Number(a.amt) || 0, sub: a.name, soon: true })),
    ...list(house?.jobs).map((j) => ({ key: `j${j.id}`, what: 'job', id: j.id, room: j.room, t: j.t, who: j.who || '', go: j.go, at: j.at, done: j.done, amt: 0, sub: '' })),
  ].filter((c) => !who || c.who === who || (!c.who && !c.done));
  const by = (f) => cards.filter(f); const age = (a, b) => String(a.at).localeCompare(String(b.at));
  return {
    todo: by((c) => !c.done && !c.who && !c.go).sort((a, b) => Number(b.what === 'ask') - Number(a.what === 'ask') || Number(b.soon) - Number(a.soon) || age(a, b)),
    doing: by((c) => !c.done && (c.who || c.go)).sort(age),
    done: by((c) => c.done).sort((a, b) => String(b.done).localeCompare(String(a.done))),
  };
}
/** What stay_team_do needs to find this card again. */
export const cardArgs = (c) => (c.what === 'clean' ? { what: 'clean', room: c.room } : c.what === 'ask' ? { what: 'ask', b: c.b, k: String(c.k) } : { what: 'job', id: c.id });
/** How a request goes, for the guest: [words, still open] */
export function askState(a) {
  if (a.done) return ['Done', false];
  if (a.who) return [a.go && a.amt ? `${a.who} has it` : `${a.who} is coming`, true];
  return ['Asked', true];
}

// ── Spa ──────────────────────────────────────────────────────────────────────
/** The people of the spa; when nobody is written down, one treatment at a time. */
export const spaPeople = (staff, serv = [], day = '') => {
  const l = list(staff).filter((x) => x.role === 'spa'); const names = new Set(l.map((x) => x.name));
  // Somebody who left, or the time before the first name was written, still has a column that day.
  const more = [...new Set(serv.filter((s) => s.k === 'spa' && s.d === day && s.st !== 'no').map((s) => s.who))].filter((n) => !names.has(n));
  return [...l, ...more.map((name) => ({ name, sex: null, gone: l.length > 0 })), ...(l.length || more.includes('') ? [] : [{ name: '', sex: null }])];
};
/** Who can do it then: a name, '' (nobody is written down), or null. The same rule as stay_spa_who. */
export function spaWho({ spa, staff, serv, day, today, min }, start, mins, { who = null, sex = null, late = 60 } = {}) {
  if (start < spa.from || start + mins > spa.to || (start < spa.l2 && start + mins > spa.l1) || (day === today && start <= min - late)) return null;
  const mine = serv.filter((s) => s.k === 'spa' && s.d === day && s.st !== 'no');
  const all = list(staff).filter((x) => x.role === 'spa'); const load = (n) => mine.filter((s) => s.who === n).length;
  return (all.length ? all : [{ name: '', sex: null }]).filter((x) => (!sex || x.sex === sex) && (who === null || x.name === who) && !mine.some((s) => s.who === x.name && s.s < start + mins && start < s.s + s.mins))
    .sort((a, b) => load(a.name) - load(b.name))[0]?.name ?? null;
}
export const spaTimes = (spa, mins) => { const out = []; for (let s = spa.from; s + mins <= spa.to; s += 30) if (!(s < spa.l2 && s + mins > spa.l1)) out.push(s); return out; };

// ── Activities ───────────────────────────────────────────────────────────────
export const seatsOf = (serv, item, day, start) => serv.filter((s) => s.k === 'act' && s.item === item && s.d === day && s.s === start && s.st !== 'no');
export const seatsLeft = (serv, item, day, start) => Math.max(0, item.seats - sum(seatsOf(serv, item.id, day, start), (s) => s.n));

// ── Today's earnings, and what a guest booked ────────────────────────────────
export function earnRows(earn, kind) {
  const names = { room: 'Rooms', food: 'Restaurant', bar: 'Bar', spa: 'Spa', act: 'Activities', house: 'House services' };
  const rows = Object.entries(names).map(([k, t]) => ({ k, t, v: Number(earn?.[k]) || 0 })).filter((r) => r.v || r.k === 'room' || (r.k === 'food' && kind !== 'lodge'));
  return { rows, sum: sum(rows, (r) => r.v), top: Math.max(1, ...rows.map((r) => r.v)) };
}
/** What this guest booked and asked for: [{ key, t, sub, word, live, off: how to take it back }]. */
export function myList(b) {
  const serv = (b.serv || []).filter((s) => s.st !== 'no' || (s.why && s.why !== 'You cancelled it')).map((s) => ({
    key: `s${s.id}`, t: s.k === 'act' && s.n > 1 ? `${s.t}, ${people(s.n)}` : s.t, sub: s.st === 'no' ? `${dayNear(s.d, b.today)}, ${tmText(s.s)}. ${s.why}` : `${dayNear(s.d, b.today)}, ${tmText(s.s)}${s.who ? `, with ${s.who}` : ''}`,
    word: s.st === 'no' ? 'Cancelled' : s.st === 'done' || s.past ? 'Done' : 'Booked', live: s.st === 'ok' && !s.past, stop: s.st === 'no', at: `${s.d}${String(s.s).padStart(4, '0')}`,
    off: b.st === 'in' && s.st === 'ok' && !s.past && !billOf(b, `s${s.id}`) ? ['unbook', { id: s.id }] : null,
  }));
  const asks = (b.asks || []).map((a) => { const [word, live] = askState(a); return { key: `a${a.k}`, t: a.t, sub: a.amt ? `Housekeeping, ${formatINR(a.amt)}` : 'Housekeeping', word, live, at: `${String(a.at).slice(0, 10)}`, off: live && !a.go && b.st === 'in' && !billOf(b, `a${a.k}`) ? ['unask', { k: a.k }] : null }; });
  return [...serv, ...asks].sort((a, c) => Number(c.live) - Number(a.live) || (a.live ? a.at.localeCompare(c.at) : c.at.localeCompare(a.at)));
}
export const servWords = (s, today) => `${s.t}${s.k === 'act' ? `, ${people(s.n)}` : ''}, ${dayNear(s.d, today).toLowerCase() === 'today' ? 'today' : dayText(s.d)} ${tmText(s.s)}`;

// ── The staff ────────────────────────────────────────────────────────────────
export const ROLES = { desk: 'Front desk', house: 'Housekeeping', spa: 'Spa', act: 'Activities' };
export const ROLE_DOES = { desk: 'Rooms, guests, bills', house: 'Cleaning, towels, laundry', spa: 'Treatments and their times', act: 'Seats and names' };
/** The screens a person opens on their own phone. */
export const roleTabs = (role, more) => ({ desk: ['desk', 'rooms', 'roomcal', 'guests', 'house', ...(more?.spa ? ['spa'] : []), ...(more?.act ? ['act'] : [])], house: ['house'], spa: ['spa'], act: ['act'] })[role] || [];

/** What this person's phone rings for: { all: a key for every piece of work, waiting: a guest waits and nobody has it }. */
export function workFor(team) {
  const { role, name } = team.who || {}; const mine = (w) => !w || w === name;
  if (role === 'house') {
    const asks = list(team.house?.asks).filter((a) => !a.done && mine(a.who));
    return { all: [...asks.map((a) => `a${a.b}${a.k}${a.who || ''}`), ...list(team.house?.jobs).filter((j) => !j.done && mine(j.who)).map((j) => `j${j.id}${j.who || ''}`), ...list(team.house?.rooms).filter((r) => mine(r.who)).map((r) => `c${r.room}${r.at}${r.who || ''}`)], waiting: asks.some((a) => !a.who && !a.go) };
  }
  if (role === 'spa' || role === 'act') return { all: list(team.serv).filter((s) => s.k === role && s.st === 'ok' && (role === 'act' || mine(s.who))).map((s) => `s${s.id}`), waiting: false };
  return { all: [], waiting: false };
}

// ── WhatsApp, one bill ───────────────────────────────────────────────────────
export function billText(b, x, { hotel, link }) {
  return [`Hello ${firstName(b.name)},`, `Bill ${x.no} of your stay at ${hotel} (${partNames(x).toLowerCase()}): ${formatINR(x.total)}${x.due > 0 ? `, ${formatINR(x.due)} to pay` : ', paid'}.`, `${link}?bill=${x.no}`].join('\n');
}
