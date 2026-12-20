// Cash on Delivery on or off (founder, 2026-12-11): a shop with live Razorpay
// can make customers pay online. A customer always has a way to order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canTurnCodOff, codTurnedOff, onlineOnly } from '../src/utils/codChoice.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const PL = { mode: 'pocketlink' };
const OWN = { mode: 'merchant', slug: 'brandshop', base: 'https://brand.com' };
const LIVE = { razorpay: true, mode: 'live' };
const OFF = { ...LIVE, codOff: true };

test('COD is on until the shop turns it off', () => {
  for (const p of [undefined, null, {}, LIVE, { ...LIVE, codOff: false }, { ...LIVE, codOff: 'true' }, { ...LIVE, codOff: 1 }]) {
    assert.equal(codTurnedOff(p), false, JSON.stringify(p));
    assert.equal(onlineOnly(p, { mode: PL }), false, JSON.stringify(p));
  }
  assert.equal(codTurnedOff(OFF), true);
  assert.equal(onlineOnly(OFF, { mode: PL }), true);
});

test('only with live Razorpay: not connected, disconnected or test mode keeps COD', () => {
  assert.equal(canTurnCodOff(LIVE), true);
  for (const p of [undefined, {}, { razorpay: false, mode: 'live' }, { razorpay: true, mode: 'test' }, { razorpay: true, mode: 'TEST' }]) {
    assert.equal(canTurnCodOff(p), false, JSON.stringify(p));
    assert.equal(codTurnedOff({ ...p, codOff: true }), false, JSON.stringify(p));
    assert.equal(onlineOnly({ ...p, codOff: true }, { mode: PL }), false, JSON.stringify(p));
  }
});

test('pickup can still be paid at the shop', () => {
  assert.equal(onlineOnly(OFF, { pickup: true, mode: PL }), false);
  assert.equal(onlineOnly(OFF, { pickup: false, mode: PL }), true);
});

test('on the shop\'s own domain COD stays until Razorpay approves that domain', () => {
  assert.equal(onlineOnly(OFF, { mode: OWN }), false, 'not approved: customers must still be able to order');
  assert.equal(onlineOnly({ ...OFF, razorpayDomains: ['brand.com'] }, { mode: OWN }), true);
  assert.equal(onlineOnly({ ...OFF, razorpayDomains: ['www.brand.com'] }, { mode: OWN }), false, 'another name of it does not count');
  assert.equal(onlineOnly({ ...OFF, razorpayDomains: ['brand.com'] }, { mode: PL }), true);
});

test('checkout: the forced choice, not the picked or remembered one, is what is priced, saved and paid', () => {
  const s = read('src/components/form/CustomerDetailsForm.jsx');
  assert.match(s, /const mustPayOnline = onlineOnly\(config\.payments, \{ pickup: isPickup \}\);\n/);
  // COD off wins over anything picked, an advance included (advance payment, 2026-12-20).
  assert.match(s, /const chosenPay = formData\.paymentMethod;\n\s*const payMethod = mustPayOnline \? 'online'\n/);
  assert.match(s, /const advOn\s+= [^;]*!mustPayOnline;/, 'no advance where COD is off');
  assert.match(s, /calcCartTotals\(cart, effConfig\.cart, payMethod\)/, 'no COD fee on an online order');
  assert.equal((s.match(/\.\.\.formData, paymentMethod: payMethod, (advanceAmount: advAmount, )?destination:/g) || []).length, 2, 'pickup and delivery both save it');
  assert.match(s, /const paysNow\s+= payMethod === 'online' \|\| payMethod === 'advance';/);
  assert.match(s, /if \(paysNow\) \{\n\s*try \{/, 'payment is taken');
  // The only reads of the picked method left: the choice itself, clearing a
  // remembered "online", and the old UPI / QR / bank hints.
  const reads = s.split('\n').filter((l) => l.includes('formData.paymentMethod')).map((l) => l.trim());
  assert.equal(reads.length, 6, reads.join('\n'));
  assert.doesNotMatch(s, /Tap Pay again[^`']*, or choose Cash on Delivery/, 'a failed payment never points at COD when it is off');
});

test('the shop page and product page stop promising COD', () => {
  assert.match(read('src/pages/Home.jsx'), /onlineOnly\(config\.payments\) \? '💳 Pay online' : '💵 COD available'/);
  assert.match(read('src/components/product/ProductDetail.jsx'), /onlineOnly\(config\?\.payments\)/);
});

test('reconnecting or disconnecting Razorpay keeps the shop\'s other payment settings', () => {
  const s = read('src/components/manage/PaymentsConnect.jsx');
  assert.equal((s.match(/const next = \{ \.\.\.\(config\.payments \|\| \{\}\), razorpay: (true|false)/g) || []).length, 2);
});
