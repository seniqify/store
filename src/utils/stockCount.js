/**
 * stockCount - how many are left, of a product or of one size / colour of it.
 *
 *   product.stock                       a number = counted, blank = never runs out
 *   product.variants.options[i].stock   counted for each option (24 December 2026).
 *                                       product.stock is then their sum, so every
 *                                       screen that reads one number keeps working.
 *
 * The database lowers both when an order is saved (decrement_stock_on_order),
 * and puts them back when that order is cancelled (stock_on_cancel).
 * PURE: the shop page, the cart, Manage and the tests all use these.
 */
import { lineProductId } from './reviewShape.js';

/** A count as a whole number, or null when it is not counted. */
export function countOf(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

const optionsOf = (product) => (Array.isArray(product?.variants?.options) ? product.variants.options.filter((o) => o?.name) : []);

/** Is this product counted size by size? */
export const countsOptions = (product) => optionsOf(product).some((o) => countOf(o.stock) !== null);

/** Units left of the product, or of the option the customer picked. null = not counted. */
export function unitsLeft(product, optionName = null) {
  if (!product || product.inStock === false) return 0;
  if (optionName != null && countsOptions(product)) {
    const o = optionsOf(product).find((x) => x.name === optionName);
    return o ? countOf(o.stock) ?? 0 : 0;
  }
  return countOf(product.stock);
}

export const isSoldOut = (product) => unitsLeft(product) === 0;
export const optionSoldOut = (product, optionName) => unitsLeft(product, optionName) === 0;

/** The option to show first: the picked one while it can be bought, else the first that can. */
export function openOption(product, picked = null) {
  const opts = optionsOf(product);
  if (!opts.length) return null;
  const has = picked != null && opts.some((o) => o.name === picked);
  if (has && (!countsOptions(product) || !optionSoldOut(product, picked))) return picked;
  return (opts.find((o) => !countsOptions(product) || !optionSoldOut(product, o.name)) || opts[0]).name;
}

/** The names of the options that are finished ("8", "9"), while others are left. */
export const finishedOptions = (product) => (countsOptions(product)
  ? optionsOf(product).filter((o) => (countOf(o.stock) ?? 0) === 0).map((o) => o.name) : []);

/** The product's one number when it is counted size by size. */
export const sumOptions = (options) => (options || []).reduce((n, o) => n + (countOf(o?.stock) ?? 0), 0);

const mainPick = (product, line) => (optionsOf(product).length ? line?.variantSelections?.[0]?.name ?? null : null);

/**
 * The most units this cart line may have, counting what the cart's other lines
 * of the same product (or the same size) already take. null = no limit.
 */
export function lineLimit(products, cart, line) {
  const id = lineProductId(line);
  const product = (products || []).find((p) => p && String(p.id) === String(id));
  if (!product) return null;
  const pick = mainPick(product, line);
  const left = unitsLeft(product, pick);
  if (left === null) return null;
  const bySize = pick != null && countsOptions(product);
  const others = (cart || [])
    .filter((l) => l.id !== line.id && String(lineProductId(l)) === String(id) && (!bySize || mainPick(product, l) === pick))
    .reduce((n, l) => n + (Number(l.qty) || 0), 0);
  return Math.max(0, left - others);
}

/** "Size 8: only 2 left" / "Only 2 left"; '' when there is nothing to say. */
export function lowStockText(product, optionName = null, low = 5) {
  const left = unitsLeft(product, optionName);
  if (left === null || left <= 0 || left > low) return '';
  return optionName != null && countsOptions(product)
    ? `${product.variants?.label || 'Option'} ${optionName}: only ${left} left`
    : `Only ${left} left`;
}

/** Orders placed from here on give their items back when they are cancelled (supabase/stock-back-forward.sql). */
export const STOCK_BACK_FROM = '2026-12-24T20:30:00Z';

/** Did cancelling this order put something back into the stock? */
export function stockWentBack(order, products) {
  if (order?.status !== 'cancelled' || !(Date.parse(order.created_at) >= Date.parse(STOCK_BACK_FROM))) return false;
  const lines = Array.isArray(order.items) ? order.items : [];
  return (products || []).some((p) => p && countOf(p.stock) !== null
    && lines.some((l) => (l?.productId ? String(l.productId) === String(p.id) : l?.name === p.name)));
}

/**
 * Manage saves the whole shop at once, while orders lower the stock behind it.
 * Keep the LIVE count of everything the owner did not change on this screen:
 *   products  what is about to be saved
 *   base      the products as this screen loaded them
 *   live      the products as the database has them now
 */
export function mergeLiveStock(products, base, live) {
  const by = (list) => new Map((Array.isArray(list) ? list : []).filter((p) => p && p.id != null).map((p) => [String(p.id), p]));
  const was = by(base);
  const now = by(live);
  const untouched = (mine, before) => countOf(mine) !== null && countOf(mine) === countOf(before);
  return (products || []).map((p) => {
    const b = was.get(String(p?.id));
    const l = now.get(String(p?.id));
    if (!b || !l) return p;
    if (countsOptions(p)) {
      const find = (from, name) => optionsOf(from).find((o) => o.name === name);
      const options = p.variants.options.map((o) => {
        const lo = find(l, o?.name);
        return lo && countOf(lo.stock) !== null && untouched(o.stock, find(b, o.name)?.stock) ? { ...o, stock: countOf(lo.stock) } : o;
      });
      return { ...p, variants: { ...p.variants, options }, stock: sumOptions(options) };
    }
    return untouched(p.stock, b.stock) && countOf(l.stock) !== null ? { ...p, stock: countOf(l.stock) } : p;
  });
}
