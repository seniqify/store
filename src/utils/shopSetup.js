// The one-time shop setup (founder, 2026-12-13): everything a shop needs,
// asked once, in five steps, instead of separately in five places. Pure.
//
//   you   an email for invoices and receipts          store_billing.email
//   gst   the details on its GST invoices             store_billing (saved)
//   pay   online payments into its own Razorpay       config.payments.razorpay
//   ship  a courier connected, with its pickup        config.shipping.delhivery/shadowfax
//   msgs  where invoices go; setup finished           store_billing.setup_done_at
//
// A service business has no payments or delivery tabs, so it gets three steps.
// A restaurant sends food with its own rider, never a courier: no delivery step.

const ALL = Object.freeze([
  Object.freeze({ key: 'you',  title: 'Your email',             sub: 'For invoices and receipts' }),
  Object.freeze({ key: 'gst',  title: 'GST and billing',        sub: 'What your invoices show' }),
  Object.freeze({ key: 'pay',  title: 'Online payments',        sub: 'Razorpay, cash on delivery' }),
  Object.freeze({ key: 'ship', title: 'Delivery',               sub: 'Couriers and pickup' }),
  Object.freeze({ key: 'msgs', title: 'Invoices and messages',  sub: 'WhatsApp and email' }),
]);

/** The steps this shop gets. */
export function setupSteps({ isService = false, isRestaurant = false } = {}) {
  if (isService) return ALL.filter((s) => s.key !== 'pay' && s.key !== 'ship');
  return isRestaurant ? ALL.filter((s) => s.key !== 'ship') : [...ALL];
}

/** Which steps are done, from the shop's config and its billing row (get_store_billing). */
export function stepDone(key, config, billing) {
  switch (key) {
    case 'you':  return Boolean(billing?.email);
    case 'gst':  return Boolean(billing?.saved);
    case 'pay':  return Boolean(config?.payments?.razorpay);
    case 'ship': return Boolean(config?.shipping?.delhivery || config?.shipping?.shadowfax);
    case 'msgs': return Boolean(billing?.setup_done);
    default:     return false;
  }
}

/** { steps: [{...step, done}], done, total, next: index of the first open step (or 0), finished } */
export function setupProgress(config, billing, opts = {}) {
  const steps = setupSteps(opts).map((s) => ({ ...s, done: stepDone(s.key, config, billing) }));
  const done = steps.filter((s) => s.done).length;
  const open = steps.findIndex((s) => !s.done);
  return { steps, done, total: steps.length, next: open < 0 ? 0 : open, finished: Boolean(billing?.setup_done) };
}

export const SETUP_HIDE_DAYS = 3;
const hideKey = (slug) => `pl_setup_hidden_${slug}`;

/** Show the Home card? Until the shop finishes setup, unless hidden in the last few days. */
export function showSetupCard(billing, hiddenAt, now = Date.now()) {
  if (!billing || billing.setup_done) return false;
  const t = Number(hiddenAt);
  return !(Number.isFinite(t) && t > 0 && now - t < SETUP_HIDE_DAYS * 86400000);
}

export function readHiddenAt(slug) {
  try { return Number(localStorage.getItem(hideKey(slug))) || 0; } catch { return 0; }
}
export function hideSetupCard(slug, now = Date.now()) {
  try { localStorage.setItem(hideKey(slug), String(now)); } catch { /* private mode */ }
}

/** A plain email check before the database's own. */
export function emailLooksRight(e) {
  const s = String(e || '').trim().toLowerCase();
  return s.length <= 120 && /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s);
}
