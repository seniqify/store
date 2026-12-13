/**
 * PocketLink's OWN Razorpay accounts: the ones that take a shop's plan payment
 * and Coins top-ups (never a merchant's account -- those are per shop).
 *
 * 2026-12-13 (founder): PocketLink got its own Razorpay account, in its own
 * name, with its own current account and GST number. From then on every NEW
 * plan subscription and Coins top-up goes there. The first account stays
 * connected: the auto-pay mandates already on it keep renewing there, its
 * webhook keeps arriving, and Admin can still stop or refund them.
 *
 *   'pocketlink'  RAZORPAY_PL_KEY_ID / RAZORPAY_PL_KEY_SECRET / RAZORPAY_PL_WEBHOOK_SECRET
 *   'first'       RAZORPAY_KEY_ID    / RAZORPAY_KEY_SECRET    / RAZORPAY_WEBHOOK_SECRET
 *
 * Until the 'pocketlink' keys are set, everything runs on 'first' exactly as
 * before, so deploying this changes nothing on its own.
 *
 * Pure: the environment is read through the getter it is given (Deno.env.get
 * in the edge functions, a plain object in the tests). No network.
 */

export const ACCOUNT_ENV = Object.freeze({
  pocketlink: Object.freeze({ keyId: 'RAZORPAY_PL_KEY_ID', keySecret: 'RAZORPAY_PL_KEY_SECRET', webhookSecret: 'RAZORPAY_PL_WEBHOOK_SECRET' }),
  first:      Object.freeze({ keyId: 'RAZORPAY_KEY_ID',    keySecret: 'RAZORPAY_KEY_SECRET',    webhookSecret: 'RAZORPAY_WEBHOOK_SECRET' }),
});

/** A key id looks like rzp_live_… or rzp_test_…. */
const KEY_ID = /^rzp_(live|test)_[A-Za-z0-9]+$/;

/**
 * { all, preferred, webhookSecrets, webhooks }
 *   all            accounts with a usable key pair, the PocketLink account first
 *   preferred      the account new payments go to (null if none is set up)
 *   webhookSecrets every configured webhook secret, PocketLink's first
 *   webhooks       the same, with the account each belongs to: { name, secret }
 * Each account: { name, keyId, keySecret, webhookSecret }.
 */
export function razorpayAccounts(get) {
  const read = (n) => {
    try { return String(get(n) ?? '').trim(); } catch { return ''; }
  };
  const accounts = Object.entries(ACCOUNT_ENV).map(([name, env]) => ({
    name,
    keyId: read(env.keyId),
    keySecret: read(env.keySecret),
    webhookSecret: read(env.webhookSecret),
  }));
  const all = accounts.filter((a) => KEY_ID.test(a.keyId) && a.keySecret.length > 0);
  return {
    all,
    preferred: all[0] ?? null,
    webhookSecrets: accounts.map((a) => a.webhookSecret).filter(Boolean),
    webhooks: accounts.filter((a) => a.webhookSecret).map((a) => ({ name: a.name, secret: a.webhookSecret })),
  };
}

/** The HTTP Basic header for an account's key pair. */
export function basicAuth(account) {
  return 'Basic ' + btoa(`${account.keyId}:${account.keySecret}`);
}

/** A real Razorpay plan id (plan_ + letters/digits); placeholders are not. */
export function isRealPlanId(id) {
  return typeof id === 'string' && /^plan_[A-Za-z0-9]+$/.test(id);
}

/**
 * The account a new subscription for (plan, period) is created on, and its
 * plan_id: the first account (PocketLink's first) that has BOTH working keys
 * and a real plan_id for it. So switching keys before the new account's plans
 * exist cannot break checkout, and a plan missing on the new account still
 * sells on the first one. null if nothing can sell it.
 */
export function accountForPlan(accounts, planIdsByAccount, plan, period) {
  for (const a of accounts.all) {
    const id = planIdsByAccount?.[a.name]?.[plan]?.[period];
    if (isRealPlanId(id)) return { account: a, planId: id };
  }
  return null;
}
