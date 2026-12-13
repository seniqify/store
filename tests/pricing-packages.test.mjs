// 2026-12 pricing (founder): one plan with every feature, sold as three
// packages, GST-inclusive: 3 months Rs 3,999, 6 months Rs 7,499, 12 months
// Rs 14,999. No monthly plan for new shops. The amount debited is the Razorpay
// plan_id's (create-razorpay-subscription), so the display and the plan ids are
// checked together. (2026-11 was Rs 1,499 a month / Rs 14,999 a year.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PRICE, PACKAGES, FROM_PER_MONTH, packageFor, packagePerMonth } from '../src/utils/planLimits.js';
import { FREE_ORDER_MESSAGES, PRICING_FAQS, COIN_PACKS, FEATURE_GROUPS } from '../src/utils/pricingCopy.js';
import { PLAN_BY_ID, CYCLE_DAYS, PERIODS } from '../shared/razorpay-plans.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');

test('three packages: Rs 3,999 / Rs 7,499 / Rs 14,999, no monthly', () => {
  assert.deepEqual(PACKAGES.map((p) => [p.key, p.months, p.price]), [['quarterly', 3, 3999], ['halfyearly', 6, 7499], ['yearly', 12, 14999]]);
  assert.deepEqual({ ...PRICE }, { quarterly: 3999, halfyearly: 7499, yearly: 14999, currency: '₹' });
  assert.equal(PRICE.monthly, undefined, 'no monthly package');
  assert.deepEqual(PACKAGES.map(packagePerMonth), [1333, 1250, 1250]);
  assert.equal(FROM_PER_MONTH, 1250);
  assert.equal(packageFor('halfyearly').tag, 'Most popular');
  assert.equal(packageFor('monthly'), null);
  assert.equal(FREE_ORDER_MESSAGES, 500, 'the same 500 as order_message_free_limit()');
  assert.match(read('supabase/whatsapp-coins-forward.sql'), /as \$function\$ select 500 \$function\$/);
});

test('no page shows an old price; they all read the packages', () => {
  for (const f of ['src/pages/Plans.jsx', 'src/pages/Landing.jsx', 'src/pages/Checkout.jsx', 'src/crm/ui.jsx',
    'src/components/manage/AbandonedTab.jsx', 'src/utils/pricingCopy.js', 'src/components/manage/PlanBanner.jsx']) {
    const src = read(f).replace(/p: '₹[\d,]+'/g, ''); // sample product prices on the landing demo
    assert.equal(/1,099|9,999|1,499|\b1099\b|\b9999\b|\b1499\b|PRICE\.monthly/.test(src), false, `${f} still shows an old price`);
  }
  assert.match(read('src/pages/Landing.jsx'), /price: FROM_PER_MONTH\.toLocaleString\('en-IN'\), pricePrefix: 'from'/);
  assert.match(read('src/pages/Plans.jsx'), /useState\('halfyearly'\)/, 'the 6 months package is picked first');
});

test('the copy tells the truth about packages, messages, GST and not paying', () => {
  const all = PRICING_FAQS.map((f) => `${f.q} ${f.a}`).join('\n');
  assert.match(all, /₹3,999 for 3 months, ₹7,499 for 6 months or ₹14,999 for 12 months/);
  assert.match(all, /What are Coins\?/);
  assert.match(all, /1 Coin = ₹0\.50/);
  assert.match(all, /500 free order confirmations every month/);
  assert.match(all, /Prices include GST/);
  assert.match(all, /7 days/, 'the grace week is explained');
  assert.equal(/per message\?[^\n]*Never/i.test(all), false, 'messages are no longer free without limit');
  assert.ok(!read('src/pages/Plans.jsx').includes('exclusive of GST'), 'the charged amount includes GST');
  assert.deepEqual(COIN_PACKS.map((p) => [p.price, p.total]), [['₹150', 300], ['₹750', 1575], ['₹1,500', 3300]]);
  assert.ok(FEATURE_GROUPS.every((g) => g.points.length > 0));
});

test('the subscription function: one plan_id per package, placeholders refused, old plans still mapped', () => {
  const fn = read('supabase/functions/create-razorpay-subscription/index.ts');
  const block = fn.slice(fn.indexOf('premium: {'), fn.indexOf('},', fn.indexOf('premium: {')));
  const ids = Object.fromEntries([...block.matchAll(/(\w+):\s+'([^']+)'/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(ids), ['quarterly', 'halfyearly', 'yearly'], 'no monthly key: new shops cannot buy monthly');
  assert.equal(ids.yearly, 'plan_TyU4sh6IHQeujG', 'the Rs 14,999 yearly plan');
  assert.equal(ids.quarterly, 'plan_UBM8TdqtYJuPgm', 'every 3 months, Rs 3,999 (founder, 2026-12-13)');
  assert.equal(ids.halfyearly, 'plan_UBMBCdQkOBaTol', 'every 6 months, Rs 7,499 (founder, 2026-12-13)');
  const REAL = /^plan_[A-Za-z0-9]+$/;
  for (const k of ['quarterly', 'halfyearly']) {
    // Either the founder's real plan, mapped back to premium for the right period,
    // or a placeholder the function refuses (so a wrong amount is never charged).
    if (REAL.test(ids[k])) assert.deepEqual(PLAN_BY_ID[ids[k]], { plan: 'premium', period: k }, k);
    else assert.match(ids[k], /^plan_needed_/, k);
  }
  assert.match(fn, /if \(!\/\^plan_\[A-Za-z0-9\]\+\$\/\.test\(planId\)\) \{\n\s+throw new Error/);
  assert.match(fn, /const \{ plan, period = 'halfyearly', phone \} = await req\.json\(\);/);
  assert.match(fn, /TOTAL_COUNT: Record<string, number> = \{ monthly: 120, quarterly: 40, halfyearly: 20, yearly: 10 \}/);
  // Mandates on the old prices keep renewing: they stay mapped.
  for (const [id, period] of [['plan_TyU4ENXi9KxW9n', 'monthly'], ['plan_TX4Yj0ktnJ9Ic3', 'monthly'], ['plan_TX4a4orxglrlrC', 'yearly']]) {
    assert.deepEqual(PLAN_BY_ID[id], { plan: 'premium', period }, id);
  }
  assert.deepEqual(PERIODS, ['monthly', 'quarterly', 'halfyearly', 'yearly']);
  assert.deepEqual({ ...CYCLE_DAYS }, { monthly: 33, quarterly: 95, halfyearly: 186, yearly: 368 });
  assert.match(read('supabase/functions/razorpay-webhook/index.ts'), /\{ monthly: 33, quarterly: 95, halfyearly: 186, yearly: 368 \}/);
});
