import { isCouponLiveLocal, couponDiscountValue } from '../../shared/pricing.mjs';
import {
  isOfferLive, isBuyXGetY, offerCoversProduct, applyDiscount,
  applyOffersToProducts, bxgyBadge, applyCartOffers,
} from '../../shared/offers.mjs';

// The sale rules live in shared/offers.mjs so the server prices an order with
// the very same sale. Re-exported here, so every existing import keeps working.
export { isOfferLive, isBuyXGetY, offerCoversProduct, applyDiscount, applyOffersToProducts, bxgyBadge, applyCartOffers };

// Coupon expiry and discount maths come from the shared pricing engine.
// isCouponLiveLocal keeps the storefront's historical browser-local rule;
// the server uses couponOutcome(), which pins the zone instead.

// Shared offers logic — used by the Manage "Offers" tab today and by the
// storefront (strikethrough prices, countdown, coupon at checkout) next.
//
// An offer (scheduled sale) shape:
//   { id, name, active, discountType:'percent'|'flat', discountValue,
//     appliesTo:'all'|'category', categoryId,
//     schedule:{ type:'always'|'range'|'weekend'|'happyHours', start, end, from, to } }
//
// A "Buy X Get Y free" sale (founder, 2026-11-15) is the same shape with
//   discountType:'bxgy', buy, get, freeMode:'same'|'other',
//   appliesTo:'products'|'category', productIds, categoryId, triggerId, giftId
// It never changes a price: the cart makes units free (shared buyXGetY).
//
// A coupon shape:
//   { id, code, discountType, discountValue, minOrder, expiresAt, active }

function endOfDay(s)   { const d = new Date(s); d.setHours(23, 59, 59, 999); return d; }

// The single best live sale price for a product (lowest wins), or null if none.
export function bestOfferForProduct(product, offers = [], now = new Date()) {
  let best = null;
  for (const o of offers) {
    if (isBuyXGetY(o) || !isOfferLive(o, now) || !offerCoversProduct(o, product)) continue;
    const np = applyDiscount(product.price, o);
    if (np != null && np < product.price && (best == null || np < best.price)) {
      best = { price: np, offer: o };
    }
  }
  return best;
}

// ── Display helpers (kept here so Manage + storefront read identically) ──────
export function describeDiscount(o) {
  if (!o) return '';
  if (isBuyXGetY(o)) return o.freeMode === 'other' ? `Buy ${o.buy || 1}, get ${o.get || 1} free` : `Buy ${o.buy || 1} Get ${o.get || 1}`;
  return o.discountType === 'flat' ? `₹${o.discountValue} off` : `${o.discountValue}% off`;
}

function fmtD(s) {
  try { return new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
  catch { return s; }
}

export function describeSchedule(o) {
  const sc = o?.schedule || {};
  switch (sc.type) {
    case 'range':      return sc.start && sc.end ? `${fmtD(sc.start)} – ${fmtD(sc.end)}` : 'Date range';
    case 'weekend':    return 'Every weekend';
    case 'happyHours': return sc.from && sc.to ? `Daily ${sc.from}–${sc.to}` : 'Daily happy hours';
    case 'always':
    default:           return 'Always on';
  }
}

export function describeCoupon(c) {
  const off = c.discountType === 'flat' ? `₹${c.discountValue} off` : `${c.discountValue}% off`;
  const min = c.minOrder ? ` · min ₹${c.minOrder}` : '';
  const exp = c.expiresAt ? ` · till ${fmtD(c.expiresAt)}` : '';
  return `${off}${min}${exp}`;
}

// Is a coupon currently usable (active + not past its expiry day)?
export function isCouponLive(c, now = new Date()) {
  return isCouponLiveLocal(c, now);
}

// The rupee discount a coupon gives on a subtotal (0 if not usable / under min).
export function couponDiscountFor(coupon, subtotal, now = new Date()) {
  if (!coupon || !isCouponLive(coupon, now)) return 0;
  if (coupon.minOrder && subtotal < Number(coupon.minOrder)) return 0;
  return couponDiscountValue(coupon, subtotal);
}

// When does a live sale end? Used for the storefront countdown. null = no countdown
// (e.g. an "always on" sale). Handles date ranges, weekends and daily happy-hours.
export function offerEndsAt(offer, now = new Date()) {
  const sc = offer?.schedule || {};
  if (sc.type === 'range' && sc.end) return endOfDay(sc.end);
  if (sc.type === 'happyHours' && sc.to) {
    const [th, tm] = sc.to.split(':').map(Number);
    const d = new Date(now); d.setHours(th, tm, 0, 0);
    if (d <= now) d.setDate(d.getDate() + 1);
    return d;
  }
  if (sc.type === 'weekend') {
    const d = new Date(now);
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7));   // this/next Sunday
    d.setHours(23, 59, 59, 999);
    return d;
  }
  return null;
}
