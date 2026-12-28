import { planLimited } from '../../shared/plan-stage.mjs';

// ── ONE PLAN (2026-09) ────────────────────────────────────────────────────────
// PocketLink is a SINGLE subscription that includes every feature, sold as three
// packages (2026-12): 3 months ₹3,999, 6 months ₹7,499, 12 months ₹14,999. There are no tiers, no upsells and no feature gates to explain:
// if a store is paid, it gets everything. That keeps the pitch to one sentence.
//
// The legacy keys below (starter / pro / business / premium) are kept ONLY so
// existing stores and their live Razorpay mandates keep resolving. They now all
// map to the SAME full feature set, so grandfathered customers simply get
// everything too — nothing to migrate, nothing to support-explain.
//
// 'free' remains the limited fallback a lapsed or grandfathered store degrades
// to (page stays live, brand badge returns) until the owner pays again.

// The single paid feature set. Flags for features that are not built yet stay
// false — we never gate on a promise.
const EVERYTHING = {
  name:                'PocketLink',
  products:            Infinity,
  categories:          Infinity,
  badge:               false,   // no "Powered by PocketLink" badge — they pay
  verified:            true,
  promoBanner:         true,
  discountCodes:       true,
  orderHistory:        true,
  analytics:           'full',
  variants:            true,
  prioritySupport:     true,
  aiEmployee:          true,
  abandonedCarts:      true,
  offersEngine:        true,
  autoOrderUpdates:    true,
  aiInsights:          true,
  metaPixel:           true,
  onlinePayments:      true,
  shipping:            true,
  customDomain:        true,
  marketplacePriority: true,
  teamMembers:         true,
  bulkImport:          true,
  festivalMode:        false,   // not built yet — flip when it ships
  whatsappApi:         false,   // not built yet — flip when it ships
};

// Price — the single source of truth. Display everywhere reads from this so the
// pricing page, checkout and landing can never drift apart. NOTE: the amount
// actually DEBITED comes from the Razorpay plan_id in
// supabase/functions/create-razorpay-subscription — these must match it.
// 2026-12 (founder): three packages, GST-inclusive; no monthly plan for new
// shops. (2026-11 was ₹1,499/mo · ₹14,999/yr; shops paying monthly keep
// renewing at that price until they stop.)
export const PACKAGES = Object.freeze([
  Object.freeze({ key: 'quarterly',  months: 3,  price: 3999,  label: '3 months',  tag: '' }),
  Object.freeze({ key: 'halfyearly', months: 6,  price: 7499,  label: '6 months',  tag: 'Most popular' }),
  Object.freeze({ key: 'yearly',     months: 12, price: 14999, label: '12 months', tag: 'Best value' }),
]);
export const PRICE = { quarterly: 3999, halfyearly: 7499, yearly: 14999, currency: '₹' };

/** A package by its key (the billing period sent to Razorpay), or null. */
export function packageFor(key) {
  return PACKAGES.find((p) => p.key === key) || null;
}

/** What a package comes to a month, rounded to the rupee. */
export function packagePerMonth(p) {
  return Math.round(p.price / p.months);
}

/** The lowest monthly cost of any package (₹1,250). */
export const FROM_PER_MONTH = Math.min(...PACKAGES.map(packagePerMonth));

// Each business has its own price on the website (founder, 2026-12): shop,
// restaurant, hotel, services. Until the new prices are decided, every one of
// them costs what the checkout really charges. A different number here needs its
// own Razorpay plan first (create-razorpay-subscription), or a customer sees one
// price and pays another: tests/site-business.test.mjs keeps the two equal.
export const BUSINESS_PACKAGES = Object.freeze({ shop: PACKAGES, restaurant: PACKAGES, hotel: PACKAGES, service: PACKAGES });

/** The packages one business is sold in. */
export function packagesFor(business) {
  return Object.hasOwn(BUSINESS_PACKAGES, business) ? BUSINESS_PACKAGES[business] : PACKAGES;
}

/** The lowest monthly cost for one business. */
export function fromPerMonthFor(business) {
  return Math.min(...packagesFor(business).map(packagePerMonth));
}

export const PLANS = {
  // Lapsed / grandfathered free stores.
  free: {
    name:            'Free',
    products:        10,
    categories:      3,
    badge:           true,
    verified:        false,
    promoBanner:     false,
    discountCodes:   false,
    orderHistory:    false,
    analytics:       false,
    variants:        false,
    prioritySupport: false,
  },

  // The one live plan. New subscriptions record the store as 'premium' (the key
  // already wired through Razorpay notes + the webhook), so nothing downstream
  // needed changing when we collapsed the tiers.
  premium: { ...EVERYTHING },

  // Grandfathered keys — same everything, kept so old configs/mandates resolve.
  starter:  { ...EVERYTHING },
  pro:      { ...EVERYTHING },
  business: { ...EVERYTHING },
};

export function getPlanLimits(plan = 'free') {
  return PLANS[plan] ?? PLANS.free;
}

export function canAddProduct(plan, currentCount) {
  const limit = getPlanLimits(plan).products;
  return limit === Infinity || currentCount < limit;
}

export function canAddCategory(plan, currentCount) {
  const limit = getPlanLimits(plan).categories;
  return limit === Infinity || currentCount < limit;
}

export function hasFeature(plan, feature) {
  return Boolean(getPlanLimits(plan)[feature]);
}

export function showBrandBadge(plan) {
  return getPlanLimits(plan).badge === true;
}

// A paid plan is any plan that no longer carries the PocketLink brand badge.
export function isPaidPlan(plan) {
  return !showBrandBadge(plan);
}

// The "Verified" store badge — carried by every paid store.
export function isVerified(plan) {
  return getPlanLimits(plan).verified === true;
}

// The plan a store is *currently entitled to*, accounting for a lapsed plan.
// Once a paid plan ends, everything keeps working for 7 days (grace); after that
// the shop is "limited" and reverts to 'free' features until the owner pays
// (shared/plan-stage.mjs). Pass the config.
export function effectivePlan(config) {
  const plan = config?.plan ?? 'free';
  if (plan !== 'free' && planLimited(config)) return 'free';
  return plan;
}

// True when an expiry date is set and already in the past: a plan that ended
// before the store was even built (sign-up resumes onto it must not happen).
export function planTermEnded(expiresAt, now = Date.now()) {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) && t <= now;
}

// Whole days left on a trial (`planExpiresAt`). null if no expiry; 0 if past.
export function trialDaysLeft(config) {
  const exp = config?.planExpiresAt;
  if (!exp) return null;
  const ms = new Date(exp).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 86400000) : 0;
}
