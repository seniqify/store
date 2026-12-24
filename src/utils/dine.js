// PocketLink Restaurant: tables, table ordering, kitchen and the table bill.
// PURE helpers (no React, no network) shared by the guest's table page, the
// kitchen screen, the bill page and Manage › Tables. The database side is
// supabase/restaurant-forward.sql; prices and totals always come from there.

import { cleanAsks } from './menuText.js';

export const SITE = 'https://www.pocketlink.store';

// ── Table links ──────────────────────────────────────────────────────────────
// A card opens /<shop>/t/<table>-<code>. Only the code matters (8 letters and
// digits, no look-alikes); the table name in front is for people reading it.
const CODE_RE = /^[a-hj-km-np-z2-9]{8}$/;

/** The secret code inside a table link key ("5-k8f2m9xq" -> "k8f2m9xq"), or null. */
export function codeFromKey(key) {
  const last = String(key || '').trim().toLowerCase().split('-').pop();
  return CODE_RE.test(last) ? last : null;
}

/** "Table 5" + "k8f2m9xq" -> "5-k8f2m9xq" (letters and digits of the name only). */
export function tableKey(label, code) {
  const name = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return name ? `${name}-${code}` : String(code || '');
}

export function tableUrl(slug, label, code, origin = SITE) {
  return `${origin}/${slug}/t/${tableKey(label, code)}`;
}

// ── Tables and rooms (2026-12-11: hotels have rooms next to tables) ─────────
/** "Table" or "Room". */
export const placeWord = (kind) => (kind === 'room' ? 'Room' : 'Table');
/** "Table 5", "Room 101". Takes a place ({ label, kind }) or a label and a kind. */
export function placeName(place, kind) {
  if (place && typeof place === 'object') return `${placeWord(place.kind)} ${place.label}`;
  return `${placeWord(kind)} ${place ?? ''}`.trim();
}
/** QR image for a link (the same service the shop poster uses). */
export function qrSrc(url, size = 480) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&qzone=1&color=111827&data=${encodeURIComponent(url)}`;
}

// ── Money ────────────────────────────────────────────────────────────────────
/** ₹ amount the Indian way: ₹1,240 or ₹22.50. */
export function inr(n) {
  const v = Number(n) || 0;
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  return '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

/** CGST and SGST halves of the GST, as printed on a restaurant bill. */
export function gstHalves(gst) {
  const g = Math.round((Number(gst) || 0) * 100);
  const a = Math.floor(g / 2);
  return [a / 100, (g - a) / 100];
}

// ── Phones ───────────────────────────────────────────────────────────────────
/** 10-digit Indian mobile number, or null. Same rule as dine_phone in SQL. */
export function cleanPhone(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

// ── Time ─────────────────────────────────────────────────────────────────────
export function minutesSince(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 60000));
}

export function agoLabel(iso, now = Date.now()) {
  const m = minutesSince(iso, now);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${m % 60} min`;
}

export function clock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase();
}

/**
 * What "Call a waiter" shows a guest: idle, sent (the restaurant was told),
 * again (three quiet minutes: call once more) or coming. "A waiter is coming"
 * only after somebody at the restaurant pressed "On my way".
 */
export function waiterState(data) {
  if (data?.waiterCalled) return (Number(data.waiterCalledSec) || 0) >= 180 ? 'again' : 'sent';
  return data?.waiterComing ? 'coming' : 'idle';
}
/** Words and look of that button, in the guest's language (menuText.js TEXT). */
export function waiterButton(state, t) {
  return {
    on: state === 'sent' || state === 'coming',
    label: { idle: t.callWaiter, sent: t.waiterSent, again: t.waiterAgain, coming: t.waiterOn }[state],
  };
}

// ── Order (round) status ─────────────────────────────────────────────────────
// What a guest and the staff see for each order a table sends.
export const ROUND_LOOK = {
  held:      { label: 'Waiting for a waiter', chip: 'bg-sky-50 text-sky-800 border-sky-200' },
  new:       { label: 'In the kitchen',       chip: 'bg-blue-50 text-blue-700 border-blue-200' },
  cooking:   { label: 'Cooking',              chip: 'bg-amber-50 text-amber-800 border-amber-300' },
  ready:     { label: 'Ready',                chip: 'bg-violet-50 text-violet-800 border-violet-300' },
  served:    { label: 'Served',               chip: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  cancelled: { label: 'Cancelled',            chip: 'bg-gray-100 text-gray-600 border-gray-200 line-through' },
};

const LIVE = new Set(['new', 'cooking', 'ready']);

// ── A table's state on the floor ─────────────────────────────────────────────
// Each look has a word, so colour is never the only signal.
export const TABLE_LOOK = {
  free:    { label: 'Free',               tile: 'bg-white border-gray-200',          pill: 'bg-gray-100 text-gray-700' },
  held:    { label: 'New order: OK it',   tile: 'bg-sky-50 border-sky-300',          pill: 'bg-sky-100 text-sky-900' },
  cooking: { label: 'Food cooking',       tile: 'bg-amber-50 border-amber-300',      pill: 'bg-amber-100 text-amber-900' },
  eating:  { label: 'Eating',             tile: 'bg-emerald-50 border-emerald-300',  pill: 'bg-emerald-100 text-emerald-900' },
  bill:    { label: 'Wants the bill',     tile: 'bg-red-50 border-red-300',          pill: 'bg-red-100 text-red-900' },
  paid:    { label: 'Paid · clear table', tile: 'bg-violet-50 border-violet-300',    pill: 'bg-violet-100 text-violet-900' },
};

/** free | held | cooking | eating | bill | paid, for a board table. */
export function tableState(t) {
  const s = t?.session;
  if (!s) return 'free';
  if (s.status === 'paid') return 'paid';
  const rounds = (s.rounds || []).filter((r) => r.status !== 'cancelled');
  if (rounds.some((r) => r.status === 'held')) return 'held';
  if (t.billAskedAt) return 'bill';
  if (rounds.some((r) => LIVE.has(r.status))) return 'cooking';
  return 'eating';
}

/** Alerts for the top of the board, newest first. */
export function boardAlerts(tables = []) {
  const out = [];
  for (const t of tables) {
    if (t.waiterCalledAt) out.push({ key: `waiter-${t.id}`, kind: 'waiter', table: t, at: t.waiterCalledAt });
    if (t.billAskedAt && t.session?.status !== 'paid') out.push({ key: `bill-${t.id}`, kind: 'bill', table: t, at: t.billAskedAt });
    for (const r of t.session?.rounds || []) {
      if (r.status === 'held') out.push({ key: `held-${r.id}`, kind: 'held', table: t, round: r, at: r.createdAt });
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** Numbers for the tiles above the floor. */
export function boardSummary(tables = [], today = {}) {
  let busy = 0; let open = 0; let cooking = 0;
  for (const t of tables) {
    const st = tableState(t);
    if (st !== 'free' && st !== 'paid') { busy += 1; open += Number(t.session?.total) || 0; }
    if (st === 'cooking') cooking += 1;
  }
  return { busy, open, cooking, paidBills: Number(today.bills) || 0, paidTotal: Number(today.total) || 0 };
}

/** Areas in the order they first appear ("" = no area). */
export function areasOf(tables = []) {
  const seen = [];
  for (const t of tables) { const a = t.area || ''; if (!seen.includes(a)) seen.push(a); }
  return seen;
}

// ── A restaurant's main page ─────────────────────────────────────────────────
/**
 * Which ways of ordering a restaurant offers on its main page. Takeaway and
 * delivery follow the shop's delivery setting (a restaurant with no setting
 * offers both); dine-in shows unless the restaurant is a cloud kitchen or a
 * tiffin service, or has turned it off.
 */
export function restaurantModes(config = {}) {
  const dlv = restaurantDeliveryMode(config);
  const kitchenOnly = /cloud kitchen|tiffin/i.test(String(config.category || ''));
  return [
    ...(config.dineIn === false || kitchenOnly ? [] : ['dinein']),
    ...(dlv === 'pickup' || dlv === 'both' ? ['takeaway'] : []),
    ...(dlv === 'delivery' || dlv === 'both' ? ['delivery'] : []),
  ];
}

/** The delivery setting, where a restaurant with none offers takeaway and delivery. */
export function restaurantDeliveryMode(config = {}) {
  return config.delivery?.mode || (config.businessType === 'restaurant' ? 'both' : 'delivery');
}

/**
 * Does this shop send parcels? Every shop, except a restaurant with no courier:
 * its own delivery boy takes the food, so weights, couriers, Speed Post and
 * returns are not its business. A restaurant that did connect one (sweets,
 * pickles) keeps everything.
 */
export function sendsParcels(config = {}) {
  return config.businessType !== 'restaurant' || Boolean(config.shipping?.delhivery || config.shipping?.shadowfax);
}

/** The first way of ordering a page opens on: delivery when offered, else takeaway, else dine-in. */
export function defaultMode(modes = []) {
  return ['delivery', 'takeaway', 'dinein'].find((m) => modes.includes(m)) || 'delivery';
}

// ── Menu ─────────────────────────────────────────────────────────────────────
/** Is this dish orderable right now? Same rules as dine_price_items. */
export function dishAvailable(p) {
  if (!p || p.inStock === false) return false;
  const s = Number(p.stock);
  if (p.stock != null && p.stock !== '' && Number.isFinite(s) && s <= 0) return false;
  return true;
}

/**
 * The menu in sections, in the shop's category order. A dish whose category is
 * not in the list goes under "More". `vegOnly` keeps veg dishes; `query`
 * matches the name or description.
 */
export function menuSections(products = [], categories = [], { cat = 'all', vegOnly = false, query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const cats = (categories || []).filter((c) => c && c.id && c.id !== 'all');
  const known = new Set(cats.map((c) => c.id));
  const keep = (p) => (!vegOnly || p.foodType === 'veg')
    && (!q || String(p.name || '').toLowerCase().includes(q) || String(p.description || '').toLowerCase().includes(q));
  const list = (products || []).filter((p) => p && p.name && keep(p));
  const sections = cats.map((c) => ({ id: c.id, name: c.label || c.name || 'Menu', items: list.filter((p) => p.category === c.id) }));
  const rest = list.filter((p) => !known.has(p.category));
  if (rest.length) sections.push({ id: '__more', name: cats.length ? 'More' : 'Menu', items: rest });
  return sections.filter((s) => s.items.length && (cat === 'all' || s.id === cat));
}

// ── The table cart (before it is sent) ───────────────────────────────────────
/** One cart line per dish + chosen options + what the guest asked for it. */
export function lineKey(id, variant, extras = [], asks = []) {
  const wish = cleanAsks(asks);
  return [String(id), variant || '', ...(extras || []), ...(wish.length ? [`ask:${wish.join(',')}`] : [])].join('::');
}

export function cartTotals(cart = []) {
  let count = 0; let subtotal = 0;
  for (const l of cart) { count += l.qty; subtotal += l.qty * (Number(l.price) || 0); }
  return { count, subtotal };
}

/** A table's billed dishes, same dish + option merged, in the order first ordered (as dine_bill_lines). */
export function mergedLines(rounds = []) {
  const map = new Map();
  for (const r of rounds) {
    if (!['new', 'cooking', 'ready', 'served'].includes(r.status)) continue;
    for (const i of r.items || []) {
      const k = [i.productId, i.name, i.variant || '', i.price].join('|');
      const hit = map.get(k);
      if (hit) hit.qty += i.qty; else map.set(k, { key: k, name: i.name, variant: i.variant || '', price: Number(i.price) || 0, qty: i.qty });
    }
  }
  return [...map.values()];
}

/** What dine_order receives: ids, quantities, option names and asks. Never prices. */
export function orderPayload(cart = []) {
  return cart.filter((l) => l.qty > 0).map((l) => ({
    id: l.id, qty: l.qty,
    ...(l.variant ? { variant: l.variant } : {}),
    ...(l.extras?.length ? { extras: l.extras } : {}),
    ...(cleanAsks(l.asks).length ? { asks: cleanAsks(l.asks) } : {}),
  }));
}

// ── Kitchen tickets ──────────────────────────────────────────────────────────
/**
 * Table orders and online orders as one list of tickets, oldest first.
 * stage: new | cooking | ready. `late`: waiting 20 minutes or more.
 */
export function kitchenTickets(data, now = Date.now()) {
  const out = [];
  for (const r of data?.rounds || []) {
    if (!LIVE.has(r.status)) continue;
    out.push({
      key: `r-${r.id}`, kind: 'table', id: r.id, stage: r.status,
      title: placeName(r.table, r.kind), sub: `${r.kind === 'room' ? 'Room service' : 'Dine-in'} · order ${r.no}${r.byStaff ? ' · waiter' : ''}`,
      items: (r.items || []).map((i) => ({ qty: i.qty, name: i.name, variant: i.variant || '', asks: cleanAsks(i.asks), foodType: i.foodType || '', productId: i.productId ?? null })),
      note: r.note || '', at: r.createdAt,
    });
  }
  for (const o of data?.orders || []) {
    const stage = o.kitchen === 'cooking' || o.kitchen === 'ready' ? o.kitchen : 'new';
    const takeaway = /takeaway|pickup/i.test(String(o.destination || ''));
    const cod = String(o.paymentMethod || '').toLowerCase() === 'cod';
    out.push({
      key: `o-${o.id}`, kind: 'online', id: o.id, stage, takeaway,
      title: `${takeaway ? 'Takeaway' : 'Delivery'} #${String(o.id).slice(0, 4).toUpperCase()}`,
      sub: [o.name, cod ? (takeaway ? 'Pay at the counter' : 'Cash on delivery') : ''].filter(Boolean).join(' · '),
      items: (Array.isArray(o.items) ? o.items : []).filter((i) => !i.gift).map((i) => ({ qty: i.qty, name: i.name, variant: i.variant || '', asks: [], foodType: '', productId: i.productId ?? null })),
      note: o.notes || '', at: o.createdAt,
    });
  }
  return out
    .map((t) => {
      const mins = minutesSince(t.at, now);
      return { ...t, mins, late: mins >= 20 && t.stage !== 'ready' };
    })
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

export const KITCHEN_NEXT = { new: 'cooking', cooking: 'ready', ready: 'served' };
export const KITCHEN_BUTTON = { new: 'Start cooking', cooking: 'Ready', ready: 'Served' };
/** The kitchen's button in the words of this ticket: a table is served, a parcel is given to somebody. */
export function kitchenButton(t) {
  if (t.stage !== 'ready') return KITCHEN_BUTTON[t.stage];
  if (t.kind === 'table') return KITCHEN_BUTTON.ready;
  return t.takeaway ? 'Given to the counter' : 'Given to the delivery boy';
}

// ── Bill on WhatsApp (sent from the shop's own WhatsApp) ─────────────────────
export function billMessage({ shop, guest, table, kind, total, paid, link }) {
  const hi = guest ? `Hi ${String(guest).split(' ')[0]},` : 'Hi,';
  return [
    `${hi} thank you for ${kind === 'room' ? 'staying with' : 'dining at'} ${shop}.`,
    `Your bill for ${placeName(table, kind)}: ${inr(total)}${paid ? ', paid' : ''}.`,
    link ? `See your bill: ${link}` : '',
  ].filter(Boolean).join('\n');
}

export function waLink(phone, text) {
  const d = String(phone || '').replace(/\D/g, '').slice(-10);
  return `https://wa.me/${d ? '91' + d : ''}?text=${encodeURIComponent(text)}`;
}

// ── NFC (Chrome on Android) ──────────────────────────────────────────────────
export function nfcSupported() {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

/** Writes the table link onto a card held to the phone. Needs a tap first. */
export async function writeNfcCard(url) {
  // eslint-disable-next-line no-undef
  const reader = new NDEFReader();
  await reader.write({ records: [{ recordType: 'url', data: url }] });
}

/** Instagram profile link from a handle. */
export function instagramUrl(handle) {
  const h = String(handle || '').replace(/^@/, '').trim();
  return h ? `https://instagram.com/${h}` : '';
}
