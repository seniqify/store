// Advance payment, part 3 (20 December 2026): the Money tab, Hisaab and the
// sales statement count advances; the reminder goes in the shop's language.
//
// The money rules (src/utils/advanceMoney.js): the advance the shop kept is in
// its hand whatever became of the order; only the rest is still coming in, or
// lost when the parcel came back; a cancelled order's kept advance is reported
// on its own; refunds are money out on the day they went back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { advanceKeptPaise, advancePaidPaise, advanceRefundedPaise, afterAdvancePaise } from '../src/utils/advanceMoney.js';
import { buildMoneyHome } from '../src/utils/paymentsMetrics.js';
import { buildMoneyLists, buildPaymentsLists } from '../src/utils/paymentsLedger.js';
import { orderEconomics, productsByName, buildHisaab, buildDayBook, hisaabCsv } from '../src/utils/hisaabMetrics.js';
import { buildStatement, statementCsv } from '../src/utils/salesStatement.js';
import { advanceSettings, ADVANCE_DEFAULTS, REMIND_LANGS } from '../shared/advance.mjs';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

// 20 Dec 2026, 12:00 in India.
const NOW = Date.parse('2026-12-20T06:30:00Z');
const AT = (day, hh = '05:30') => `2026-12-${day}T${hh}:00Z`;

let n = 0;
const order = (o) => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  created_at: AT(18), status: 'new', payment_method: 'cod', paid: false, paid_at: null, paid_via: null,
  payment_ref: null, payment_link_id: null, awb: null, courier: null, shipment_status: null, shipment_outcome: null,
  delivered_at: null, returned_at: null, advance_due: null, advance_paid: null, advance_paid_at: null,
  advance_refunded: null, advance_refunded_at: null, customer_name: 'Priya', items: [], ...o,
});

// The shop's orders. Amounts in rupees.
const waiting = order({ total: 3450, advance_due: 300, advance_paid: 300, advance_paid_at: AT(19), status: 'confirmed' });  // advance in, not shipped
const onWay   = order({ total: 1200, advance_due: 200, advance_paid: 200, advance_paid_at: AT(18), awb: 'A1', status: 'dispatched', shipment_status: 'In Transit' });
const back    = order({ total: 1000, advance_due: 200, advance_paid: 200, advance_paid_at: AT(10), awb: 'A2', shipment_outcome: 'returned', returned_at: AT(15) });
const done    = order({ total: 2000, advance_due: 250, advance_paid: 250, advance_paid_at: AT(19), awb: 'A3', paid: true, paid_at: AT(20, '05:00'), paid_via: 'cod_delivery', shipment_outcome: 'delivered', status: 'delivered' });
const cancel  = order({ total: 880, advance_due: 150, advance_paid: 150, advance_paid_at: AT(19), status: 'cancelled', advance_refunded: 50, advance_refunded_at: AT(20, '04:00') });
const cashBack = order({ total: 600, awb: 'A4', shipment_outcome: 'returned', returned_at: AT(16) });
const cashOk   = order({ total: 700, awb: 'A5', paid: true, paid_at: AT(19), paid_via: 'cod_delivery', shipment_outcome: 'delivered', status: 'delivered' });
const unpaidAdv = order({ total: 900, advance_due: 150 });   // advance asked, never paid: not a sale
const FACTS = [waiting, onWay, back, done, cancel, cashBack, cashOk, unpaidAdv];

// ── A. the rules ─────────────────────────────────────────────────────────────

test('advanceMoney: paid, refunded, kept, and the rest - never negative, never above the order', () => {
  assert.equal(advancePaidPaise(cancel), 15000);
  assert.equal(advanceRefundedPaise(cancel), 5000);
  assert.equal(advanceKeptPaise(cancel), 10000);
  assert.equal(afterAdvancePaise(waiting), 315000);
  assert.equal(advanceKeptPaise(order({ total: 100, advance_paid: 300 })), 10000, 'never more than the order');
  assert.equal(advanceRefundedPaise(order({ advance_paid: 100, advance_refunded: 900 })), 10000, 'never more refunded than paid');
  assert.equal(advanceKeptPaise(order({ total: 500 })), 0);
  assert.equal(afterAdvancePaise(order({ total: 500 })), 50000);
});

// ── B. Payments > Money ──────────────────────────────────────────────────────

test('Money home: kept advances are in hand; only the rest is coming in or lost; it still adds up to Gross Sales', () => {
  const acc = buildMoneyHome(FACTS, { now: NOW, days: 7 });
  // Sales: waiting 3450 + onWay 1200 + back 1000 + done 2000 + cashBack 600 + cashOk 700 = 8950
  assert.equal(acc.money.gross, 8950);
  // In hand: done 2000 + cashOk 700 + kept 300 + 200 + 200 (back) = 3400
  assert.equal(acc.money.inHand, 3400);
  assert.deepEqual(acc.money.coming, { count: 2, amount: 3150 + 1000 });
  assert.deepEqual(acc.money.lost, { count: 2, amount: 800 + 600 });
  assert.equal(acc.money.inHand + acc.money.coming.amount + acc.money.lost.amount, acc.money.gross);
  // The canonical balances are untouched.
  assert.equal(acc.balances.outstanding.amount, 4650);
  assert.equal(acc.balances.writtenOff.amount, 1600);
});

test('Money home: Coming in places and the returns chart count only what is left after the advance', () => {
  const acc = buildMoneyHome(FACTS, { now: NOW, days: 7 });
  assert.equal(acc.comingIn.not_shipped.amount, 3150);
  assert.equal(acc.comingIn.with_courier.amount, 1000);
  const dec = acc.returns.months.find((m) => m.key === '2026-12');
  assert.deepEqual(dec, { key: '2026-12', count: 2, amount: 1400 });
});

test('Money home: the Advances card', () => {
  const { advance: a } = buildMoneyHome(FACTS, { now: NOW, days: 7 });
  assert.equal(a.any, true);
  // Paid in December: all five advances (the cancelled one too).
  assert.deepEqual(a.month, { count: 5, amount: 300 + 200 + 200 + 250 + 150 });
  assert.deepEqual(a.held, { count: 2, amount: 500 });
  assert.deepEqual(a.balance, { count: 2, amount: 3150 + 1000 });
  assert.deepEqual(a.keptBack, { count: 1, amount: 200 });
  assert.deepEqual(a.keptCancelled, { count: 1, amount: 100 });
  assert.deepEqual(a.refunded, { count: 1, amount: 50 });
  // Shipped COD: with an advance onWay, back, done (1 back of 3); cash only cashBack, cashOk (1 of 2).
  assert.deepEqual(a.withAdvance, { sent: 3, back: 1 });
  assert.deepEqual(a.cashOnly, { sent: 2, back: 1 });
});

test('Money home: a shop with no advance never sees the card, and its numbers do not move', () => {
  const plain = [cashBack, cashOk, order({ total: 400 })];
  const acc = buildMoneyHome(plain, { now: NOW, days: 7 });
  assert.equal(acc.advance.any, false);
  assert.equal(acc.money.inHand, acc.balances.collected.amount);
  assert.deepEqual(acc.money.coming, acc.balances.outstanding);
  assert.deepEqual(acc.money.lost, acc.balances.writtenOff);
  assert.deepEqual(acc.channels, buildMoneyHome(plain, { now: NOW, days: 7 }).channels);
  assert.equal(acc.period.received.amount, 700);
});

test('Money home: money received in the period counts each advance on its day and only the rest at the door', () => {
  const acc = buildMoneyHome(FACTS, { now: NOW, days: 7 });
  // Paid in the last 7 days (14-20 Dec): advances 300 (19), 200 (18), 250 (19), 150 (19);
  // the rest of done 1750 (20), cashOk 700 (19). The returned parcel's advance was paid on the 10th.
  assert.equal(acc.period.received.amount, 300 + 200 + 250 + 150 + 1750 + 700);
  assert.equal(acc.period.received.count, 4 + 2);
});

test('Money home: how you got paid moves every kept advance to online', () => {
  const acc = buildMoneyHome(FACTS, { now: NOW, days: 7 });
  assert.equal(acc.channels.cod.amount, 1750 + 700);
  assert.equal(acc.channels.online.amount, 250 + 300 + 200 + 200);
  assert.equal(acc.channels.cod.amount + acc.channels.online.amount + acc.channels.other.amount, acc.money.inHand);
});

test('Money lists: rows show the rest, and the advance kept for the note', () => {
  const m = buildMoneyLists(FACTS, { now: NOW });
  const row = m.comingIn.not_shipped.find((r) => r.order === waiting);
  assert.equal(row.amount, 3150);
  assert.equal(row.advance, 300);
  const r = m.returns.find((x) => x.order === back);
  assert.equal(r.amount, 800);
  assert.equal(r.advance, 200);
  assert.equal(m.returns.find((x) => x.order === cashBack).advance, 0);
});

test('payments received list: an advance row on its day, the rest on the delivery day', () => {
  const keys = ['2026-12-19', '2026-12-20'];
  const { recent } = buildPaymentsLists(FACTS, { periodKeys: keys });
  const adv = recent.filter((r) => r.kind === 'advance');
  assert.deepEqual(adv.map((r) => r.amount).sort((x, y) => x - y), [150, 250, 300]);
  const door = recent.find((r) => r.order === done && r.kind !== 'advance');
  assert.equal(door.amount, 1750);
});

// ── C. Hisaab ────────────────────────────────────────────────────────────────

test('Hisaab: a parcel that came back loses its total less the advance kept', () => {
  const ctx = { byName: productsByName([]), packagingCost: 0, deliveryCost: 0 };
  const e = orderEconomics(back, ctx);
  assert.equal(e.lost, 80000);
  assert.equal(e.advanceKept, 20000);
  assert.equal(e.contribution, 20000);
  assert.equal(orderEconomics(cashBack, ctx).contribution, 0);
  const h = buildHisaab({ orders: FACTS, now: NOW });
  assert.equal(h.split.returns, 800 + 600);
});

test('Hisaab day book: advances in on their day, refunds out on theirs, the rest at the door', () => {
  const days = buildDayBook({ orders: FACTS, now: NOW });
  const d20 = days.find((d) => d.key === '2026-12-20');
  const d19 = days.find((d) => d.key === '2026-12-19');
  assert.ok(d20.entries.some((x) => x.kind === 'refund' && x.amount === 50));
  assert.ok(d20.entries.some((x) => x.kind === 'in' && x.amount === 1750));
  assert.equal(d20.in, 1750);
  assert.equal(d20.out, 50);
  assert.deepEqual(d19.entries.filter((x) => x.kind === 'in' && x.label === 'Advance paid online').map((x) => x.amount).sort((a, b) => a - b), [150, 250, 300]);
});

test('Hisaab CSV says when a COD sale had an advance', () => {
  const h = buildHisaab({ orders: FACTS, now: NOW });
  const csv = hisaabCsv({ hisaab: h, orders: FACTS });
  assert.match(csv, /Cash on delivery, 300\.00 advance paid online/);
});

// ── D. The sales statement ───────────────────────────────────────────────────

test('statement: advances are money received; only the rest is not paid yet or came back; refunds listed', () => {
  const st = buildStatement({ orders: FACTS, from: '2026-12-01', to: '2026-12-20', now: NOW });
  const t = st.totals;
  assert.equal(t.sold, 8950);
  assert.equal(t.received, 2000 + 700 + 300 + 200 + 200);
  assert.equal(t.unpaid, 3150 + 1000);
  assert.equal(t.returns, 800 + 600);
  assert.equal(t.sold, t.received + t.unpaid + t.returns);
  assert.equal(t.advances, 300 + 200 + 200 + 250 + 150);
  assert.equal(t.advanceCount, 5);
  assert.deepEqual([t.refunded, t.refundedCount, t.keptCancelled], [50, 1, 100]);
  assert.equal(st.cancelled[0].refunded, 50);
  const cod = st.methods.find((m) => m.label === 'Cash on delivery');
  assert.equal(cod.received + cod.unpaid + cod.cameBack, cod.amount);
});

test('statement Excel: an Advance paid column only when there is an advance, and the summary lines', () => {
  const st = buildStatement({ orders: FACTS, from: '2026-12-01', to: '2026-12-20', now: NOW });
  const csv = statementCsv(st);
  assert.match(csv.split('\r\n')[0], /Delivery charged \(Rs\),Advance paid \(Rs\),Courier paid/);
  assert.match(csv, /Advances paid online,1100\.00/);
  assert.match(csv, /Advances refunded,-50\.00/);
  assert.match(csv, /Cancelled, 50\.00 refunded/);
  const plain = statementCsv(buildStatement({ orders: [cashOk], from: '2026-12-01', to: '2026-12-20', now: NOW }));
  assert.doesNotMatch(plain, /Advance/);
});

test('the statement PDF and screen show advances and refunds', () => {
  const pdf = read('src/utils/statementPdf.js');
  assert.match(pdf, /advance paid<\/span>/);
  assert.match(pdf, /you kept the \$\{rs\(r\.kept\)\} advance/);
  assert.match(pdf, /Refunded to customers/);
  assert.match(read('src/components/manage/hisaab/SalesStatement.jsx'), /paid as advances on/);
});

// ── E. The screens ───────────────────────────────────────────────────────────

test('the Money home bar reads acc.money, and the Advances card is the mockup\'s', () => {
  const src = read('src/components/manage/payments/MoneyHome.jsx');
  assert.match(src, /const inHand = acc\.money\.inHand;/);
  assert.match(src, /Advances received this month/);
  assert.match(src, /Balance still to collect/);
  assert.match(src, /'With an advance'/);
  assert.match(src, /'Cash only'/);
  assert.match(src, /Advances count as money received in Hisaab and the sales statement\. Refunds show there too\./);
  assert.match(read('src/components/manage/PaymentsTab.jsx'), /<LostToReturns totals=\{acc\.money\.lost\}/);
  assert.match(read('src/components/manage/payments/ComingIn.jsx'), /advance paid · the rest at delivery/);
  assert.match(read('src/components/manage/payments/LostToReturns.jsx'), /advance kept/);
});

// ── F. The reminder's language ───────────────────────────────────────────────

test('settings: remindLang is en, hi or mr; English by default', () => {
  assert.equal(ADVANCE_DEFAULTS.remindLang, 'en');
  assert.deepEqual(REMIND_LANGS.map((l) => l.key), ['en', 'hi', 'mr']);
  assert.equal(advanceSettings({}).remindLang, 'en');
  assert.equal(advanceSettings({ payments: { advance: { remindLang: 'mr' } } }).remindLang, 'mr');
  assert.equal(advanceSettings({ payments: { advance: { remindLang: 'xx' } } }).remindLang, 'en');
  const ui = read('src/components/manage/AdvanceSettings.jsx');
  assert.match(ui, /Reminder language/);
  assert.match(ui, /set\(\{ remindLang: key \}\)/);
});

test('advance-remind: one template per language, the claim told which exist, English as the fallback', () => {
  const fn = read('supabase/functions/advance-remind/index.ts');
  assert.match(fn, /hi: Deno\.env\.get\('SENIQIFY_ADVANCE_REMIND_HI_TEMPLATE_URL'\)/);
  assert.match(fn, /mr: Deno\.env\.get\('SENIQIFY_ADVANCE_REMIND_MR_TEMPLATE_URL'\)/);
  assert.match(fn, /rpc\('advance_remind_claim', \{ p_order_id: row\.order_id, p_langs: langs \}\)/);
  assert.match(fn, /const lang = urls\[String\(claim\.lang\)\] \? String\(claim\.lang\) : 'en';/);
  const admin = read('supabase/functions/admin-system/index.ts');
  assert.match(admin, /'SENIQIFY_ADVANCE_REMIND_HI_TEMPLATE_URL', 'Advance payment reminder \(Hindi\)'/);
  assert.match(admin, /'SENIQIFY_ADVANCE_REMIND_MR_TEMPLATE_URL', 'Advance payment reminder \(Marathi\)'/);
});

// ── G. The SQL ───────────────────────────────────────────────────────────────

const FWD = read('supabase/advance-part3-forward.sql');

test('SQL: the facts feed gains exactly the five advance columns, and still no customer details', () => {
  const block = FWD.slice(FWD.indexOf('returns table ('), FWD.indexOf(')\nlanguage plpgsql'));
  const cols = block.split('\n').slice(1).map((l) => l.trim().split(/\s+/)[0].replace(/,$/, '')).filter((x) => /^[a-z_]+$/.test(x));
  assert.deepEqual(cols, [
    'id', 'created_at', 'status', 'payment_method', 'total', 'paid', 'paid_at', 'paid_via', 'payment_ref', 'payment_link_id',
    'awb', 'courier', 'shipment_status', 'shipment_outcome', 'delivered_at', 'returned_at',
    'advance_due', 'advance_paid', 'advance_paid_at', 'advance_refunded', 'advance_refunded_at',
  ]);
  for (const banned of ['customer_name', 'customer_phone', 'destination', 'pincode', 'notes', 'items', 'confirm_token']) {
    assert.equal(cols.includes(banned), false, banned);
  }
  assert.match(FWD, /if not public\.verify_store_pin\(p_slug, p_hashed_pin\) then\n\s+return;/);
  assert.match(FWD, /order by o\.created_at desc, o\.id desc;/);
  const fn = FWD.slice(FWD.indexOf('create function public.get_store_order_facts'), FWD.indexOf('$function$;'));
  assert.equal(/\blimit\b/i.test(fn.replace(/--.*$/gm, '')), false, 'no LIMIT');
  assert.match(FWD, /revoke all on function public\.get_store_order_facts\(text, text\) from public;\ngrant execute on function public\.get_store_order_facts\(text, text\)\n\s+to anon, authenticated, service_role;/);
});

test('SQL: preflight refuses anything but main\'s versions, and the claim stays service_role only', () => {
  assert.match(FWD, /'10766b40c4056817c1d7084420297aeb'/);
  assert.match(FWD, /'33b8c91db8a7936fbf29bf5093de2096'/);
  assert.match(FWD, /drop function if exists public\.advance_remind_claim\(uuid\);/);
  assert.match(FWD, /revoke all on function public\.advance_remind_claim\(uuid, text\[\]\) from public, anon, authenticated;\ngrant execute on function public\.advance_remind_claim\(uuid, text\[\]\) to service_role;/);
  // Nothing claimed (so nothing used up) without a template to send it with.
  const claim = FWD.slice(FWD.indexOf('create or replace function public.advance_remind_claim'));
  assert.ok(claim.indexOf("'no_template'") < claim.indexOf('update public.orders set advance_reminded_at'));
  const verify = read('supabase/advance-part3-verify.sql');
  assert.match(verify, /126e9473058183b782911dc6942eb737/);
  assert.match(verify, /361c97b086b7162958b7e93c66992556/);
  const undo = read('supabase/advance-part3-ROLLBACK.sql');
  assert.match(undo, /drop function if exists public\.advance_remind_claim\(uuid, text\[\]\);/);
  assert.match(undo, /create or replace function public\.advance_remind_claim\(p_order_id uuid\)/);
});
