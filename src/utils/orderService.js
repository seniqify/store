import { supabase } from '../lib/supabase';
import { calcCartTotals } from './currency';
import { prepayReward } from '../../shared/pricing.mjs';
import { couponDiscountFor } from './offers';
import { hashPin } from './pinHash';
import { lineProductId } from './reviewShape';
import { getMetaMatchData } from './metaPixel';
import { factsFromRpc, factsFailed } from './orderFactsResult';
import { readAllOrders, readRecentOrders, expandRows } from './orderPages.js';

// Orders, Payments, Delivery and Reviews load the last 30 days (never fewer
// than the newest 500). Older orders stay in the database and the sales
// statement; Customers and Stats ask for the whole history (founder, 2026-12-24).
export const RECENT_ORDER_DAYS = 30;
import { readAllRpcRows, newestFirst } from './rpcPages.js';
import { createSessionCache } from './sessionCache.js';
import { dataVersion } from './dataVersion.js';

// Manage tabs share one copy of the order list and of the totals feed for this
// browser tab, so switching tabs does not download them again. Reused only
// while nothing has changed since the read (see sessionCache / dataVersion).
const ordersCache = createSessionCache({ version: dataVersion, keep: (rows) => Array.isArray(rows) && !rows.partial });
const factsCache = createSessionCache({ version: dataVersion, keep: (r) => Boolean(r && r.ok) });

/** Forget every cached owner read (Lock & exit, PIN change). */
export function forgetOwnerReads() {
  ordersCache.forget();
  factsCache.forget();
}

const withoutAbandoned = (rows, includeAbandoned) => {
  const out = rows.filter((o) => includeAbandoned || o.status !== 'abandoned');
  if (rows.partial) out.partial = true;
  if (rows.window) out.window = rows.window;
  return out;
};
const cacheKey = (slug, history) => `${slug}:${history === 'all' ? 'all' : 'recent'}`;

/** The order list this tab already has, if nothing has changed since it was
 *  read; null otherwise. Lets a tab show orders at once while it refreshes. */
export function peekOrders(slug, { includeAbandoned = false, history = 'recent' } = {}) {
  const rows = ordersCache.peek(cacheKey(slug, history));
  return Array.isArray(rows) ? withoutAbandoned(rows, includeAbandoned) : null;
}

/** The totals feed this tab already has, under the same rule as peekOrders. */
export function peekOrderFacts(slug) {
  return factsCache.peek(slug);
}

/**
 * Order capture + retrieval.
 *  • saveOrder      — public (anon) insert when a customer places an order.
 *  • saveLead       — public (anon) insert when a customer requests a service quote.
 *  • fetchOrders    — owner-only read, gated by the store PIN (server RPC).
 *  • setOrderStatus — owner-only status update, gated by the store PIN.
 *
 * Customers can INSERT but never SELECT orders (RLS), so customer PII is only
 * readable by the owner via the PIN-checked RPCs.
 */

/** Build the exact `orders` row for a placed order. Shared by the client insert
 *  (saveOrder) and the server-side safety net (the order-notify edge function),
 *  so both persist an identical shape. `id` is passed in so the same row id is
 *  reused everywhere → the server upsert dedupes cleanly against the client insert.
 *
 *  `confirmToken` is passed in for the same reason: the DB would happily mint one
 *  by default, but then the checkout success screen could not link to
 *  /order/<token> without a round-trip (RLS lets customers INSERT an order and
 *  never SELECT it back). Minting it caller-side means the client insert and the
 *  safety-net upsert agree on one token, and the buyer gets their tracking link
 *  the instant the order is placed. */
export function buildOrderRow(customerDetails = {}, cart = [], config = {}, coupon = null, id, confirmToken) {
  // 'advance' = pay a part now, the rest on delivery. It is stored as a
  // cash-on-delivery order; the database sets the advance itself
  // (orders_advance_guard) — advance_due here only says the customer chose it.
  const method = customerDetails.paymentMethod || '';
  const { subtotal, tax, shipping, packaging, codFee, total } =
    calcCartTotals(cart, config.cart, method);
  const couponDiscount = coupon ? couponDiscountFor(coupon, subtotal) : 0;
  const afterCoupon = Math.max(0, total - couponDiscount);
  const reward = prepayReward(config, method, afterCoupon);   // paying it all online
  const netTotal = afterCoupon - reward;
  const couponNote = couponDiscount > 0 ? `Coupon ${coupon.code} (−₹${couponDiscount})` : '';
  const rewardNote = reward > 0 ? `Paid in full online: ₹${reward} off` : '';
  // Meta match signals (fbp/fbc/ua) captured now so a later server-side CAPI
  // Purchase (fired at merchant-accept / payment-verify) can still be matched.
  const { fbp, fbc, ua } = getMetaMatchData();
  return {
    ...(id ? { id } : {}),
    ...(confirmToken ? { confirm_token: confirmToken } : {}),
    fbp: fbp || null, fbc: fbc || null, client_ua: ua || null,
    store_slug:     config.slug,
    customer_name:  customerDetails.partyName || customerDetails.name || '',
    customer_phone: String(customerDetails.mobile || customerDetails.phone || '').replace(/\D/g, '').slice(-10),
    destination:    customerDetails.destination || customerDetails.city || '',
    pincode:        String(customerDetails.pincode || '').replace(/\D/g, '').slice(0, 6),
    payment_method: method === 'advance' ? 'cod' : method,
    ...(method === 'advance' ? { advance_due: Math.max(1, Math.round(Number(customerDetails.advanceAmount) || 0)) } : {}),
    ...(reward > 0 ? { prepay_discount: reward } : {}),
    notes:          [customerDetails.notes || '', couponNote, rewardNote].filter(Boolean).join(' · '),
    items:          cart.map((i) => ({ productId: lineProductId(i), name: i.name, price: i.price, qty: i.qty, variant: i.variant || null, size: i.size || null, unit: i.unit || null, ...(i.free ? { free: true, offer: i.offerName || null } : {}), ...(i.gift ? { gift: true } : {}) })),
    item_count:     cart.reduce((s, i) => s + i.qty, 0),
    subtotal, tax, shipping, packaging, cod_fee: codFee, total: netTotal,
    status:         'new',
  };
}

/** Best-effort: record an order. Never throws — must not block the WhatsApp handoff.
 *  Returns the order's id (minted client-side, since RLS lets customers INSERT but
 *  not SELECT their row) so an online-payment flow can mark that exact order paid.
 *  Pass an `id` to reuse a caller-minted row id (so the order-notify safety net can
 *  dedupe against this insert), and `confirmToken` so the caller can build the
 *  buyer's /order/<token> tracking link. Returns null if nothing was saved. */
export async function saveOrder(customerDetails = {}, cart = [], config = {}, coupon = null, id, confirmToken) {
  // Skip demo stores (slug stripped) and empty carts.
  if (!config?.slug || !Array.isArray(cart) || cart.length === 0) return null;
  const rowId = id || ((typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : undefined);
  const row = buildOrderRow(customerDetails, cart, config, coupon, rowId, confirmToken);
  // supabase-js reports a refused insert in `error`; it does not throw. Unchecked,
  // a failed save looked like success and a customer paid for an order that was
  // never recorded (2026-09-09). One retry covers a dropped mobile connection.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await supabase.from('orders').insert(row);
      if (!error || error.code === '23505') return rowId || null;   // 23505: the first try did land
      console.error('saveOrder refused:', error.message);
    } catch (err) {
      console.error('saveOrder failed:', err?.message || err);
    }
  }
  return null;
}

/** Best-effort: record a service quote request as a lead — an order row with
 *  zero totals, so leads never count as revenue in Stats. Never throws — must
 *  not block the WhatsApp handoff. */
export async function saveLead(form = {}, config = {}) {
  if (!config?.slug || !form?.name || !Array.isArray(form.services) || form.services.length === 0) return;
  try {
    const items = form.services.map((name) => {
      const svc = (config.products || []).find((p) => p.name === name);
      return { name, price: svc?.price || 0, qty: 1, unit: svc?.unit || null };
    });
    await supabase.from('orders').insert({
      store_slug:     config.slug,
      customer_name:  String(form.name).trim().slice(0, 80),
      customer_phone: String(form.phone || '').replace(/\D/g, '').slice(-10),
      destination:    '',
      payment_method: '',
      notes:          [form.budget ? `Budget ₹${form.budget}` : '', String(form.notes || '').trim()]
                        .filter(Boolean).join(' · ').slice(0, 500),
      items,
      item_count:     items.length,
      subtotal: 0, tax: 0, shipping: 0, total: 0,
      status:         'new',
    });
  } catch {
    /* best-effort — a failed log must never break the customer's inquiry */
  }
}

/** Best-effort: record an abandoned checkout — the customer typed their full
 *  phone number but never sent the order. Shows up ONLY in the Abandoned tab
 *  (fetchOrders hides these rows everywhere else). Never throws. */
export async function saveAbandonedCheckout(customerDetails = {}, cart = [], config = {}) {
  if (!config?.slug || !Array.isArray(cart) || cart.length === 0) return;
  try {
    const { subtotal, tax, shipping, total } = calcCartTotals(cart, config.cart);
    await supabase.from('orders').insert({
      store_slug:     config.slug,
      customer_name:  customerDetails.partyName || '',
      customer_phone: String(customerDetails.mobile || '').replace(/\D/g, '').slice(-10),
      destination:    customerDetails.destination || '',
      payment_method: '',
      notes:          '🛒 abandoned checkout',
      items:          cart.map((i) => ({ productId: lineProductId(i), name: i.name, price: i.price, qty: i.qty, variant: i.variant || null, size: i.size || null, unit: i.unit || null, ...(i.free ? { free: true, offer: i.offerName || null } : {}), ...(i.gift ? { gift: true } : {}) })),
      item_count:     cart.reduce((s, i) => s + i.qty, 0),
      subtotal, tax, shipping, total,
      status:         'abandoned',
    });
  } catch {
    /* best-effort — must never disturb the customer's checkout */
  }
}

/** Best-effort: record the customer's WhatsApp marketing choice for this shop
 *  (record_whatsapp_consent), the moment they tick or untick the checkout box.
 *  `wording` is the exact sentence they saw. Never throws, never blocks the
 *  checkout — like saveAbandonedCheckout above. */
export async function recordWhatsappConsent(slug, phone, granted, wording) {
  try {
    await supabase.rpc('record_whatsapp_consent', {
      p_slug: slug, p_phone: phone, p_granted: Boolean(granted), p_wording: wording,
    });
  } catch {
    /* best-effort — a failed record must never disturb the order */
  }
}

/** Owner-only: list this store's orders (PIN-checked server-side).
 *  Abandoned-checkout rows are excluded by default so Orders, Stats and
 *  Customers never count them — only the Customers CSV export opts in. The
 *  Abandoned tab reads fetchAbandonedCarts instead.
 *
 *  EVERY real order, not just the newest 500. get_store_orders returns the
 *  newest DETAILED_ORDER_CAP real orders (plus the newest ABANDONED_ORDER_CAP
 *  abandoned checkouts); when that page is full, get_store_orders_before reads
 *  the older ones 500 at a time until the store's first order.
 *
 *  `reuse`: the array a previous fetchOrders for this store returned. The first
 *  page is re-read and the older orders are taken from `reuse` instead of being
 *  paged again — for silent polling, where re-reading years of orders every few
 *  seconds would be wasteful. Ignored when `reuse` was itself partial.
 *
 *  The result carries `partial: true` when older orders could not all be read
 *  (a page failed): the newest orders are still there, and screens say so —
 *  see isPartialList. */
export async function fetchOrders(slug, pin, { includeAbandoned = false, reuse, fresh = false, onFirstPage, history = 'recent' } = {}) {
  try {
    const hashed = await hashPin(pin);
    const rpc = (fn, args) => supabase.rpc(fn, args);
    // onFirstPage: the newest orders, handed over before the older pages are read.
    const onFirst = onFirstPage ? (first) => onFirstPage(withoutAbandoned(first, includeAbandoned)) : undefined;
    const read = (base) => readAllOrders(rpc, slug, hashed, { reuse: base, onFirst });
    let rows;
    if (reuse === undefined) {
      // Shared copy: reused while nothing changed, else read again. 'recent' is
      // one request; if the server lacks it, every order is read as before.
      const all = history === 'all';
      const load = all ? read : async (base) => (await readRecentOrders(rpc, slug, hashed, RECENT_ORDER_DAYS)) ?? read(base);
      rows = await ordersCache.read(cacheKey(slug, history), load, { fresh, incremental: all });
    } else {
      // The caller chose: null reads everything, an array keeps those older rows.
      const at = Date.now();
      const v = dataVersion();
      rows = await read(reuse);
      if (reuse === null) ordersCache.remember(cacheKey(slug, 'all'), rows, at, v);
    }
    if (!rows) return [];
    return withoutAbandoned(rows, includeAbandoned);
  } catch {
    return [];
  }
}

/** Owner-only: the UNCAPPED, PII-free scalar feed behind every canonical
 *  commerce metric (get_store_order_facts, added in commerce-metrics PR 1).
 *
 *  This is the accounting source. fetchOrders above now reads every real order
 *  (only abandoned checkouts stay capped, at the newest 300), but it pages and
 *  can come back partial. This feed has no LIMIT, is one request, and it
 *  deliberately carries no items, no name, no phone and no address, so the
 *  screens that need those still go through fetchOrders.
 *
 *  Rows come back exactly as buildCommerceMetrics expects them. Abandoned and
 *  cancelled rows are INCLUDED on purpose: classification is the model's job,
 *  not the query's, so nothing filters a row out before it has been counted.
 *
 *  RESULT CONTRACT - unlike the other fetchers here, this one does NOT collapse
 *  failure into an empty array. An empty array is a real accounting answer: it
 *  means this store has taken no orders. A failed request means we do not know,
 *  and the two must never render the same screen, or a network blip shows the
 *  merchant "Gross Sales 0" for a store that has been trading for a year.
 *
 *    { ok: true,  data: [...] }            the server answered
 *    { ok: false, data: [], reason }       it did not
 *
 *  `reason` is one of 'rpc' | 'malformed' | 'unavailable' - a coarse, safe label
 *  for the UI to branch on. Backend error text is never passed through.
 *
 *  BACKEND CONTRACT, stated plainly because it bounds what this can detect: a
 *  wrong PIN is NOT an error. get_store_order_facts returns an empty set when
 *  verify_store_pin fails, exactly as get_store_orders does, so that a caller
 *  cannot use it to probe which stores or PINs exist. A wrong PIN therefore
 *  arrives here as { ok: true, data: [] } and is indistinguishable from a store
 *  with no orders. That is deliberate at the database, and Manage has already
 *  verified the PIN before any of this renders. */
export async function fetchOrderFacts(slug, pin, { fresh = false } = {}) {
  return factsCache.read(slug, () => readOrderFacts(slug, pin), { fresh });
}

/** A *_all function answers with the whole list as one JSON value. Returns
 *  the same { ok, data } envelope as the pages, or null when the function is
 *  missing or the answer is odd - the caller then reads the pages as before.
 *  A server time-out (57014) is a failure, not null: every page runs the same
 *  query, so asking again only doubles the wait and the load. */
async function readInOneCall(fn, args) {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return error.code === '57014' ? factsFailed('rpc') : null;
    // Totals come as { columns, rows } with empty fields left out; carts as a list.
    const rows = Array.isArray(data) ? data : expandRows(data);
    return rows ? { ok: true, data: newestFirst(rows) } : null;
  } catch {
    return null;
  }
}

async function readOrderFacts(slug, pin) {
  try {
    const hashed = await hashPin(pin);
    const args = { p_slug: slug, p_hashed_pin: hashed };
    // One request when the server has get_store_order_facts_all (the same rows
    // as one value, not cut at 1,000); otherwise the pages below.
    const one = await readInOneCall('get_store_order_facts_all', args);
    if (one) return one;
    // Paged: the API returns at most 1,000 rows a request, so one call stopped
    // a store's totals at its newest 1,000 rows (Krupa's Stats: 429 of 964
    // orders, 2026-10-22). readAllRpcRows reads them all or fails.
    const facts = factsFromRpc(await readAllRpcRows((withCount) =>
      supabase.rpc('get_store_order_facts', args,
        withCount ? { count: 'exact' } : undefined)));
    return facts.ok ? { ...facts, data: newestFirst(facts.data) } : facts;
  } catch {
    // Network down, request aborted, hashing unavailable - all "we do not know".
    return factsFailed('unavailable');
  }
}

/** Owner-only: the store's abandoned carts (get_store_abandoned_carts) - ONE row
 *  per customer who reached checkout in the last 30 IST days and has not ordered
 *  since, with their latest cart and `attempts`. The single definition behind
 *  both Home's abandoned-carts row and the Abandoned tab, so the two always show
 *  the same number. Uncapped: the 30-day window bounds it.
 *
 *  `allTime`: the same rule with no 30-day window (get_store_abandoned_carts_since,
 *  supabase/abandoned-all-time-forward.sql) - every customer who ever reached
 *  checkout and has not ordered since, for the tab's "All time" and the CSV
 *  export. Those rows also carry the address typed at checkout; `attempts`
 *  counts all time.
 *
 *  Same envelope as fetchOrderFacts - { ok, data } or { ok: false, data: [],
 *  reason } - because "no abandoned carts" and "could not load them" must not
 *  look alike. A wrong PIN is an empty set, as everywhere else. */
export async function fetchAbandonedCarts(slug, pin, { allTime = false } = {}) {
  try {
    const hashed = await hashPin(pin);
    const [fn, args] = allTime
      ? ['get_store_abandoned_carts_since', { p_slug: slug, p_hashed_pin: hashed, p_since: null }]
      : ['get_store_abandoned_carts', { p_slug: slug, p_hashed_pin: hashed }];
    if (!allTime) {
      const one = await readInOneCall('get_store_abandoned_carts_all', args);
      if (one) return one;
    }
    // Paged like fetchOrderFacts: past 1,000 customers one call would stop.
    const carts = factsFromRpc(await readAllRpcRows((withCount) =>
      supabase.rpc(fn, args, withCount ? { count: 'exact' } : undefined)));
    return carts.ok ? { ...carts, data: newestFirst(carts.data) } : carts;
  } catch {
    return factsFailed('unavailable');
  }
}

/** Owner-only: a tiny, PII-safe "any new orders since X?" probe (PIN-checked
 *  server-side). Returns { new_count, latest_name, latest_total, latest_at } —
 *  one integer + the newest order's name/amount for the alert toast. Polled from
 *  the Manage shell so a badge/toast/chime can fire the moment an order lands,
 *  without pulling the whole order list every few seconds. A wrong PIN yields
 *  new_count 0 (the server EXISTS check fails → no rows), so nothing leaks. */
export async function fetchNewOrderSignal(slug, pin, sinceIso) {
  try {
    const hashed = await hashPin(pin);
    const { data, error } = await supabase.rpc('new_orders_since', {
      p_slug: slug, p_hashed_pin: hashed, p_since: sinceIso,
    });
    if (error) return null;
    return Array.isArray(data) ? (data[0] || null) : (data || null);
  } catch {
    return null;
  }
}

/** Owner-only: change an order's status (PIN-checked server-side). */
export async function setOrderStatus(slug, pin, orderId, status) {
  try {
    const hashed = await hashPin(pin);
    await supabase.rpc('update_order_status', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId, p_status: status });
  } catch {
    /* ignore */
  }
}

/** Owner-only: turn an unpaid online order into cash on delivery, after the
 *  buyer agreed (switch_order_to_cod, supabase/switch-to-cod-forward.sql). The
 *  database only changes an online order with no payment and not cancelled.
 *  Resolves true when it changed. */
export async function switchOrderToCod(slug, pin, orderId) {
  try {
    const hashed = await hashPin(pin);
    const { data, error } = await supabase.rpc('switch_order_to_cod', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Owner-only: let an order that is waiting for its advance go ahead as plain
 *  cash on delivery (order_advance_waive, supabase/advance-payment-forward.sql).
 *  Only an advance not yet paid, on an order not cancelled or shipped.
 *  Resolves true when it changed. */
export async function waiveAdvance(slug, pin, orderId) {
  try {
    const hashed = await hashPin(pin);
    const { data, error } = await supabase.rpc('order_advance_waive', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Owner-only: ask an advance on an existing cash-on-delivery order (part 2,
 *  order_advance_ask). `unpaid`: 'cancel' | 'cod' if it is not paid in time.
 *  Resolves { ok, due, balance } or { ok: false, reason }. */
export async function askAdvance(slug, pin, orderId, amount, unpaid) {
  try {
    const hashed = await hashPin(pin);
    const { data, error } = await supabase.rpc('order_advance_ask', {
      p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId, p_amount: Math.round(Number(amount) || 0), p_unpaid: unpaid || null,
    });
    if (error || !data) return { ok: false, reason: 'error' };
    return data;
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Owner-only: refund a cancelled order's advance through the shop's own
 *  Razorpay (payments-refund). Resolves { ok, amount } or throws with words. */
export async function refundAdvance(slug, pin, orderId, amount) {
  const hashed = await hashPin(pin);
  const { data, error } = await supabase.functions.invoke('payments-refund', {
    body: { slug, hashed_pin: hashed, order_id: orderId, amount: Math.round(Number(amount) || 0) },
  });
  if (error || !data?.ok) throw new Error(data?.error || 'Could not refund it. Please try again.');
  return data;
}

/** Checkout: must this order pay an advance, and how much? The database decides,
 *  from the shop's settings and its own past orders (advance_quote). null when it
 *  cannot be read: checkout then offers what it always has. */
export async function fetchAdvanceQuote({ slug, phone, total, destination, pincode }) {
  try {
    const { data, error } = await supabase.rpc('advance_quote', {
      p_slug: slug, p_phone: String(phone || ''), p_total: Math.round(Number(total) || 0),
      p_destination: String(destination || ''), p_pincode: String(pincode || ''),
    });
    return error || !data || typeof data !== 'object' ? null : data;
  } catch {
    return null;
  }
}

/** Owner-only (PIN-checked): mark parcels uploaded on the India Post portal as
 *  shipped. items: [{ order_id, barcode }]. Resolves { shipped, skipped: [{ order_id, reason }] }. */
export async function indiaPostMarkShipped(slug, pin, items) {
  const hashed = await hashPin(pin);
  const { data, error } = await supabase.rpc('indiapost_mark_shipped', { p_slug: slug, p_hashed_pin: hashed, p_items: items });
  if (error) throw new Error(error.message || 'Could not mark them shipped.');
  return data;
}

/** Owner-only: an India Post parcel was delivered ('delivered') or came back ('returned'). */
export async function indiaPostSetState(slug, pin, orderId, state) {
  const hashed = await hashPin(pin);
  const { data, error } = await supabase.rpc('indiapost_set_state', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId, p_state: state });
  // No answer at all is a refused PIN.
  if (error || !data) throw new Error(error?.message || 'Could not save it.');
  return data;
}

/** Owner-only: the shop (or its delivery boy) delivered it. Marks it delivered
 *  and saves what the delivery cost (null = leave as is), so profit counts it.
 *  A COD order turns paid by the existing order triggers. */
export async function markSelfDelivered(slug, pin, orderId, cost) {
  const hashed = await hashPin(pin);
  const { data, error } = await supabase.rpc('mark_self_delivered', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId, p_cost: cost });
  if (error) throw new Error(error.message || 'Could not mark it delivered.');
  return data;
}

/** Owner-only: mark an order paid / unpaid (PIN-checked server-side). */
export async function setOrderPaid(slug, pin, orderId, paid) {
  try {
    const hashed = await hashPin(pin);
    await supabase.rpc('set_order_paid', { p_slug: slug, p_hashed_pin: hashed, p_order_id: orderId, p_paid: paid });
  } catch {
    /* ignore */
  }
}
