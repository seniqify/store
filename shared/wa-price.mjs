/**
 * shared/wa-price.mjs - what an order made in a WhatsApp chat costs. PURE. The
 * window in Manage shows this total and the server saves this total, with the
 * same rules as the shop page (sale prices, delivery charge, COD fee).
 */
import { applyOffersToProducts, applyCartOffers } from './offers.mjs';
import { priceOrder, calcCartTotals } from './pricing.mjs';
import { shopOffers } from './plan-stage.mjs';
import { noBar } from './bar.mjs';

/** The shop's products with today's sale prices. */
export const productsToday = (config, now = new Date()) => applyOffersToProducts((noBar(config).products || []).filter((p) => p && p.id != null), shopOffers(config, now.getTime()), now, 330);

/** Turned off by the shop, which can take money online (src/utils/codChoice.js). */
export const codOff = (config) => config.payments?.codOff === true && Boolean(config.payments?.razorpay);

/** Price the lines exactly as the shop page would today. PURE. */
export function priceChatOrder(config, lines, { cod = true } = {}, now = new Date()) {
  const products = productsToday(config, now);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const r = priceOrder({ ...config, products, coupons: [] }, { lines, paymentMethod: cod ? 'cod' : '' }, now);
  if (!r.ok) return r;
  for (const [i, l] of r.lines.entries()) {
    const p = byId.get(l.productId);
    const opt = p.variants?.options?.length ? p.variants.options.find((o) => o.name === (lines[i].variant ?? p.variants.options[0].name)) : null;
    const left = [opt?.stock, p.stock].map((n) => (n == null || n === '' ? NaN : Number(n))).find(Number.isFinite);
    if (opt?.inStock === false || (left !== undefined && left < l.qty)) return { ok: false, reason: 'stock', productId: l.productId, name: l.name, left: Math.max(0, left || 0) };
  }
  const cart = r.lines.map((l) => ({ id: [l.productId, ...(l.variantSelections || []).map((p) => p.name)].join('::'), ...l, category: byId.get(l.productId)?.category, unit: byId.get(l.productId)?.unit }));
  const applied = applyCartOffers(cart, shopOffers(config, now.getTime()), products, now, 330);
  const t = calcCartTotals(applied.lines, config.cart || {}, cod ? 'cod' : '');
  return { ok: true, totals: t, items: applied.lines.map((i) => ({ productId: String(i.id).split('::')[0], name: i.name, price: i.price, qty: i.qty, variant: i.variant || null, size: null, unit: i.unit || null, ...(i.free ? { free: true, offer: i.offerName || null } : {}), ...(i.gift ? { gift: true } : {}) })) };
}
