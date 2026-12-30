/**
 * shared/order-check.mjs - does a saved order add up at the shop's prices?
 *
 * Prices, sales and delivery charges can change while a customer has the shop
 * open. This works an order's bill out again from the shop's own settings
 * (products, options, running sales, coupons, charges) and answers with one
 * word. Used by the server only:
 *   order-create           right after an order is saved, and a sweep every minute
 *   payments-create-order  before any money is taken
 *
 *   'ok'       the total is right, or higher
 *   'low'      the total is lower than the shop's prices give; `expected` says what they give
 *   'unknown'  it cannot be worked out: a product or an option is no longer in the shop
 *   'skip'     nothing to check (an enquiry, an abandoned checkout)
 *
 * A cash-on-delivery order is NEVER refused for this: the owner sees a note on
 * the order and decides.
 */
import { calcCartTotals, resolveSelection, picksFromVariant, couponOutcome, prepayReward } from './pricing.mjs';
import { noBar } from './bar.mjs';
import { applyOffersToProducts, applyCartOffers } from './offers.mjs';

/** A sale or a coupon that ended while the customer was still checking out counts. */
export const GRACE_MS = 2 * 60 * 60 * 1000;
/** Paise are rounded on the way: a rupee either side is the same total. */
export const TOLERANCE = 1;
const MAX_ITEMS = 200;

const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const inr = (v) => Number(v) || 0;
// The checkout writes "Takeaway" / "Pickup" first (src/utils/orderKind.js reads it the same way).
const PICKUP = /^[^\p{L}\p{N}]*(takeaway|pickup)\b/iu;

/** The coupon an order used: the one of the shop's coupons its note names. */
function couponOf(config, notes) {
  const t = String(notes ?? '');
  return (Array.isArray(config?.coupons) ? config.coupons : [])
    .filter((c) => c?.code && t.includes(`Coupon ${c.code} (`));
}

/** The order's lines as the shop has them today: { lines, gifts } or { problem }. */
function readLines(config, row) {
  const products = Array.isArray(config?.products) ? config.products : [];
  const byId = new Map(products.filter((p) => p && p.id != null).map((p) => [String(p.id), p]));
  const lines = new Map();   // product + option -> units, free ones included
  const gifts = new Map();   // product -> units
  for (const it of row.items) {
    const qty = Number(it?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return { problem: 'quantity' };
    const product = it?.productId != null && it.productId !== ''
      ? byId.get(String(it.productId))
      : products.find((p) => p && text(p.name) === text(it?.name));
    if (!product) return { problem: 'product' };
    // What the owner will pack is the NAME on the order, so it must be this product's.
    if (text(product.name) !== text(it?.name)) return { problem: 'name' };
    if (it.gift === true) {
      gifts.set(String(product.id), (gifts.get(String(product.id)) || 0) + qty);
      continue;
    }
    // No option on the line = sold at the product's own price.
    const picks = it.variant ? picksFromVariant(product, it.variant) : [];
    if (!picks) return { problem: 'option' };
    const key = [product.id, ...picks].join('::');
    const had = lines.get(key);
    if (had) had.qty += qty;
    else lines.set(key, { key, productId: String(product.id), picks, qty });
  }
  return { lines: [...lines.values()], gifts };
}

/** The total the shop's settings give for these lines at one moment. */
function totalAt(config, row, { lines, gifts }, method, coupons, at, offsetMinutes) {
  const offers = Array.isArray(config?.offers) ? config.offers : [];
  // This order has already lowered the stock, so stock says nothing here.
  const products = applyOffersToProducts(
    config.products.filter(Boolean).map((p) => ({ ...p, stock: undefined, inStock: true })), offers, at, offsetMinutes);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const cart = lines.map((l) => {
    const p = byId.get(l.productId);
    const hasMain = Boolean(p.variants?.options?.length);
    const { price, mrp } = l.picks.length
      ? resolveSelection(p, hasMain ? l.picks[0] : null, hasMain ? l.picks.slice(1) : l.picks)
      : p;
    return {
      id: l.key, name: p.name, category: p.category, price: inr(price), mrp, qty: l.qty,
      ...(p.gstRate != null ? { gstRate: p.gstRate } : {}),
      ...(p.taxInclusive != null ? { taxInclusive: p.taxInclusive } : {}),
    };
  });
  const applied = applyCartOffers(cart, offers, products, at, offsetMinutes);
  // More gift units than the running sale gives are ordinary units.
  const extra = [];
  for (const [id, n] of gifts) {
    const given = applied.gifts.filter((g) => String(g.id) === id).reduce((s, g) => s + g.qty, 0);
    const p = byId.get(id);
    if (n > given) extra.push({ id, price: inr(p.price), qty: n - given, ...(p.gstRate != null ? { gstRate: p.gstRate } : {}), ...(p.taxInclusive != null ? { taxInclusive: p.taxInclusive } : {}) });
  }
  const cartConfig = PICKUP.test(String(row.destination ?? '')) ? { ...config.cart, shippingCharge: 0 } : (config.cart || {});
  const t = calcCartTotals([...applied.lines, ...extra], cartConfig, method);
  const off = coupons.reduce((best, c) => Math.max(best, couponOutcome([c], c.code, t.subtotal, at, offsetMinutes).discount), 0);
  const after = Math.max(0, t.total - off);
  return after - prepayReward(config, method, after);
}

/**
 * Check one saved order against its shop.
 *   config  the shop's settings, from the database
 *   row     { items, total, status, payment_method, destination, notes, advance_due }
 *   at      when the order was placed
 * -> { verdict, expected, reason }
 */
export function checkOrder(config, row, at = new Date(), offsetMinutes = 330) {
  const done = (verdict, reason = null, expected = null) => ({ verdict, reason, expected });
  try {
    if (!row || row.status === 'abandoned') return done('skip', 'abandoned');
    const total = inr(row.total);
    const method = text(row.payment_method);
    if (total <= 0 && !method && !text(row.destination)) return done('skip', 'enquiry');
    if (!Array.isArray(row.items) || !row.items.length) return done('unknown', 'items');
    if (row.items.length > MAX_ITEMS) return done('unknown', 'items');
    if (!config || !Array.isArray(config.products)) return done('unknown', 'shop');

    const read = readLines(noBar(config), row);
    if (read.problem) return done('unknown', read.problem);

    const coupons = couponOf(config, row.notes);
    // "Pay a part now" is saved as cash on delivery, without the COD charge.
    const advance = config.payments?.advance?.on === true || inr(row.advance_due) > 0;
    const methods = method === 'cod' && advance ? ['cod', 'advance'] : [method];
    let expected = Infinity;
    for (const t of [at.getTime(), at.getTime() - GRACE_MS]) {
      for (const m of methods) {
        const v = totalAt(config, row, read, m, coupons, new Date(t), offsetMinutes);
        if (Number.isFinite(v)) expected = Math.min(expected, v);
      }
    }
    if (!Number.isFinite(expected)) return done('unknown', 'total');
    expected = Math.round(expected * 100) / 100;
    return total + TOLERANCE >= expected ? done('ok', null, expected) : done('low', 'total', expected);
  } catch {
    // An order this cannot read is one a person should look at.
    return done('unknown', 'error');
  }
}

// ── before a payment ─────────────────────────────────────────────────────────

/** What the customer reads when a payment is not started. */
export const PRICE_CHANGED = 'The shop changed a price or a product after you opened this page, so no money was taken. Please refresh the page and order again.';

/** A small gap (a delivery charge the shop just changed) is not worth losing a sale over. */
export const smallGap = (expected) => Math.max(20, inr(expected) * 0.05);

/** Should an online payment wait until the customer has today's prices? */
export function holdsPayment(check, total) {
  if (!check) return false;
  if (check.verdict === 'unknown') return true;
  return check.verdict === 'low' && inr(check.expected) - inr(total) > smallGap(check.expected);
}

// ── with the database (server only: needs the service role) ──────────────────

/** The columns checkSavedOrder needs. */
export const CHECK_COLUMNS = 'id, store_slug, status, items, total, payment_method, destination, notes, advance_due, created_at, price_check, price_expected';

// "Table 5 (dot) Dine-in": written by the restaurant's own bill, from the menu.
const BILL = /^(table|room) .+ · (dine-in|room service)$/i;

/**
 * Check a saved order once and write the answer on it. An order that already has
 * an answer keeps it: prices change later, the order does not.
 * `config` may be passed when it is already loaded. Null = the shop's settings
 * could not be read just now; nothing is written and the next sweep tries again.
 */
export async function checkSavedOrder(supabase, order, config = undefined) {
  if (order.price_check) return { verdict: order.price_check, expected: order.price_expected == null ? null : inr(order.price_expected), reason: null, saved: true };

  let result = null;
  if (BILL.test(String(order.destination ?? ''))) {
    const { data, error } = await supabase.from('dine_sessions').select('id').eq('bill_order_id', order.id).limit(1);
    if (error) return null;
    if (data?.length) result = { verdict: 'skip', reason: 'table', expected: null };
  }
  if (!result) {
    if (config === undefined) {
      const { data, error } = await supabase.from('stores').select('config').eq('slug', order.store_slug).maybeSingle();
      if (error) return null;
      config = data?.config ?? null;
    }
    result = checkOrder(config, order, new Date(order.created_at));
  }
  await supabase.from('orders')
    .update({ price_check: result.verdict, price_expected: result.verdict === 'low' ? result.expected : null })
    .eq('id', order.id).is('price_check', null);
  return result;
}
