// PocketLink's own Razorpay accounts (2026-12-13): new plan subscriptions and
// Coins top-ups go to the PocketLink account once its keys are set; the first
// account stays connected for the auto-pay mandates and top-ups already on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { razorpayAccounts, accountForPlan, basicAuth, isRealPlanId, ACCOUNT_ENV } from '../shared/razorpay-accounts.mjs';
import { PLAN_BY_ID } from '../shared/razorpay-plans.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const env = (o) => (n) => o[n];
const FIRST = { RAZORPAY_KEY_ID: 'rzp_live_first1', RAZORPAY_KEY_SECRET: 's1', RAZORPAY_WEBHOOK_SECRET: 'w1' };
const PL = { RAZORPAY_PL_KEY_ID: 'rzp_live_plnew2', RAZORPAY_PL_KEY_SECRET: 's2', RAZORPAY_PL_WEBHOOK_SECRET: 'w2' };
const PLAN_IDS = {
  pocketlink: { premium: { quarterly: 'plan_PLq', halfyearly: 'plan_needed_pl_6_months', yearly: 'plan_PLy' } },
  first: { premium: { quarterly: 'plan_Fq', halfyearly: 'plan_Fh', yearly: 'plan_Fy' }, starter: { monthly: 'plan_Fs' } },
};

test('before the switch: only the first account, exactly as today', () => {
  const a = razorpayAccounts(env(FIRST));
  assert.deepEqual(a.all.map((x) => x.name), ['first']);
  assert.equal(a.preferred.name, 'first');
  assert.deepEqual(a.webhookSecrets, ['w1']);
  assert.equal(accountForPlan(a, PLAN_IDS, 'premium', 'quarterly').planId, 'plan_Fq');
});

test('after the switch: the PocketLink account first, the first account still there', () => {
  const a = razorpayAccounts(env({ ...FIRST, ...PL }));
  assert.deepEqual(a.all.map((x) => x.name), ['pocketlink', 'first']);
  assert.equal(a.preferred.keyId, 'rzp_live_plnew2');
  assert.deepEqual(a.webhookSecrets, ['w2', 'w1'], 'webhooks from both accounts are accepted');
  const q = accountForPlan(a, PLAN_IDS, 'premium', 'quarterly');
  assert.deepEqual([q.account.name, q.planId], ['pocketlink', 'plan_PLq']);
  const h = accountForPlan(a, PLAN_IDS, 'premium', 'halfyearly');
  assert.deepEqual([h.account.name, h.planId], ['first', 'plan_Fh'], 'a plan not made on the new account yet still sells on the first');
  assert.equal(accountForPlan(a, PLAN_IDS, 'starter', 'monthly').account.name, 'first');
  assert.equal(accountForPlan(a, PLAN_IDS, 'premium', 'monthly'), null);
  assert.equal(accountForPlan(a, PLAN_IDS, 'gold', 'yearly'), null);
});

test('half-set or wrong keys never become the account that takes money', () => {
  for (const bad of [{ RAZORPAY_PL_KEY_ID: 'rzp_live_x' }, { RAZORPAY_PL_KEY_SECRET: 's' },
    { RAZORPAY_PL_KEY_ID: 'live_x', RAZORPAY_PL_KEY_SECRET: 's' }, { RAZORPAY_PL_KEY_ID: '  ', RAZORPAY_PL_KEY_SECRET: 's' }]) {
    const a = razorpayAccounts(env({ ...FIRST, ...bad }));
    assert.deepEqual(a.all.map((x) => x.name), ['first'], JSON.stringify(bad));
  }
  assert.deepEqual(razorpayAccounts(env({})).all, []);
  assert.equal(razorpayAccounts(env({})).preferred, null);
  assert.deepEqual(razorpayAccounts(() => { throw new Error('no env'); }).all, []);
  const trimmed = razorpayAccounts(env({ RAZORPAY_PL_KEY_ID: ' rzp_test_abc \n', RAZORPAY_PL_KEY_SECRET: ' sec ' }));
  assert.deepEqual([trimmed.preferred.keyId, trimmed.preferred.keySecret], ['rzp_test_abc', 'sec']);
});

test('helpers', () => {
  assert.equal(basicAuth({ keyId: 'rzp_live_a', keySecret: 'b' }), 'Basic ' + Buffer.from('rzp_live_a:b').toString('base64'));
  assert.equal(isRealPlanId('plan_UBM8TdqtYJuPgm'), true);
  for (const x of ['plan_needed_pl_3_months', '', null, 'sub_x', 'plan_']) assert.equal(isRealPlanId(x), false, String(x));
  assert.deepEqual(Object.keys(ACCOUNT_ENV), ['pocketlink', 'first']);
});

const FNS = ['create-razorpay-subscription', 'verify-razorpay-payment', 'plan-activate', 'subscription-sync',
  'razorpay-webhook', 'admin-billing', 'wallet-topup'];

test('every function that uses PocketLink\'s Razorpay goes through the one rule', () => {
  for (const f of FNS) {
    const src = read(`supabase/functions/${f}/index.ts`);
    assert.ok(src.includes("from '../../../shared/razorpay-accounts.mjs';"), f);
    assert.match(src, /razorpayAccounts\(\(n\) => Deno\.env\.get\(n\)\)/, f);
    assert.ok(!/Deno\.env\.get\('RAZORPAY_/.test(src), `${f} reads no Razorpay key on its own`);
  }
  const keys = read('supabase/functions/admin-system/index.ts');
  for (const names of Object.values(ACCOUNT_ENV)) for (const n of Object.values(names)) assert.ok(keys.includes(`['${n}', '`), `Admin lists ${n}`);
});

test('signatures: either account, compared in constant time', () => {
  const hook = read('supabase/functions/razorpay-webhook/index.ts');
  assert.match(hook, /for \(const hook of hooks\) \{\n\s+if \(timingSafeEqual\(await hmacHex\(hook\.secret, raw\), signature\)\) \{ account = hook\.name; break; \}/);
  assert.match(hook, /if \(!account\) return new Response\('Invalid signature', \{ status: 401 \}\);/);
  assert.ok(!/expected !== signature/.test(hook));
  const verify = read('supabase/functions/verify-razorpay-payment/index.ts');
  assert.match(verify, /for \(const account of accounts\.all\) \{\n\s+const computed = await hmacHex\(account\.keySecret, message\);\n\s+if \(timingSafeEqual\(computed, String\(razorpay_signature\)\)\)/);
  assert.ok(!/computed === razorpay_signature/.test(verify));
});

test('a subscription is read on the account that holds it', () => {
  const act = read('supabase/functions/plan-activate/index.ts');
  const sig = act.indexOf('timingSafeEqual(expected, signature');
  assert.ok(sig > 0 && sig < act.indexOf('api.razorpay.com/v1/subscriptions/${'), 'the signing account is found first');
  const sync = read('supabase/functions/subscription-sync/index.ts');
  assert.match(sync, /for \(const auth of auths\) \{\n\s+last = await fetchSubscription\(id, auth\);\n\s+if \(last\.sub \|\| last\.error\) return last;/);
  const bill = read('supabase/functions/admin-billing/index.ts');
  assert.match(bill, /for \(const account of accounts\.all\) \{\n\s+basic = basicAuth\(account\);\n\s+if \(\(await rzp\(`\/subscriptions\/\$\{sub\}`\)\)\.ok\) break;/);
  const create = read('supabase/functions/create-razorpay-subscription/index.ts');
  assert.match(create, /notes: {11}\{ plan: storePlan, period, phone: String\(phone\), account: account\.name, \.\.\.\(offerId \? \{ coupon: String\(coupon\)\.trim\(\)\.toUpperCase\(\) \} : \{\}\) \}/);
});

test('every real plan id on either account maps back to a paid plan', () => {
  const fn = read('supabase/functions/create-razorpay-subscription/index.ts');
  const ids = [...fn.slice(fn.indexOf('const PLAN_IDS'), fn.indexOf('};', fn.indexOf('const PLAN_IDS'))).matchAll(/'(plan_[A-Za-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(ids.length >= 14);
  for (const id of ids) if (isRealPlanId(id)) assert.ok(PLAN_BY_ID[id], `${id} is in PLAN_BY_ID`);
});
