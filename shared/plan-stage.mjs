/**
 * Where a shop is in its plan, and what that allows (founder, 2026-12-12).
 *
 * Pure: no network, no clock unless one is passed. Used by the app (Manage,
 * the shop page, checkout), by the Vercel API routes and by the Supabase edge
 * functions, so every one of them draws the same line on the same day.
 *
 *   active   the plan runs
 *   ending   it ends within ENDING_DAYS: remind the owner
 *   grace    it ended up to GRACE_DAYS ago: everything still works
 *   limited  then, up to PAUSE_AFTER_DAYS after the end: orders still come in and
 *            can be shipped; adding or editing products, offers and coupons,
 *            marketing WhatsApp messages, Stats, AI and Ads stop
 *   paused   after that (counted from LADDER_FROM for a plan that ended
 *            before the ladder went live): the shop page is "Closed for now" and takes no orders;
 *            the owner still sees old orders. Nothing is deleted.
 *   none     no plan end to follow: the free plan, or no end date. The founder
 *            chose (2026-12-12) to leave those shops exactly as they are.
 *
 * Paying again at any stage moves planExpiresAt into the future: active again.
 */

export const ENDING_DAYS = 7;
export const GRACE_DAYS = 7;
export const PAUSE_AFTER_DAYS = 30;

/**
 * The day this ladder went live. A shop whose plan ended before then is not
 * closed overnight: its 30 days to closing count from this day (limited starts
 * as usual, 7 days after its own end). The database guard on orders
 * (supabase/plan-ladder-forward.sql) uses the same instant.
 */
export const LADDER_FROM = Date.parse('2026-12-15T00:00:00+05:30');

const DAY = 86400000;

/** The time a plan end means, in ms, or null. */
export function planEndMs(config) {
  const raw = config?.planExpiresAt;
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

/**
 * { stage, endsAt, limitedFrom, pausedFrom, daysLeft, daysOver } for a shop's
 * config. Dates are ms. daysLeft counts whole days to the end (ending/active);
 * daysOver counts days since it (1 on the first day after it).
 */
export function planStage(config, now = Date.now()) {
  const plan = config?.plan ?? 'free';
  const end = planEndMs(config);
  if (plan === 'free' || end === null) return { stage: 'none' };
  const limitedFrom = end + GRACE_DAYS * DAY;
  const pausedFrom = Math.max(end, LADDER_FROM) + PAUSE_AFTER_DAYS * DAY;
  const base = { endsAt: end, limitedFrom, pausedFrom };
  if (now < end) {
    const daysLeft = Math.ceil((end - now) / DAY);
    return { ...base, stage: daysLeft <= ENDING_DAYS ? 'ending' : 'active', daysLeft };
  }
  const daysOver = Math.floor((now - end) / DAY) + 1;
  const stage = now < limitedFrom ? 'grace' : now < pausedFrom ? 'limited' : 'paused';
  return { ...base, stage, daysOver };
}

/** Does the plan still give every paid feature (active, ending or grace)? */
export function planWorks(config, now = Date.now()) {
  const { stage } = planStage(config, now);
  return stage === 'active' || stage === 'ending' || stage === 'grace';
}

/** Limited or paused: the paid extras have stopped. */
export function planLimited(config, now = Date.now()) {
  const { stage } = planStage(config, now);
  return stage === 'limited' || stage === 'paused';
}

/** Paused: the shop takes no new orders. */
export function planPaused(config, now = Date.now()) {
  return planStage(config, now).stage === 'paused';
}

/**
 * May PocketLink send this shop's MARKETING WhatsApp messages (cart reminders,
 * offers, review requests)? Not while limited or paused. Order confirmations
 * and shipping updates always go: a customer is waiting for those.
 */
export function marketingAllowed(config, now = Date.now()) {
  return !planLimited(config, now);
}

/** A paid feature that ends with the plan (AI, Ads): the plan key must be paid and still working. */
export function paidFeatureAllowed(config, now = Date.now()) {
  const plan = config?.plan ?? 'free';
  if (plan === 'free') return false;
  if (planEndMs(config) === null) return false;
  return planWorks(config, now);
}

/**
 * The shop's sale offers / coupons as customers may use them: none while the
 * plan is limited or paused (offers and coupons are paid extras). The saved
 * offers are kept and come back the moment the shop pays. Shop page, checkout,
 * the order page and the server price check all read these, so they agree.
 */
export function shopOffers(config, now = Date.now()) {
  return !planLimited(config, +now) && Array.isArray(config?.offers) ? config.offers : [];
}

export function shopCoupons(config, now = Date.now()) {
  return !planLimited(config, +now) && Array.isArray(config?.coupons) ? config.coupons : [];
}
