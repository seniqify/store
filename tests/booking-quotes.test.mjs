// Prices, events and automatic messages of service shops: the shared rules (src/utils/booking.js,
// src/utils/bookingTemplates.js) and how the pages are connected. The database has its own tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as B from '../src/utils/booking.js';
import { BOOKING_TEMPLATES, TEMPLATE_FOOTER, templateName, previewMessage } from '../src/utils/bookingTemplates.js';
import { BOOKING_EVENTS, BOOKING_LANGS } from '../shared/booking-messages.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const shop = (booking) => ({ businessType: 'service', booking });
const day = (d, m = 0) => new Date(Date.parse(`${d}T00:00:00+05:30`) + m * 60000).toISOString();

test('every automatic message keeps to the rules of WhatsApp templates', () => {
  assert.deepEqual(Object.keys(BOOKING_TEMPLATES).sort(), [...BOOKING_EVENTS].sort());
  assert.ok(TEMPLATE_FOOTER.length <= 60);
  const names = new Set();
  for (const e of BOOKING_EVENTS) {
    const t = BOOKING_TEMPLATES[e];
    assert.equal(t.category, e === 'due' ? 'Marketing' : 'Utility', e);
    assert.match(t.link, e === 'price' ? /^quote\// : e === 'due' ? /\?again=/ : /^booking\//, e);
    for (const l of BOOKING_LANGS) {
      const body = t.body[l]; const at = `${e} ${l}`; names.add(templateName(e, l));
      const used = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((x) => Number(x[1]));
      assert.deepEqual([...new Set(used)].sort(), t.sample.map((_, i) => i + 1), `${at}: each sample is used`);
      assert.equal(used.length, t.sample.length, `${at}: once each`);
      assert.ok(!/^\s*\{\{|\}\}\s*$/.test(body), `${at}: does not start or end with a blank`);
      assert.ok(!/\{\{\d\}\}\s*\{\{/.test(body), `${at}: no two blanks side by side`);
      assert.ok(body.length <= 1024 && !/\n{3,}|\t| {4,}/.test(body), at);
      assert.ok(t.button[l].length <= 25, `${at}: button`);
      if (t.category === 'Utility') assert.ok(!/\b(offer|discount|sale|free)\b|ऑफर|छूट|सवलत|मोफत|मुफ्त/i.test(body), `${at}: nothing that sounds like an offer`);
      assert.match(templateName(e, l), /^[a-z0-9_]{1,60}$/);
    }
  }
  assert.equal(names.size, BOOKING_EVENTS.length * BOOKING_LANGS.length);
});
test('the shop sees the message with its own name', () => {
  const m = previewMessage('confirmed', 'en', { shopName: 'My Shop', service: 'Sofa cleaning' });
  assert.match(m.text, /with My Shop is confirmed/); assert.match(m.text, /Work: Sofa cleaning/); assert.ok(!/\{\{/.test(m.text));
  assert.match(previewMessage('going', 'hi', { shopName: 'My Shop' }).text, /\(My Shop\)/);
  assert.equal(previewMessage('nothing', 'en'), null);
});
test('which messages a shop has, and whether they are approved', () => {
  const list = (b) => B.messagesFor(shop(b)).map(([e]) => e);
  assert.ok(list({ mode: 'visit' }).includes('going'));
  for (const mode of ['shop', 'quote']) assert.ok(!list({ mode }).includes('going'), mode);
  assert.ok(list({ mode: 'quote' }).includes('price') && list({ mode: 'visit' }).includes('price'));
  assert.ok(!list({ mode: 'visit', parts: { quotes: false } }).includes('price'));
  const info = { ready: { confirmed: ['en', 'mr'], bill: ['en'] } };
  assert.deepEqual([B.messageReady(info, 'confirmed', 'mr'), B.messageReady(info, 'bill', 'mr'), B.messageReady(info, 'extra', 'en')], ['yes', 'english', 'no']);
});
test('parts can be switched off, but never the way the shop works', () => {
  assert.deepEqual(B.bookingParts(shop({ mode: 'visit' })), { calendar: true, team: true, quotes: true, back: true });
  assert.deepEqual(B.bookingParts(shop({ mode: 'shop', parts: { calendar: false, team: false, quotes: false, back: false } })), { calendar: false, team: false, quotes: false, back: false });
  assert.equal(B.bookingParts(shop({ mode: 'quote', parts: { quotes: false } })).quotes, true);
});
test('a price is checked before it goes out', () => {
  const ok = { name: 'Asha', items: [{ name: 'Stage', price: 9500 }, { name: 'Lights', price: 3800 }], disc: 300, adv: 3500, d: '2027-01-09' };
  assert.equal(B.quoteTotal(ok), 13000); assert.equal(B.quoteProblem(ok), '');
  for (const bad of [{ name: 'A' }, { items: [] }, { items: [{ name: 'Stage', price: 0 }] }, { items: [{ name: '', price: 5 }] }, { disc: 20000 }, { adv: 13001 }, { d: '' }]) assert.ok(B.quoteProblem({ ...ok, ...bad }), JSON.stringify(bad));
  assert.equal(B.quoteTotal({ items: [{ price: 100 }], disc: 500 }), 0);
  assert.deepEqual([13000, 900, 400, 0].map(B.suggestAdvance), [3500, 0, 0, 0]);
});
test('requests that wait for the shop come first', () => {
  const l = B.sortQuotes([{ st: 'no', at: '2027-01-05' }, { st: 'sent', at: '2027-01-04' }, { st: 'yes', at: '2027-01-06' }, { st: 'ask', at: '2027-01-01' }, { st: 'ask', at: '2027-01-02' }]);
  assert.deepEqual(l.map((q) => q.at.slice(-1)), ['2', '1', '4', '6', '5']);
  assert.ok(B.quoteState({ st: 'ask' }).open && B.quoteState({ st: 'ask', change: 'x' }).open && !B.quoteState({ st: 'sent' }).open);
  for (const st of ['ask', 'sent', 'late', 'paying', 'yes', 'off', 'no']) assert.ok(B.quoteState({ st }).label, st);
});
test('the message with the price names the work, the total and the page', () => {
  const m = B.quoteMessage({ name: 'Rohan Kale', service: 'Wedding stage', d: '2027-02-04', items: [{ price: 13300 }], disc: 0, token: 'abc', validUntil: day('2027-01-02', 1439) }, 'My Shop');
  assert.match(m, /^Hi Rohan, your price for Wedding stage on Thursday, 4 February is ready: ₹13,300\. It is good until 2 Jan\./);
  assert.match(m, /\/quote\/abc\n/);
});
test('free teams on a date: taken, away and not given to anybody yet', () => {
  const board = { team: [{ id: 'a', off: [] }, { id: 'b', off: ['2027-01-10'] }], breaks: [], bookings: [
    { st: 'confirmed', start: day('2027-01-09'), mins: 1440, worker: { id: 'a' } }, { st: 'cancelled', start: day('2027-01-09'), mins: 1440, worker: { id: 'b' } },
    { st: 'confirmed', start: day('2027-01-12'), mins: 2880 }] };
  assert.deepEqual(['2027-01-08', '2027-01-09', '2027-01-10', '2027-01-12', '2027-01-13', '2027-01-14'].map((d) => B.freeTeams(board, d)), [2, 1, 1, 1, 1, 2]);
});
test('names and places read well', () => {
  assert.deepEqual(['Ganesh\'s team', 'Asha Pai', '', null].map(B.firstName), ['Ganesh\'s team', 'Asha', '', '']);
  assert.equal(B.shopPlace('Shop 9, Karve Road, Pune', 'Pune'), 'Shop 9, Karve Road, Pune');
  assert.equal(B.shopPlace('Shop 9, Karve Road', 'Pune'), 'Shop 9, Karve Road, Pune');
  assert.equal(B.shopPlace('', 'Pune'), 'Pune'); assert.equal(B.shopPlace(undefined, undefined), '');
  assert.equal(B.stepLabel('working', true), 'Setting up'); assert.equal(B.stepLabel('working'), 'Working');
});
test('alerts say what happened and open the right place', () => {
  assert.deepEqual(['ask', 'answer', 'new', 'said'].map((kind) => B.alertTab({ kind })), ['quotes', 'quotes', 'bookings', 'bookings']);
  assert.deepEqual(B.alertWords({ kind: 'ask', name: 'Aarti Joshi', what: 'Birthday decoration', start: '2027-01-09' }, '2026-12-26', 'quote'), { title: 'Aarti asked for a price', detail: 'Birthday decoration, Sat 9 Jan' });
  assert.equal(B.alertWords({ kind: 'ask', name: 'Kiran', what: 'Full home' }, '2026-12-26').detail, 'Full home');
});
test('wiring: the price page, its name kept free, the sections and the photo way', () => {
  assert.match(read('src/App.jsx'), /path="\/quote\/:token"/);
  for (const f of ['src/utils/slugify.js', 'api/render.js']) for (const w of ['booking', 'quote', 'work']) assert.match(read(f), new RegExp(`'${w}'`), `${f} ${w}`);
  const area = read('src/components/manage/booking/BookingArea.jsx');
  assert.match(area, /quotes: QuotesTab, whatsapp: MessagesTab/); assert.match(area, /rules\.mode === 'quote' \? EventCal/);
  // Customers' photos never go straight into storage from the browser.
  for (const f of ['src/components/booking/photos.jsx', 'src/components/booking/sendPhotos.js', 'src/utils/bookingService.js']) assert.ok(!/\.(upload|remove|createSignedUploadUrl)\(/.test(read(f)), f);
  assert.match(read('src/utils/bookingService.js'), /booking-photo/);
  // The rates of a shop's ready list are private: they never go into the public settings.
  const sql = read('supabase/service-quotes-forward.sql');
  assert.match(sql, /svc_lists\s+enable row level security/); assert.match(sql, /revoke all on [^;]*public\.svc_lists from public, anon, authenticated/);
  assert.match(read('src/components/manage/booking/RulesTab.jsx'), /book\.lists\(/);
});
