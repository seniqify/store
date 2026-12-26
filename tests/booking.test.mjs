import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/utils/booking.js';
import { readRequest, paymentOf, hmacHex, sameText, toPaise } from '../shared/booking-pay.mjs';
import { createHmac } from 'node:crypto';

const cfg = (booking, over = {}) => ({ businessType: 'service', booking, ...over });

test('bookings are off until a service shop chooses a way', () => {
  assert.equal(B.bookingMode(cfg(undefined)), '');
  assert.equal(B.bookingMode(cfg({ mode: 'quote' })), 'quote');
  assert.equal(B.bookingMode(cfg({ mode: 'other' })), '');
  assert.equal(B.bookingMode(cfg({ mode: 'visit' }, { businessType: 'product' })), '');
  assert.equal(B.bookingMode(cfg({ mode: 'shop' })), 'shop');
});
test('the rules are filled in and kept in range', () => {
  const v = B.bookingRules(cfg({ mode: 'visit' }));
  assert.deepEqual([v.open, v.close, v.gap, v.adv, v.change, v.ahead, v.auto], [600, 1200, 30, 0, 3, 30, false]);
  assert.equal(B.bookingRules(cfg({ mode: 'shop' })).gap, 0);
  const odd = B.bookingRules(cfg({ mode: 'shop', open: 1200, close: 600, off: [6, 0, 9, '1', 0], adv: 99999, change: -4 }));
  assert.deepEqual([odd.open, odd.close, odd.off, odd.adv, odd.change], [600, 1200, [0, 6], 5000, 0]);
});
test('prices: new services say how, old ones are read safely', () => {
  assert.equal(B.priceText({ pk: 'f', price: 599 }), '₹599');
  assert.equal(B.priceText({ pk: 's', price: 899 }), 'From ₹899');
  assert.equal(B.priceText({ pk: 'v', price: 299 }), '₹299 visit');
  assert.equal(B.priceText({ pk: 'q', price: 0 }), 'Ask for a price');
  assert.equal(B.priceText({ pk: 'f', price: 0 }), 'Free');
  assert.equal(B.priceKind({ price: 500, unit: 'per piece' }), 's');
  assert.equal(B.priceKind({ price: 500, unit: 'per sq ft' }), 'q');
  assert.equal(B.priceKind({ price: 0 }), 'q');
});
test('days and times are the shop’s own, whatever the phone says', () => {
  assert.deepEqual(B.atIndia('2026-12-26T20:00:00Z'), { d: '2026-12-27', m: 90 });
  assert.equal(B.timeText(0), '12:00 am'); assert.equal(B.timeText(750), '12:30 pm'); assert.equal(B.timeText(1140), '7:00 pm');
  assert.equal(B.dayName('2026-12-27', '2026-12-26'), 'Tomorrow');
  assert.equal(B.dayName('2027-01-02', '2026-12-26'), 'Sat 2 Jan');
  assert.equal(B.dayLong('2027-01-02'), 'Saturday, 2 January');
  assert.equal(B.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(B.durText(90), '1 hr 30 min');
  assert.equal(B.hoursText({ open: 540, close: 1140, off: [0] }), '9:00 am to 7:00 pm. Closed on Sunday.');
});

const bk = (o) => ({ id: o.no, no: 1, st: 'confirmed', mode: 'visit', name: 'Neha Kulkarni', phone: '9876543210', addr: '', lines: [{ name: 'AC service' }], extras: [], start: '2026-12-26T06:30:00Z', mins: 60, total: 599, advPaid: 0, toPay: 599, token: 't', ...o });
test('the next step follows the kind of shop', () => {
  assert.equal(B.nextStep(bk({ st: 'new' })).action, 'confirm');
  assert.equal(B.nextStep(bk({})).action, 'going');
  assert.equal(B.nextStep(bk({ mode: 'shop' })).action, 'start');
  assert.equal(B.nextStep(bk({ st: 'working' })).action, 'finish');
  assert.deepEqual(B.nextStep(bk({ st: 'done' })), { action: 'paid', label: 'Got cash ₹599', p: { how: 'cash' } });
  assert.equal(B.nextStep(bk({ st: 'done', toPay: 0 })), null);
});
test('money: received, to collect, held, cash with the team, advances to give back', () => {
  const m = B.bookingMoney([
    bk({ no: 1, st: 'done', toPay: 0, paidAt: '2026-12-26T09:00:00Z', how: 'cash', cashWith: 'w', advPaid: 100 }),
    bk({ no: 2, st: 'done' }), bk({ no: 3, advPaid: 200, toPay: 399 }), bk({ no: 4, st: 'cancelled', advPaid: 200, toPay: 0 }),
    bk({ no: 5, st: 'done', toPay: 0, paidAt: '2026-12-20T09:00:00Z' }),
  ], '2026-12-26');
  assert.deepEqual([m.received, m.collect, m.held, m.later, m.back], [499, 599, 200, 399, 200]);
  assert.equal(m.cash.get('w').amount, 499);
});
test('lists: order, filters, search', () => {
  const l = [bk({ no: 1, st: 'done', toPay: 0 }), bk({ no: 2, start: '2026-12-28T06:30:00Z' }), bk({ no: 3, st: 'new', name: 'Asha' }), bk({ no: 4 })];
  assert.deepEqual(B.sortBookings(l).map((b) => b.no), [3, 4, 2, 1]);
  const f = Object.fromEntries(B.FILTERS.map(([k, , g]) => [k, l.filter((b) => g(b, '2026-12-26')).length]));
  assert.deepEqual([f.all, f.new, f.today, f.next, f.owe, f.done], [4, 1, 3, 1, 0, 1]);
  assert.equal(B.findBookings(l, 'asha').length, 1); assert.equal(B.findBookings(l, '98765').length, 4); assert.equal(B.findBookings(l, '#2').length, 1);
});
test('who is free, and who does what', () => {
  const b = bk({ id: 'a' }); const w = { id: 'w', off: [] };
  const board = { bookings: [bk({ id: 'x', name: 'Ravi K', worker: { id: 'w' }, start: '2026-12-26T07:00:00Z' })], breaks: [] };
  assert.equal(B.personState(w, b, board), 'busy, Ravi');
  assert.equal(B.personState({ id: 'z', off: ['2026-12-26'] }, b, board), 'day off');
  assert.equal(B.personState({ id: 'z', off: [] }, b, { bookings: [], breaks: [{ worker: 'z', start: '2026-12-26T07:00:00Z', mins: 30 }] }), 'break');
  assert.equal(B.personState({ id: 'q', off: [] }, b, board), 'free');
  assert.deepEqual(B.skillsAfter({ skills: null }, 'b', false, ['a', 'b']), ['a']);
  assert.equal(B.skillsAfter({ skills: ['a'] }, 'b', true, ['a', 'b']), null);
  assert.equal(B.canDo({ skills: ['a'] }, ['a', 'b']), false);
});
test('messages carry the booking link and the right words', () => {
  assert.match(B.customerMessage(bk({ worker: { name: 'Sandeep More' } }), 'Sparkle', '2026-12-26'), /confirmed: AC service, Today, 12:00 pm, with Sandeep\.[^]*\/booking\/t/);
  assert.match(B.customerMessage(bk({ st: 'done' }), 'Sparkle'), /To pay: ₹599/);
  assert.match(B.customerMessage(bk({ st: 'working', extras: [{ k: 1, name: 'Gas', price: 800, ok: null }] }), 'Sparkle'), /only if you say yes/);
  assert.equal(B.waTo('9876543210', 'a b'), 'https://wa.me/919876543210?text=a%20b');
  assert.equal(B.waTo('', 'x'), '');
  assert.match(B.upiLink({ upi: 'shop@okaxis', name: 'Sparkle Home', amount: 599, no: 121 }), /^upi:\/\/pay\?pa=shop%40okaxis&pn=Sparkle%20Home&am=599.00&cu=INR&tn=Booking%20121$/);
  assert.equal(B.upiLink({ upi: 'not one', amount: 5 }), '');
  // Only a finished booking's own row; a customer who types "Booking 121" in a price request still shows.
  assert.ok(B.isBookingRow({ status: 'delivered', notes: 'Booking 121' }));
  assert.ok(!B.isBookingRow({ status: 'delivered', notes: 'Booking 121 please' })); assert.ok(!B.isBookingRow({ status: 'new', notes: 'Booking 121' }));
});
test('colours mix', () => assert.equal(B.mix('#ffffff', '#000000', 0.5), '#808080'));

test('booking-pay: only a real token, a real payment, and our own order for this booking', async () => {
  const token = '3f2b8c1e-1111-4222-8333-444455556666';
  assert.equal(readRequest(null), null); assert.equal(readRequest({ action: 'start', token: 'x' }), null); assert.equal(readRequest({ action: 'refund', token }), null);
  assert.deepEqual(readRequest({ action: 'check', token, amount: 1 }), { action: 'check', token, stay: false });
  assert.equal(readRequest({ action: 'start', token, stay: true }).stay, true, 'a hotel stay'); assert.equal(readRequest({ action: 'start', token, stay: 'yes' }).stay, false);
  const ok = { action: 'verify', token, razorpay_order_id: 'order_ABCdef123', razorpay_payment_id: 'pay_ABCdef123', razorpay_signature: 'a'.repeat(64) };
  assert.equal(readRequest(ok).paymentId, 'pay_ABCdef123');
  assert.equal(readRequest({ ...ok, razorpay_payment_id: '../orders' }), null);
  const info = { id: 'b1' };
  assert.deepEqual(paymentOf({ amount: 20000, notes: { booking_id: 'b1', purpose: 'booking_advance' } }, info), { kind: 'advance', rupees: 200 });
  assert.equal(paymentOf({ amount: 20000, notes: { booking_id: 'b2', purpose: 'booking_advance' } }, info), null, 'another booking’s payment');
  assert.equal(paymentOf({ amount: 20000, notes: { order_row_id: 'b1' } }, info), null, 'an order of the shop, not a booking');
  assert.deepEqual(paymentOf({ amount: 45000, notes: { booking_id: 'b1', purpose: 'stay_bill' } }, info, true), { kind: 'bill', rupees: 450 });
  assert.equal(paymentOf({ amount: 45000, notes: { booking_id: 'b1', purpose: 'stay_bill' } }, info), null, 'a hotel stay is not a job'); assert.equal(paymentOf({ amount: 1, notes: { booking_id: 'b1', purpose: 'booking_bill' } }, info, true), null);
  assert.equal(await hmacHex('s', 'm'), createHmac('sha256', 's').update('m').digest('hex'));
  assert.ok(sameText('ab', 'AB')); assert.ok(!sameText('ab', 'ac')); assert.ok(!sameText('ab', 'abc'));
  assert.equal(toPaise(399.5), 39950);
});
