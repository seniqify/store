/**
 * Cart restore — what the reminder link (/cart/<token>) does.
 *
 * The link's page asks get_cart_reminder for the shop and the items that were
 * in the cart, leaves them here for that shop's page (sessionStorage, ten
 * minutes), and opens the shop. The shop page then rebuilds each line from its
 * CURRENT catalogue — today's price and sale, the same line shape the product
 * card adds — and opens the cart.
 *
 * A saved item is left out, never guessed, when the product is gone or out of
 * stock, or the option the customer picked no longer exists.
 *
 * Pure apart from the storage it is handed, so it is tested directly.
 */
import { buildCartItem } from './variants.js';
import { picksFromVariant } from '../../shared/pricing.mjs';
import { unitsLeft, lineLimit } from './stockCount.js';
import { lineProductId } from './reviewShape.js';

const KEY = 'pl_cart_restore_v1';
const TTL_MS = 10 * 60 * 1000;
const MAX_QTY = 99;

/** The option that sets the price (and may have its own stock): the first pick. */
const mainOf = (product, picks) => (product?.variants?.options?.length ? picks[0] ?? null : null);

/**
 * @param {Array<object>} products  the shop's products as the grid shows them (offers applied)
 * @param {Array<object>} items     saved lines: { productId, qty, variant }
 * @returns {{ lines: Array<{ line: object, qty: number }>, missing: number }}
 */
export function restoreCartLines(products, items) {
  const list = Array.isArray(products) ? products : [];
  const lines = [];
  let missing = 0;
  for (const item of Array.isArray(items) ? items : []) {
    const product = list.find((p) => p && String(p.id) === String(item?.productId ?? ''));
    // null = the option they picked is gone, or options were added since and we
    // can't know their pick. A different option is not "their" cart.
    const names = product ? picksFromVariant(product, String(item?.variant || '').trim()) : null;
    if (!names) { missing += 1; continue; }
    const main = mainOf(product, names);
    const stock = unitsLeft(product, main);
    if (stock === 0) { missing += 1; continue; }
    const line = names.length ? lineFor(product, names) : { ...product };

    let qty = Math.trunc(Number(item?.qty));
    qty = Number.isFinite(qty) && qty > 0 ? Math.min(qty, MAX_QTY) : 1;
    if (stock !== null) qty = Math.min(qty, stock);
    lines.push({ line, qty });
  }
  return { lines, missing };
}

/** The cart line for a product and its picks (one name per option group). */
function lineFor(product, names) {
  const main = mainOf(product, names);
  return buildCartItem(product, main, main === null ? names : names.slice(1));
}

/**
 * The cart as the shop has it NOW. The page may have been open for hours, or
 * shown from this phone's own copy first; when the shop's settings arrive again
 * (on load, and when checkout opens) every line takes today's price, and a line
 * never asks for more than is left.
 *
 * @returns {{ cart, changed, price, gone: string[], fewer: string[] }}
 *   price: some price changed; gone: lines no longer sold; fewer: lines cut to what is left
 */
export function syncCart(products, cart) {
  const list = Array.isArray(products) ? products : [];
  const before = Array.isArray(cart) ? cart : [];
  const out = { cart: before, changed: false, price: false, gone: [], fewer: [] };
  if (!list.length || !before.length) return out;
  const next = [];
  for (const old of before) {
    const label = old.variant ? `${old.name} (${old.variant})` : String(old.name || 'An item');
    const product = list.find((p) => p && String(p.id) === String(lineProductId(old)));
    // A line added without a pick keeps the product's own price, as it had.
    const names = product ? (old.variant ? picksFromVariant(product, old.variant) : []) : null;
    const line = names ? { ...(names.length ? lineFor(product, names) : { ...product }), id: old.id, qty: old.qty } : null;
    const limit = line && product.inStock !== false ? lineLimit(list, next, line) : 0;
    if (!line || limit === 0) { out.gone.push(label); continue; }
    if (limit !== null && line.qty > limit) { line.qty = limit; out.fewer.push(`${label}: only ${limit} left`); }
    if (Number(line.price) !== Number(old.price)) out.price = true;
    next.push(line);
  }
  if (JSON.stringify(next) === JSON.stringify(before)) return out;
  return { ...out, cart: next, changed: true };
}

/** What to tell the customer after syncCart; '' when nothing they need to know changed. */
export function syncNote({ price, gone = [], fewer = [] } = {}) {
  if (gone.length) return `No longer available: ${gone.slice(0, 2).join(', ')}${gone.length > 2 ? ` and ${gone.length - 2} more` : ''}`;
  if (fewer.length) return fewer.slice(0, 2).join(' · ');
  return price ? 'The shop changed a price. Your total is up to date.' : '';
}

/** Leave the items for this shop's page to pick up. Never throws. */
export function saveRestoreIntent(slug, items, storage = globalThis.sessionStorage, now = Date.now()) {
  try {
    storage?.setItem(KEY, JSON.stringify({ slug, items: Array.isArray(items) ? items : [], at: now }));
  } catch { /* storage blocked — the shop still opens, just with an empty cart */ }
}

/** Take (and clear) the items left for THIS shop, if fresh. Null otherwise. */
export function takeRestoreIntent(slug, storage = globalThis.sessionStorage, now = Date.now()) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const intent = JSON.parse(raw);
    if (!intent || intent.slug !== slug) return null;   // another shop's: leave it alone
    storage.removeItem(KEY);
    if (!(now - Number(intent.at) <= TTL_MS)) return null;
    return Array.isArray(intent.items) ? intent.items : null;
  } catch {
    return null;
  }
}
