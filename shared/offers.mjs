/**
 * shared/offers.mjs - the shop's sales, for the browser AND the server.
 *
 * Moved here from src/utils/offers.js (24 December 2026) so the server's price
 * check applies exactly the sale the customer was shown. src/utils/offers.js
 * re-exports everything; the storefront behaves as before.
 *
 * The one difference between the two sides is the clock. The browser asks "is
 * this sale running?" in the customer's own time; a server runs in UTC, so it
 * passes the shop's offset (330 = IST) and the shop's wall clock is used.
 * `offsetMinutes` null (the default) = the device's own time.
 *
 * An offer (scheduled sale):
 *   { id, name, active, discountType:'percent'|'flat', discountValue,
 *     appliesTo:'all'|'category', categoryId,
 *     schedule:{ type:'always'|'range'|'weekend'|'happyHours', start, end, from, to } }
 * A "Buy X Get Y free" sale has discountType 'bxgy' (see buyXGetY in pricing.mjs).
 */
import { buyXGetY } from './pricing.mjs';

function startOfDay(s) { const d = new Date(s); d.setHours(0, 0, 0, 0); return d; }
function endOfDay(s)   { const d = new Date(s); d.setHours(23, 59, 59, 999); return d; }

/** The clock a sale is judged by: { day (0 = Sunday), mins, date 'YYYY-MM-DD' | null }. */
function wallClock(now, offsetMinutes) {
  if (offsetMinutes == null) return { day: now.getDay(), mins: now.getHours() * 60 + now.getMinutes(), date: null };
  const z = new Date(now.getTime() + offsetMinutes * 60000);
  return { day: z.getUTCDay(), mins: z.getUTCHours() * 60 + z.getUTCMinutes(), date: z.toISOString().slice(0, 10) };
}

/** Is this scheduled sale running right now? */
export function isOfferLive(offer, now = new Date(), offsetMinutes = null) {
  if (!offer || offer.active === false) return false;
  const sc = offer.schedule || {};
  const at = wallClock(now, offsetMinutes);
  switch (sc.type) {
    case 'range': {
      if (at.date) {
        // The dates come from a date field: 'YYYY-MM-DD', whole days.
        if (sc.start && at.date < String(sc.start).slice(0, 10)) return false;
        if (sc.end   && at.date > String(sc.end).slice(0, 10))   return false;
      } else {
        if (sc.start && now < startOfDay(sc.start)) return false;
        if (sc.end   && now > endOfDay(sc.end))     return false;
      }
      return Boolean(sc.start || sc.end);
    }
    case 'weekend':
      return at.day === 0 || at.day === 6;
    case 'happyHours': {
      if (!sc.from || !sc.to) return false;
      const [fh, fm] = sc.from.split(':').map(Number);
      const [th, tm] = sc.to.split(':').map(Number);
      const from = fh * 60 + fm, to = th * 60 + tm;
      // Handle windows that wrap past midnight (e.g. 22:00-02:00).
      return from <= to ? (at.mins >= from && at.mins <= to) : (at.mins >= from || at.mins <= to);
    }
    case 'always':
    default:
      return true;
  }
}

/** A "Buy X Get Y free" sale? Those never change prices; the cart applies them. */
export const isBuyXGetY = (o) => o?.discountType === 'bxgy';

/** Does a sale apply to a given product? */
export function offerCoversProduct(offer, product) {
  if (isBuyXGetY(offer)) {
    if (offer.freeMode === 'other') return String(product?.id) === String(offer.triggerId);
    if (offer.appliesTo === 'category') return product?.category === offer.categoryId;
    return (offer.productIds || []).map(String).includes(String(product?.id));
  }
  if (offer.appliesTo === 'category') return product?.category === offer.categoryId;
  return true; // 'all'
}

/** New, discounted price for a base price under one offer (rounded to rupee). */
export function applyDiscount(price, offer) {
  if (price == null || !offer) return price;
  const v = Number(offer.discountValue) || 0;
  if (offer.discountType === 'flat') return Math.max(0, price - v);
  return Math.max(0, Math.round(price * (1 - v / 100)));
}

/**
 * A copy of the products with live sale prices baked in: the discounted price
 * becomes `price`, the pre-sale price becomes `mrp` (so the existing card/cart
 * strikethrough + "you save" machinery shows the sale), plus `_onSale`/`_saleName`.
 * Option prices get the same treatment. Untouched if no live offer covers it.
 */
export function applyOffersToProducts(products = [], offers = [], now = new Date(), offsetMinutes = null) {
  const liveAll = offers.filter((o) => isOfferLive(o, now, offsetMinutes));
  // Buy X Get Y sales only label the products they cover (_bxgy); prices stay.
  const deals = liveAll.filter(isBuyXGetY);
  const live = liveAll.filter((o) => !isBuyXGetY(o));
  if (!live.length && !deals.length) return products;

  return products.map((base) => {
    const deal = deals.find((o) => offerCoversProduct(o, base));
    const p = deal ? { ...base, _bxgy: bxgyBadge(deal, products) } : base;
    let best = null;
    for (const o of live) {
      if (!offerCoversProduct(o, p)) continue;
      if (best == null || applyDiscount(p.price, o) < applyDiscount(p.price, best)) best = o;
    }
    if (!best) return p;

    const np = { ...p, _onSale: true, _saleName: best.name };
    if (p.price != null) {
      const sp = applyDiscount(p.price, best);
      if (sp < p.price) { np.price = sp; np.mrp = p.price; }
    }
    if (p.variants?.options?.length) {
      np.variants = {
        ...p.variants,
        options: p.variants.options.map((opt) => {
          if (opt.price == null) return opt;
          const osp = applyDiscount(opt.price, best);
          return osp < opt.price ? { ...opt, price: osp, mrp: opt.price } : opt;
        }),
      };
    }
    return np;
  });
}

/** The badge and the line under the price for a product a Buy X Get Y sale covers. */
export function bxgyBadge(o, products = []) {
  const buy = o.buy || 1;
  const get = o.get || 1;
  if (o.freeMode === 'other') {
    const gift = products.find((x) => String(x.id) === String(o.giftId));
    const giftName = gift?.name || 'a gift';
    return { label: 'FREE GIFT', text: buy > 1 ? `Buy ${buy}, get ${get} ${giftName} free` : `+ ${get > 1 ? `${get} ` : ''}${giftName} free` };
  }
  return {
    label: `BUY ${buy} GET ${get}`,
    text: o.appliesTo === 'category' ? `Mix any ${buy + get}, pay for ${buy}` : `Add ${buy + get}, pay for ${buy}`,
  };
}

/**
 * The cart with the running Buy X Get Y sales applied (shared buyXGetY):
 * { lines, freeByLine, gifts, saving, nudge }. `lines` (free units as their own
 * zero-price lines) is what totals, checkout and the saved order use.
 */
export function applyCartOffers(cart = [], offers = [], products = [], now = new Date(), offsetMinutes = null) {
  return buyXGetY(cart, offers.filter((o) => isBuyXGetY(o) && isOfferLive(o, now, offsetMinutes)), products);
}
