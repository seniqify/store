// Incentive per package (founder, 2026-12-19): 3 months 500, 6 months 1,000,
// 12 months 1,500. The screens and the database must agree on the package and
// the amount. Checked on a database in development (PGlite, 29 checks).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { incentiveRule, incentiveRuleLines, incentiveTerm, incentiveFor, PACKAGE_NAME, RECOMMENDED_INCENTIVE } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fwd = read('supabase/incentive-terms-forward.sql');
const grab = (s, head) => { const a = s.indexOf(head); return s.slice(a, s.indexOf('$fn$;', a) + 5); };
const md5 = (fn) => createHash('md5').update(fn.slice(fn.indexOf('as $fn$') + 7, fn.lastIndexOf('$fn$;'))).digest('hex');

test('the package is read from what the shop paid, the same way on screen and in the database', () => {
  for (const [plan, paid, want] of [['monthly', 3999, 'quarterly'], ['monthly', 7499, 'halfyearly'], ['yearly', 14999, 'yearly'], ['monthly', 14999, 'yearly'], ['monthly', 1499, 'monthly'], ['monthly', 0, 'monthly'], ['yearly', 0, 'yearly']]) {
    assert.equal(incentiveTerm(plan, paid), want, `${plan} ${paid}`);
  }
  const sql = grab(fwd, 'create or replace function public.sales_incentive_term(');
  assert.match(sql, /when p_plan = 'yearly' or coalesce\(p_paid, 0\) >= 14999 then 'yearly'\s+when coalesce\(p_paid, 0\) >= 7499 then 'halfyearly'\s+when coalesce\(p_paid, 0\) >= 3999 then 'quarterly'\s+else 'monthly' end/);
});

test("the founder's amounts, and the higher rate only where it is really higher", () => {
  assert.deepEqual([RECOMMENDED_INCENTIVE.quarterly, RECOMMENDED_INCENTIVE.halfyearly, RECOMMENDED_INCENTIVE.yearly], [500, 1000, 1500]);
  assert.match(fwd, /'\{"quarterly": 500, "halfyearly": 1000, "yearly": 1500\}'::jsonb/);
  const live = incentiveRule({ yearly: 1500, monthly: 300, slab_after: 10, slab_yearly: 2000, slab_monthly: 400, quarterly: 500, halfyearly: 1000, hold_days: 30, verifier_monthly: 150, verifier_yearly: 750 });
  assert.deepEqual(['quarterly', 'halfyearly', 'yearly'].map((t) => [incentiveFor(live, t), incentiveFor(live, t, true)]), [[500, 500], [1000, 1000], [1500, 2000]]);
  const lines = incentiveRuleLines(live).join(' ');
  assert.match(lines, /₹500 for each shop that pays for 3 months, ₹1,000 for 6 months, ₹1,500 for 12 months\./);
  assert.match(lines, /From your 11th paid shop in a month: ₹2,000 for 12 months, for each\./);
  assert.doesNotMatch(lines, /₹400/);
  assert.equal(PACKAGE_NAME[incentiveTerm('monthly', 7499)], '6 months');
});

test('Admin can set each package; screens no longer show one amount for 3 and 6 months', () => {
  const admin = read('src/admin/AdminIncentives.jsx');
  for (const k of ["['quarterly', '3 months shop (₹)']", "['halfyearly', '6 months shop (₹)']", "['yearly', '12 months shop (₹)']"]) assert.ok(admin.includes(k), k);
  const ex = read('src/crm/CrmIncentiveExplainer.jsx');
  assert.doesNotMatch(ex, /r\.monthly|r\.slab_monthly|Monthly plan|Yearly plan/);
  assert.doesNotMatch(read('src/admin/AdminSalary.jsx'), /'Yearly' : 'Monthly'/);
  assert.match(grab(fwd, 'create or replace function public.admin_incentive_rule_save('), /foreach k in array array\['quarterly', 'halfyearly'\] loop\s+if p_rule \? k then/);
});

test('only waiting incentives move to the new rate; it stops on a changed function; the undo is complete', () => {
  assert.match(fwd, /where i\.status in \('waiting', 'check'\) and i\.basis <> 'verified'/);
  for (const [file, head] of [['sales-crm-part5-forward.sql', 'create or replace function public.sales_incentive_add('], ['sales-crm-part4-forward.sql', 'create or replace function public.sales_incentive_amount('], ['admin-people-money-forward.sql', 'create or replace function public.admin_incentive_rule_save(']]) {
    const old = grab(read(`supabase/${file}`), head);
    assert.ok(fwd.includes(`'${md5(old)}'`) && fwd.includes(`'${md5(grab(fwd, head))}'`), head);
    assert.ok(read('supabase/incentive-terms-ROLLBACK.sql').includes(old), `undo restores ${head}`);
  }
});
