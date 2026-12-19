// A shop that pays before it signs up (SK95, 18 Dec 2026): the CRM counts the
// payment, and the invoice carries the shop's name. Checked on a real database
// in development (PGlite, 30 checks); these keep the rules from drifting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fwd = read('signup-paid-first-forward.sql');
const grab = (s, head) => { const a = s.indexOf(head); return s.slice(a, s.indexOf('$fn$;', a) + 5); };
const body = (fn) => fn.slice(fn.indexOf('as $fn$') + 7, fn.lastIndexOf('$fn$;'));
const md5 = (s) => createHash('md5').update(s).digest('hex');

test('the proof is a payment the server recorded, with the same phone and no shop yet', () => {
  const signup = grab(fwd, 'create or replace function public.sales_capture_signup()');
  assert.match(signup, /from public\.pl_invoices i\s+where i\.kind = 'plan' and i\.store_slug is null and i\.buyer_phone = v_p10\s+and i\.paid_at > now\(\) - interval '30 days'/);
  // The amount comes from the payment's own term, never from the shop's settings.
  assert.match(signup, /sales_win_from_payment\(new\.slug, v_inv\.period_from::timestamptz, v_inv\.period_to::timestamptz, v_inv\.paid_at, true\)/);
  assert.doesNotMatch(signup.slice(signup.indexOf('(paid first)') - 2000), /planExpiresAt/);
  // Its own safety net: a failure here never undoes the sign-up or the lead.
  assert.ok(signup.indexOf("raise warning 'sales_capture_signup skipped") < signup.indexOf("raise warning 'sales_capture_signup (paid first) skipped"));
});

test('a plan paid before the shop exists waits for its name; nothing else changes', () => {
  const rec = grab(fwd, 'create or replace function public.pl_invoice_record(');
  const old = grab(read('invoices-forward.sql'), 'create or replace function public.pl_invoice_record(');
  assert.match(rec, /if v_status = 'waiting' and not \(p_kind = 'plan' and nullif\(p_slug, ''\) is null\) then/);
  assert.equal(rec.replace(/  -- A plan paid before[\s\S]*?\n  if v_status = 'waiting' and not \(p_kind = 'plan' and nullif\(p_slug, ''\) is null\) then\n/, "  if v_status = 'waiting' then\n"), old);
  assert.match(fwd, /pl_invoices_issue_unclaimed\(\)[\s\S]*paid_at < now\(\) - interval '1 day'/);
  assert.match(fwd, /revoke all on function public\.pl_invoices_issue_unclaimed\(\) from public, anon, authenticated;/);
});

test('it stops if the live functions are not what main has, and the undo restores them', () => {
  const signupOld = grab(read('sales-crm-part4-forward.sql'), 'create or replace function public.sales_capture_signup()');
  const recordOld = grab(read('invoices-forward.sql'), 'create or replace function public.pl_invoice_record(');
  for (const fn of [signupOld, recordOld, grab(fwd, 'create or replace function public.sales_capture_signup()'), grab(fwd, 'create or replace function public.pl_invoice_record(')]) {
    assert.ok(fwd.includes(`'${md5(body(fn))}'`), 'preflight knows this version');
  }
  const undo = read('signup-paid-first-ROLLBACK.sql');
  assert.ok(undo.includes(signupOld) && undo.includes(recordOld));
  assert.match(undo, /drop function if exists public\.pl_invoices_issue_unclaimed\(\);/);
});
