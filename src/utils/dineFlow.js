// The waiter's check, one kitchen card per dish, and one paper slip per dish
// (24 December 2026; the founder's test page RQJ1iSKmzp6FRH4EV3LaeJ is the
// approved behaviour). PURE helpers shared by the guest's page, the waiter's
// page, the kitchen screen and Manage › Tables. The rules live in the database:
// supabase/waiter-check-forward.sql.
import { minutesSince, placeName } from './dine.js';
import { cleanAsks } from './menuText.js';

// ── Words ────────────────────────────────────────────────────────────────────
/** One dish on a staff screen. */
export const LINE_LOOK = {
  new:     { label: 'In the kitchen', chip: 'bg-blue-50 text-blue-700 border-blue-200' },
  cooking: { label: 'Cooking',        chip: 'bg-amber-50 text-amber-800 border-amber-300' },
  ready:   { label: 'Ready',          chip: 'bg-violet-50 text-violet-800 border-violet-300' },
  served:  { label: 'Served',         chip: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
};
// Reasons are taps, never typing. The guest reads them in their own language
// (whyKey below), and the owner finds them in the list of changes.
export const TAKE_OFF     = ['Sold out', 'Pressed by mistake', 'Guest does not want it'];
export const CANCEL_ORDER = ['Guest changed their mind', 'Nobody at this table', 'Kitchen is closed'];
export const CANCEL_DISH  = ['Pressed by mistake', 'Guest does not want it', 'Wrong table'];
export const ALLOW        = ['Guest not happy', 'Our mistake', 'Took too long'];

/** Which of the guest page's reason words fits (TEXT.why), or '' when only staff need it. */
export function whyKey(why) {
  return { soldout: 'soldout', 'Sold out': 'soldout', cant: 'cant', 'Pressed by mistake': 'mistake', 'Guest does not want it': 'nowant', 'Guest asked': 'asked', 'Kitchen is closed': 'closed' }[why] || '';
}
/** The same for staff, in English. */
export function whyWords(why) {
  return { soldout: 'sold out for today', cant: 'the kitchen can’t make it', guest: 'the guest cancelled it' }[why] || String(why || '');
}

export const plural = (n, one, many = `${one}es`) => `${n} ${n === 1 ? one : many}`;

// ── Who has to act ───────────────────────────────────────────────────────────
/** Waiting for a person: not one that goes to the kitchen by itself in a minute. */
export const needsCheck = (r) => r?.status === 'held' && r.autoSec == null;
/** After cooking has started only the owner may cancel or allow a change. */
export const ownerOnly = (line) => line?.st !== 'new';

/** Everything on the floor that waits for somebody, the most urgent kind first, oldest first. */
export function floorAlerts(tables = []) {
  const out = [];
  for (const t of tables) {
    const open = t.session?.status === 'open';
    for (const r of t.session?.rounds || []) {
      if (open && needsCheck(r)) out.push({ key: `held-${r.id}`, kind: 'held', rank: 3, table: t, round: r, at: r.createdAt });
      if (!open) continue;
      for (const l of r.items || []) if (l.ask && ['new', 'cooking', 'ready'].includes(r.status)) out.push({ key: `ask-${r.id}-${l.lid}`, kind: 'ask', rank: 0, table: t, round: r, line: l, at: l.ask.at });
      for (const g of r.gone || []) if (g.told === false) out.push({ key: `cant-${r.id}-${g.lid}`, kind: 'cant', rank: 1, table: t, round: r, line: g, at: g.at });
    }
    if (t.waiterCalledAt) out.push({ key: `waiter-${t.id}`, kind: 'waiter', rank: 2, table: t, at: t.waiterCalledAt });
    if (t.billAskedAt && t.session?.status !== 'paid') out.push({ key: `bill-${t.id}`, kind: 'bill', rank: 2, table: t, at: t.billAskedAt });
  }
  return out.sort((a, b) => a.rank - b.rank || String(a.at).localeCompare(String(b.at)));
}

/** Dishes to carry out now, by table: [{ table, dishes: [{ round, line }], more }]. */
export function readyTables(tables = []) {
  const out = [];
  for (const t of tables) {
    const rounds = (t.session?.rounds || []).filter((r) => ['new', 'cooking', 'ready'].includes(r.status));
    const dishes = rounds.flatMap((r) => r.items.filter((l) => l.st === 'ready').map((line) => ({ round: r, line })));
    if (dishes.length) out.push({ table: t, dishes, more: rounds.flatMap((r) => r.items).filter((l) => l.st === 'new' || l.st === 'cooking').length });
  }
  const since = (x) => x.dishes.map((d) => String(d.line.at || '')).sort()[0];
  return out.sort((a, b) => since(a).localeCompare(since(b)));
}

/** What rings on the waiter's phone: every waiting thing and every ready dish. */
export function floorKeys(tables = []) {
  return {
    waiting: floorAlerts(tables).filter((a) => a.kind !== 'ask' || !ownerOnly(a.line)).map((a) => a.key),
    ready: readyTables(tables).flatMap((x) => x.dishes.map((d) => `ready-${d.round.id}-${d.line.lid}`)),
  };
}

// ── Checking an order ────────────────────────────────────────────────────────
/** The waiter's working copy of an order, before it is sent. */
export function draftOf(round) {
  return {
    rev: round.rev, note: round.note || '', added: [],
    lines: (round.items || []).map((l) => ({ ...l, asks: cleanAsks(l.asks), was: l.qty, wasAsks: cleanAsks(l.asks), why: '' })),
  };
}
export const draftKept = (d) => [...d.lines.filter((l) => !l.why), ...d.added];
export const draftTotal = (d) => draftKept(d).reduce((a, l) => a + l.qty * (Number(l.price) || 0), 0);

/** What dine_check receives: only the differences. */
/** Two people open the same order: what the slower one is told when it is gone. '' while it still waits. */
export function takenOver(tables, id) {
  if (!id) return '';
  for (const t of tables) {
    const r = (t.session?.rounds || []).find((x) => x.id === id);
    if (!r) continue;
    if (r.status === 'held') return '';
    return r.status === 'cancelled' ? `${placeName(t)}: this order was cancelled.` : `${r.checkedBy || 'Somebody else'} already sent ${placeName(t)}’s order to the kitchen.`;
  }
  return 'This order was cancelled.';
}

export function draftChanges(d) {
  const out = [];
  for (const l of d.lines) {
    if (l.why) { out.push({ lid: l.lid, why: l.why }); continue; }
    const c = { lid: l.lid };
    if (l.qty !== l.was) c.qty = l.qty;
    if (l.asks.join() !== l.wasAsks.join()) c.asks = l.asks;
    if (Object.keys(c).length > 1) out.push(c);
  }
  for (const l of d.added) {
    out.push({ id: l.id, qty: l.qty, ...(l.variant ? { variant: l.variant } : {}), ...(l.extras?.length ? { extras: l.extras } : {}), ...(l.asks?.length ? { asks: l.asks } : {}) });
  }
  return out;
}

// ── The guest's page ─────────────────────────────────────────────────────────
/** What the restaurant changed in an order before the kitchen got it, or took off later. */
export function guestChanges(round) {
  if (!round?.sentAt) return [];
  const out = [];
  for (const g of round.gone || []) if (!g.mine) out.push({ kind: 'off', line: g, why: whyKey(g.why) });
  for (const l of round.items || []) {
    if (l.added) out.push({ kind: 'add', line: l });
    else if (l.qty !== l.q0) out.push({ kind: 'qty', line: l });
  }
  return out;
}

/**
 * Where an order is, from its dishes: 'held', 'new', 'cooking', 'ready' (a dish
 * is on its way), 'served', 'cancelled', or 'empty' when nothing is left in it.
 * Once a dish has come, the rest counts as being cooked: it never goes back.
 */
export function guestStage(round) {
  if (!round || round.status === 'cancelled') return 'cancelled';
  if (round.status === 'held') return 'held';
  const st = (round.items || []).map((l) => l.st);
  if (!st.length) return 'empty';
  if (st.every((s) => s === 'served')) return 'served';
  if (st.includes('ready')) return 'ready';
  return st.includes('cooking') || st.includes('served') ? 'cooking' : 'new';
}

/** An order's dishes as cart lines again, to change them: "Half, Boneless" goes back to its choices. */
export function cartFromRound(round, products = []) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  return (round?.items || []).map((i) => {
    const p = byId.get(String(i.productId));
    let rest = String(i.variant || '');
    const eat = (options) => {
      const hit = (options || []).filter((o) => o?.name && (rest === o.name || rest.startsWith(`${o.name}, `)))
        .sort((a, b) => b.name.length - a.name.length)[0];
      if (!hit) return '';
      rest = rest.slice(hit.name.length + 2);
      return hit.name;
    };
    const variant = eat(p?.variants?.options);
    const extras = (p?.variantExtras || []).map((g) => eat(g?.options)).filter(Boolean);
    return { id: p?.id ?? i.productId, name: i.name, price: Number(i.price) || 0, qty: i.qty, variant, extras, asks: cleanAsks(i.asks), foodType: i.foodType || p?.foodType || '' };
  });
}

/** Seconds as 0:45. */
export const mmss = (sec) => { const s = Math.max(0, Math.round(Number(sec) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ── Sold out for today ───────────────────────────────────────────────────────
/** The menu with today's sold-out dishes marked, so every screen treats them as not available. */
export function withOff(products = [], off = []) {
  if (!off?.length) return products;
  const gone = new Set(off.map(String));
  return products.map((p) => (p && gone.has(String(p.id)) ? { ...p, inStock: false } : p));
}

// ── The kitchen: one card per dish ───────────────────────────────────────────
/** A dish waits this long in the kitchen before its card turns red. */
export const LATE_MIN = 15;
export const KITCHEN_NEXT = { new: 'cooking', cooking: 'ready', ready: 'served' };

/** The button on a card, in the words of who takes the dish. */
export function kitchenButton(card) {
  if (card.stage === 'new') return 'Start';
  if (card.stage === 'cooking') return 'Ready';
  if (card.kind === 'table') return 'Waiter took it';
  return card.takeaway ? 'Given to the counter' : 'Given to the delivery boy';
}

/**
 * Which part of the kitchen cooks a dish: its menu category decides (Manage ›
 * Tables › Settings). A category nobody placed goes to the first part, so no
 * dish is ever on nobody's screen.
 */
export function partFinder(products = [], parts = []) {
  const byCat = new Map(parts.flatMap((p) => (p.cats || []).map((c) => [String(c), p.id])));
  const rest = parts[0]?.id || '';
  const byId = new Map(); const byName = new Map();
  for (const p of products) {
    const part = byCat.get(String(p?.category)) || rest;
    byId.set(String(p?.id), part);
    if (!byName.has(p?.name)) byName.set(p?.name, part);
  }
  return (line) => byId.get(String(line.productId)) ?? byName.get(line.name) ?? rest;
}

/** Every category in exactly one part: a category nobody placed belongs to the first. */
export function placeCats(parts, categories) {
  const ids = categories.map((c) => String(c.id));
  const taken = new Set(parts.flatMap((p) => p.cats.map(String)));
  return parts.map((p, i) => ({ ...p, cats: ids.filter((id) => p.cats.map(String).includes(id) || (i === 0 && !taken.has(id))) }));
}

/**
 * dine_kitchen as cards: { cards, stops, waiting }. Table orders and online
 * orders together, oldest first. A stop is a dish somebody called off after the
 * kitchen had it: it stays until the kitchen has read it.
 */
export function kitchenCards(data, { products = [], now = Date.now() } = {}) {
  const partOf = partFinder(products, data?.parts || []);
  const types = new Map(products.map((p) => [String(p?.id), p?.foodType || ''])); const byName = new Map(products.map((p) => [p?.name, p?.foodType || '']));
  const cards = []; const stops = [];
  const base = (line) => ({
    qty: Number(line.qty) || 0, name: line.name, variant: line.variant || '', asks: cleanAsks(line.asks),
    foodType: line.foodType || types.get(String(line.productId)) || byName.get(line.name) || '', part: partOf(line),
  });
  for (const r of data?.rounds || []) {
    const common = { kind: 'table', id: r.id, place: placeName(r.table, r.kind), kot: r.kot, by: r.checkedBy || '', at: r.sentAt || r.createdAt };
    for (const l of r.items || []) {
      if (!KITCHEN_NEXT[l.st]) continue;
      cards.push({ ...common, ...base(l), key: `r-${r.id}-${l.lid}`, lid: l.lid, stage: l.st, note: r.note || '', no: l.no, of: l.of, was: l.cut || null, asking: Boolean(l.ask) });
    }
    for (const g of r.stops || []) stops.push({ ...common, ...base(g), key: `r-${r.id}-${g.lid}`, lid: g.lid, stage: 'stop', no: g.no, of: g.of, why: g.why || '', at: g.at || common.at });
  }
  for (const o of data?.orders || []) {
    const takeaway = /takeaway|pickup/i.test(String(o.destination || ''));
    const items = (Array.isArray(o.items) ? o.items : []).map((i, n) => ({ ...i, n })).filter((i) => !i.gift);
    items.forEach((i, k) => {
      const stage = o.lines?.[i.n] || o.kitchen || 'new';
      if (!KITCHEN_NEXT[stage]) return;
      cards.push({
        ...base(i), key: `o-${o.id}-${i.n}`, kind: 'online', id: o.id, n: i.n, stage, takeaway,
        place: `${takeaway ? 'Takeaway' : 'Delivery'} · ${o.name || 'Guest'}`, kot: `#${String(o.id).slice(0, 4).toUpperCase()}`,
        no: k + 1, of: items.length, note: o.notes || '', by: '', at: o.createdAt, was: null, asking: false,
      });
    });
  }
  const order = (a, b) => String(a.at).localeCompare(String(b.at)) || String(a.id).localeCompare(String(b.id)) || (a.no || 0) - (b.no || 0);
  return {
    cards: cards.map((c) => { const mins = minutesSince(c.at, now); return { ...c, mins, late: mins >= LATE_MIN && c.stage !== 'ready' }; }).sort(order),
    stops: stops.sort(order),
    waiting: (data?.waiting || []).map((w) => placeName(w.table, w.kind)),
  };
}

/** "KOT 27 · 1 of 3" */
export const kotLine = (c) => `${c.kind === 'table' ? `KOT ${c.kot ?? ''}`.trim() : c.kot} · ${c.no} of ${c.of}`;

// ── Paper slips ──────────────────────────────────────────────────────────────
/**
 * The slips this device still has to print. `done` holds the keys it printed.
 * One slip per dish when it reaches the kitchen; a CHANGED slip when the number
 * goes down, and a CANCEL slip when it is called off, but only for a dish whose
 * slip is already on the rail.
 */
export function slipsToPrint({ cards = [], stops = [] }, done, part = '') {
  const mine = (c) => !part || c.part === part;
  const out = [];
  for (const c of cards) {
    if (!mine(c) || c.stage === 'ready') continue;
    if (!done.has(c.key)) out.push({ ...c, slip: 'new', slipKey: c.key });
    else if (c.was && !done.has(`${c.key}-${c.qty}`)) out.push({ ...c, slip: 'cut', slipKey: `${c.key}-${c.qty}` });
  }
  for (const c of stops) if (mine(c) && done.has(c.key) && !done.has(`${c.key}-x`)) out.push({ ...c, slip: 'cancel', slipKey: `${c.key}-x` });
  return out;
}

/** Keys to remember once slips are printed (a new slip that already says "2" needs no CHANGED slip for 2). */
export const printedKeys = (slips) => slips.flatMap((s) => (s.slip === 'new' && s.was ? [s.slipKey, `${s.key}-${s.qty}`] : [s.slipKey]));
