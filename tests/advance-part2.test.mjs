// Advance payment, part 2 (20 December 2026): the owner asks an advance on a
// COD order, the buyer pays it on their order page, one WhatsApp reminder, and
// a refund for a cancelled order. The SQL was run on a real database in
// development (PGlite, 37 checks); these keep the rules from drifting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { advanceSettings, advanceAskMessage, advanceRefundOptions, advanceReasonText } from '../shared/advance.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FWD = read('supabase/advance-part2-forward.sql');
const fnOf = (s, head, close = '$fn$;') => { const a = s.indexOf(head); return s.slice(a, s.indexOf(close, a) + close.length); };
const md5 = (x) => createHash('md5').update(x).digest('hex');

test('it stops unless the three functions it replaces are exactly main\'s', () => {
  const p1 = read('supabase/advance-payment-forward.sql');
  const body = (fn, open, close) => fn.slice(fn.indexOf(open) + open.length, fn.lastIndexOf(close));
  const guard = fnOf(p1, 'create or replace function public.orders_advance_guard()');
  const sweep = fnOf(p1, 'create or replace function public.advance_sweep(');
  const tr = read('supabase/order-tracking.sql');
  const tok = fnOf(tr, 'create or replace function public.get_order_by_token(p_token uuid)', '\n$$;');
  for (const h of [md5(body(guard, 'as $fn$', '$fn$;')), md5(body(sweep, 'as $fn$', '$fn$;')), md5(body(tok, 'as $$', '$$;'))]) {
    assert.ok(FWD.includes(`'${h}'`), `preflight knows main's version ${h}`);
  }
  const undo = read('supabase/advance-part2-ROLLBACK.sql');
  assert.ok(undo.includes(guard) && undo.includes(sweep) && undo.includes(tok), 'the undo puts back main\'s three functions');
});

test('no browser sends when an advance was asked, reminded or refunded', () => {
  const guard = fnOf(FWD, 'create or replace function public.orders_advance_guard()');
  for (const c of ['advance_asked_at', 'advance_unpaid', 'advance_reminded_at', 'advance_remind_status', 'advance_refunded', 'advance_refunded_at', 'advance_refund_ref']) {
    assert.match(guard, new RegExp(`new\\.${c}\\s+:= null;`), c);
  }
  assert.match(guard, /new\.advance_asked_at := now\(\);/);
});

test('the owner\'s ask: PIN-checked, live Razorpay, an unpaid unshipped COD order, 99 to 2,000', () => {
  const ask = fnOf(FWD, 'create or replace function public.order_advance_ask(');
  assert.match(ask, /if not public\.verify_store_pin\(p_slug, p_hashed_pin\) then/);
  assert.match(ask, /lower\(coalesce\(v_pay ->> 'mode', ''\)\) = 'test'/);
  assert.match(ask, /lower\(coalesce\(o\.payment_method, ''\)\) = 'cod'\n\s+and o\.paid is not true\n\s+and o\.awb is null\n\s+and coalesce\(o\.advance_paid, 0\) <= 0/);
  assert.match(ask, /v_amount := least\(least\(greatest\(round\(coalesce\(p_amount, 0\)\), 99\), 2000\), round\(v_total\)\);/);
  assert.match(ask, /advance_reasons = array\['owner'\]/);
  assert.equal(advanceReasonText('owner'), 'You asked for it');
});

test('the unpaid clock runs from when it was asked; the order\'s own choice wins', () => {
  const sweep = fnOf(FWD, 'create or replace function public.advance_sweep(');
  assert.match(sweep, /coalesce\(o\.advance_unpaid, s\.config -> 'payments' -> 'advance' -> 'unpaid' ->> 'after', 'cancel'\)/);
  assert.match(sweep, /and coalesce\(o\.advance_asked_at, o\.created_at\) < p_now - make_interval/);
  assert.match(sweep, /and o\.paid is not true/);
});

test('the order page knows what is due, never why', () => {
  const tok = fnOf(FWD, 'create or replace function public.get_order_by_token(p_token uuid)', '\n$$;');
  assert.match(tok, /'canPayAdvance',  v_waiting/);
  assert.doesNotMatch(tok, /advance_reasons/);
  const page = read('src/pages/OrderTracking.jsx');
  assert.match(page, /payOnline\(\{ slug: data\?\.store\?\.slug, confirmToken: token, purpose: 'advance',/);
  assert.match(page, /\{!o\.confirmedAt && !o\.advanceDue && !cancelled && !delivered && !started && !unpaid && \(/, 'an advance order is confirmed by paying, never by Confirm');
});

test('the reminder: once, 30 minutes after it was asked, only where it can be paid; free', () => {
  const due = fnOf(FWD, 'create or replace function public.advance_reminders_due(');
  assert.match(due, /and o\.advance_reminded_at is null/);
  assert.match(due, /< p_now - interval '30 minutes'/);
  assert.match(due, /coalesce\(s\.config -> 'payments' -> 'advance' ->> 'remind', ''\) <> 'false'/);
  assert.match(due, /'\^\[6-9\]\[0-9\]\{9\}\$'/);
  const claim = fnOf(FWD, 'create or replace function public.advance_remind_claim(');
  assert.match(claim, /for update;/);
  assert.match(claim, /or o\.advance_reminded_at is not null/);
  assert.match(claim, /'6', 'order\/' \|\| o\.confirm_token::text/);
  assert.doesNotMatch(claim, /wallet_debit|order_message_claim/, 'free, and never blocks the "Payment received" message');
  assert.match(FWD, /revoke all on function public\.advance_remind_claim\(uuid\) from public, anon, authenticated;/);
  const fn = read('supabase/functions/advance-remind/index.ts');
  assert.match(fn, /\.eq\('name', 'advance-remind'\)/);
  // Nothing is sent without an approved template (part 3: one per language).
  assert.match(fn, /en: Deno\.env\.get\('SENIQIFY_ADVANCE_REMIND_TEMPLATE_URL'\) \?\? '',/);
  assert.match(fn, /if \(!langs\.length\) return json\(\{ skipped: 'not_configured' \}\);/);
  assert.match(read('supabase/advance-part2-schedule.sql'), /'pocketlink-advance-remind',\n\s+'\*\/15 \* \* \* \*'/);
  assert.equal(advanceSettings({}).remind, true);
  assert.equal(advanceSettings({ payments: { advance: { remind: false } } }).remind, false);
});

test('a refund: PIN-checked, cancelled orders only, once, never more than was paid', () => {
  const fn = read('supabase/functions/payments-refund/index.ts');
  assert.match(fn, /supabase\.rpc\('verify_store_pin'/);
  assert.match(fn, /!== 'cancelled'\) return json\(\{ error: 'Cancel the order first/);
  assert.match(fn, /if \(!\(amount >= 1 && amount <= paid\)\)/);
  assert.match(fn, /\.is\('advance_refund_ref', null\)/, 'claimed before Razorpay is called');
  assert.ok(fn.indexOf(".is('advance_refund_ref', null)") < fn.indexOf('/refund`'), 'claim, then refund');
  assert.match(fn, /await release\(\);\n\s+return json\(\{ error: data\?\.error\?\.description/, 'a refused refund frees the claim');
  assert.deepEqual(advanceRefundOptions({ refund: { customerCancel: 'keep', keep: 100 } }, 500).map((o) => o.amount), [500, 400]);
  assert.deepEqual(advanceRefundOptions({ refund: { customerCancel: 'all' } }, 500).map((o) => o.amount), [500]);
  assert.deepEqual(advanceRefundOptions({ refund: { customerCancel: 'keep', keep: 900 } }, 500).map((o) => o.amount), [500, 1]);
});

test('the order card: ask before shipping, remind from the owner\'s WhatsApp, refund a cancelled one', () => {
  const tab = read('src/components/manage/OrdersTab.jsx');
  assert.match(tab, /const canAskAdv = canAskAdvance\(store\.payments\) && isCod && !o\.paid && !ship\.awb && adv === 'none'/);
  assert.match(tab, /\{canOfferPrepay && !canAskAdv && \(/, 'the ₹ off offer stays only where an advance cannot be asked');
  assert.match(tab, /const refundable = o\.status === 'cancelled' && Number\(o\.advance_paid\) > 0 && !o\.advance_refund_ref;/);
  assert.match(tab, /Send reminder now/);
  const sheet = read('src/components/manage/AskAdvanceSheet.jsx');
  assert.match(sheet, /const r = await askAdvance\(slug, pin, o\.id, due, unpaid\);/);
  assert.match(sheet, /\/order\/\$\{o\.confirm_token\}/);
  const msg = advanceAskMessage({ name: 'Anil Pawar', store: 'Sai Electronics', due: 300, balance: 3150, link: 'https://www.pocketlink.store/order/t' });
  assert.match(msg, /^Hi Anil,/);
  assert.match(msg, /Please pay ₹300 here to book it: https:\/\/www\.pocketlink\.store\/order\/t/);
  assert.match(msg, /The rest, ₹3,150, is paid at delivery/);
});

test('Admin lists the two new functions and the reminder template key', () => {
  const sys = read('supabase/functions/admin-system/index.ts');
  assert.match(sys, /'advance-remind'/);
  assert.match(sys, /'payments-refund'/);
  assert.match(sys, /\['SENIQIFY_ADVANCE_REMIND_TEMPLATE_URL', /);
});
