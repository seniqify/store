// "They ask for a price": supabase/service-quotes-*.sql on a real Postgres (in
// memory), on top of the live booking rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { base, db, one, rpc, own, set, day, today, setCfg, phone, book, P, read } from './helpers/svc-db.mjs';

const EVENT = {
  businessName: 'Lotus Events',
  booking: { mode: 'quote', open: 600, close: 1200, off: [], ahead: 180, valid: 7, change: 24 },
  products: [P('stage', 'Wedding stage', 45000, 600, { pk: 's' }), P('bday', 'Birthday decoration', 9000, 480, { pk: 's', again: 12 }), P('gone', 'Old', 1, 60, { inStock: false })],
};
const ITEMS = [{ name: 'Stage with flowers', price: 9500 }, { name: 'Balloon arch', price: 3500 }];
const ask = (over = {}) => rpc('svc_ask', { p_slug: 'sparkle', p: { service: 'bday', d: day(10), guests: 60, wants: ['Balloon arch'], budget: '₹15,000 to ₹25,000', name: 'Neha Kulkarni', phone: phone(), area: 'Lotus Hall, Kothrud', note: 'Jungle theme', ...over } });
const qset = (id, action, p = {}) => own('svc_quote_set', { p_id: id, p_action: action, p });
const board = () => own('svc_board');
const quoteOf = async (token) => (await board()).quotes.find((q) => q.token === token);
const bookingOf = async (id) => (await board()).bookings.find((b) => b.id === id);
const see = (token) => rpc('svc_quote', { p_token: token });
const answer = (token, action, p = {}) => rpc('svc_quote_answer', { p_token: token, p_action: action, p });
const pushes = async () => { const p = (await db.query('select payload from public.push_outbox order by id desc limit 1')).rows[0].payload; return { title: p.title, body: p.body, url: p.url }; };
const clean = () => db.exec('delete from public.svc_quotes; delete from public.svc_bookings; delete from public.svc_breaks;');

test.before(async () => {
  await base();
  await db.exec(read('service-bookings-forward.sql'));
  await db.exec(read('service-quotes-forward.sql'));
  await db.exec(read('service-quotes-forward.sql'));      // twice: safe to run again
  await setCfg(EVENT);
  await own('svc_team_save', { p_action: 'add', p: { name: "Ganesh's team", job: '6 people' } });
  await own('svc_team_save', { p_action: 'add', p: { name: "Ravi's team", job: '4 people' } });
});

test('every line of the verify file passes', async () => {
  const rows = (await db.exec(read('service-quotes-verify.sql'))).at(-1).rows;
  assert.equal(rows.length, 7);
  for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
});

test('all the tests of part 1 pass with part 2 on top', () => {
  const env = { ...process.env, SVC_ON_TOP: 'service-quotes-forward.sql' };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', fileURLToPath(new URL('./service-bookings-db.test.mjs', import.meta.url))], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout.split('\n').filter((l) => /^not ok|error:|expected|actual/.test(l.trim())).slice(0, 12).join('\n'));
  assert.match(r.stdout, /# pass 14/);
});

test('free dates: closed days, today and taken teams count', async () => {
  await clean();
  const s = await rpc('svc_shop', { p_slug: 'sparkle' });
  assert.equal(s.rules.mode, 'quote'); assert.equal(s.next, null);
  assert.equal(s.days.from, today); assert.equal(s.days.left.length, 70);
  assert.equal(s.days.left[0], 0, 'today cannot be asked'); assert.equal(s.days.left[1], 2);
  await own('svc_add_event', { p: { name: 'Priya', title: 'Haldi', price: 15000, d: day(5) } });
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[5], 1);
  await own('svc_add_event', { p: { name: 'Amit', title: 'Reception', price: 35000, d: day(5) } });
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[5], 0);
  assert.match((await own('svc_add_event', { p: { name: 'Third', title: 'Reception', price: 35000, d: day(5) } })).ERROR, /No team is free/);
  const far = await rpc('svc_days', { p_slug: 'sparkle', p_from: day(150), p_days: 60 });
  assert.equal(far.left[0], 2); assert.equal(far.left[31], 0, 'after 180 days nothing can be booked');
  const team = (await board()).team[0];
  await own('svc_team_save', { p_action: 'off', p: { id: team.id, d: day(6) } });
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[6], 1);
  await own('svc_team_save', { p_action: 'off', p: { id: team.id, d: day(6) } });
});

test('a shop that quotes takes no direct booking, and part 1 shops take none by date', async () => {
  assert.match((await book({ ids: ['stage'], d: day(9) })).ERROR, /ask for a price/i);
  assert.equal(await rpc('svc_days', { p_slug: 'other' }), null);
  assert.match((await rpc('svc_ask', { p_slug: 'other', p: { service: 'ac', name: 'Neha', phone: phone(), area: 'Kothrud' } })).ERROR, /not taking requests/);
});

test('the whole way: ask, price, yes, work, bill, review', async () => {
  await clean();
  const a = await ask();
  assert.equal(a.st, 'ask'); assert.ok(a.token); assert.equal(a.items, undefined);
  assert.deepEqual(await pushes(), { title: 'Neha asked for a price', body: `Birthday decoration, ${new Date(`${day(10)}T00:00:00Z`).toUTCString().slice(0, 3)} ${Number(day(10).slice(8))} ${new Date(`${day(10)}T00:00:00Z`).toUTCString().slice(8, 11)}`, url: '/sparkle/manage?tab=quotes' });
  assert.equal((await ask({ phone: a.phone })).token, a.token, 'the same tap twice is one request');
  let q = await quoteOf(a.token);
  assert.deepEqual(q.wants, ['Balloon arch']); assert.equal(q.guests, 60);
  assert.equal((await own('svc_alerts')).filter((x) => x.kind === 'ask').length, 1);
  // The shop writes; the customer sees nothing of it until it is sent.
  await qset(q.id, 'save', { items: ITEMS, disc: 500, adv: 3000 });
  assert.equal((await see(a.token)).items, undefined);
  assert.match((await qset(q.id, 'send', { adv: 999999 })).ERROR, /advance is more/);
  assert.match((await qset(q.id, 'send', { items: [] })).ERROR, /Add what is included/);
  await qset(q.id, 'send', { items: ITEMS, disc: 500, adv: 3000 });
  assert.equal((await quoteOf(a.token)).seenAt, null);
  const v = await see(a.token);
  assert.equal(v.st, 'sent'); assert.equal(v.total, 12500); assert.equal(v.adv, 3000); assert.equal(v.shop.name, 'Lotus Events');
  assert.ok(!('id' in v) && !('seenAt' in v), 'nothing of the shop’s own notes');
  assert.ok((await quoteOf(a.token)).seenAt, 'the shop sees that it was opened');
  assert.match((await answer(a.token, 'yes', { total: 1 })).ERROR, /price has changed/);
  const y = await answer(a.token, 'yes', { total: 12500 });
  assert.equal(y.st, 'yes'); assert.ok(y.booking);
  assert.equal((await answer(a.token, 'yes', { total: 12500 })).booking, y.booking, 'a second yes changes nothing');
  q = await quoteOf(a.token);
  let b = await bookingOf(q.bookingId);
  assert.equal(b.st, 'confirmed'); assert.equal(b.title, 'Birthday decoration'); assert.equal(b.mode, 'quote');
  assert.equal(b.total, 12500); assert.equal(b.disc, 500); assert.equal(b.advDue, 3000); assert.equal(b.toPay, 12500); assert.equal(b.mins, 600);
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[10], 1);
  // No online payments here: the customer says it is paid, the shop marks it.
  await rpc('svc_change', { p_token: y.booking, p_action: 'saidadv', p: {} });
  b = await bookingOf(q.bookingId); assert.ok(b.advSaid); assert.match(b.news, /advance of ₹3,000 is paid/);
  assert.match((await set(b.id, 'advgot', {})).ERROR, /Paid by/);
  await set(b.id, 'advgot', { how: 'upi' });
  b = await bookingOf(b.id); assert.equal(b.advPaid, 3000); assert.equal(b.advHow, 'upi'); assert.equal(b.toPay, 9500);
  assert.match((await set(b.id, 'going')).ERROR, /not waiting/);
  await set(b.id, 'start'); await set(b.id, 'extra', { name: 'Extra lights', price: 1800 });
  await rpc('svc_change', { p_token: y.booking, p_action: 'extra', p: { k: '1', yes: true } });
  await set(b.id, 'finish'); await set(b.id, 'paid', { how: 'cash' });
  const o = await one('select * from public.orders order by created_at desc limit 1');
  assert.equal(Number(o.total), 14300); assert.equal(Number(o.subtotal), 14800); assert.equal(o.items.length, 3); assert.equal(o.items[0].productId, 'bday'); assert.equal(o.items[1].productId, undefined);
  assert.equal((await rpc('svc_booking', { p_token: y.booking })).canReview, true);
  assert.equal((await rpc('svc_change', { p_token: y.booking, p_action: 'review', p: { stars: 5, words: 'Lovely' } })).stars, 5);
});

test('with online payments the date is kept for 30 minutes and locked by the advance', async () => {
  await clean();
  await db.exec("insert into public.store_payment_accounts values ('sparkle', 'connected')");
  const a = await ask({ d: day(12) }); const q = await quoteOf(a.token);
  await qset(q.id, 'send', { items: ITEMS, adv: 3000 });
  const y = await answer(a.token, 'yes', {});
  assert.equal(y.st, 'paying'); assert.ok(y.booking);
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[12], 1);
  const id = (await one('select id from public.svc_bookings where token = $1', [y.booking])).id;
  let info = await rpc('svc_pay_info', { p_token: y.booking }, 'service_role');
  assert.deepEqual([info.kind, info.amount], ['advance', 3000]);
  // They leave without paying: the date is free again, the price still stands.
  await db.query("update public.svc_bookings set hold_until = now() - interval '1 minute' where id = $1", [id]);
  assert.equal((await see(a.token)).st, 'sent'); assert.equal((await see(a.token)).booking, null);
  assert.equal((await rpc('svc_days', { p_slug: 'sparkle' })).left[12], 2);
  const again = await answer(a.token, 'yes', {});
  assert.equal(again.st, 'paying'); assert.equal(again.booking, y.booking, 'the same booking, held again');
  assert.equal((await rpc('svc_paid_online', { p_id: id, p_kind: 'advance', p_amount: 3000, p_ref: 'pay_1' }, 'service_role')).ok, true);
  const b = await bookingOf(id);
  assert.equal(b.st, 'confirmed', 'no second yes needed, though bookings are confirmed by hand here'); assert.equal(b.advHow, 'online');
  const s = await quoteOf(a.token); assert.equal(s.st, 'yes'); assert.match(s.news, /paid ₹3,000 and locked the date/);
  await set(id, 'finish'); info = await rpc('svc_pay_info', { p_token: y.booking }, 'service_role');
  assert.deepEqual([info.kind, info.amount], ['bill', 10000]);
  // Said yes on the phone: confirmed at once, the advance can still be paid online.
  const c = await ask({ d: day(13) }); const qc = await quoteOf(c.token);
  await qset(qc.id, 'save', { items: ITEMS, adv: 2000 });
  const yes = await qset(qc.id, 'yes'); const bc = await bookingOf(yes.added);
  assert.equal(bc.st, 'confirmed'); assert.equal(bc.advDue, 2000);
  assert.equal((await rpc('svc_pay_info', { p_token: bc.token }, 'service_role')).kind, 'advance');
  await rpc('svc_paid_online', { p_id: bc.id, p_kind: 'advance', p_amount: 2000, p_ref: 'pay_2' }, 'service_role');
  const paid = await bookingOf(bc.id); assert.equal(paid.advPaid, 2000); assert.match(paid.news, /paid the advance of ₹2,000/); assert.equal(paid.st, 'confirmed');
  await db.exec('delete from public.store_payment_accounts');
});

test('two customers and one team: only one date is locked', async () => {
  await clean();
  await own('svc_add_event', { p: { name: 'Priya', title: 'Haldi', price: 15000, d: day(15) } });
  const [a, b] = [await ask({ d: day(15), name: 'First One' }), await ask({ d: day(15), name: 'Second One' })];
  for (const x of [a, b]) await qset((await quoteOf(x.token)).id, 'send', { items: ITEMS });
  assert.equal((await answer(a.token, 'yes')).st, 'yes');
  assert.match((await answer(b.token, 'yes')).ERROR, /just taken/);
  assert.match((await ask({ d: day(15) })).ERROR, /just taken/);
  assert.match((await qset((await quoteOf(b.token)).id, 'send', { items: ITEMS })).ERROR, /No team is free/);
  await qset((await quoteOf(b.token)).id, 'send', { items: ITEMS, d: day(16) });
  assert.equal((await answer(b.token, 'yes')).d, day(16));
});

test('change, reminder, lost, open again, too old', async () => {
  await clean();
  const a = await ask({ d: day(20) }); let q = await quoteOf(a.token);
  assert.match((await answer(a.token, 'yes')).ERROR, /making a new price/);
  await qset(q.id, 'send', { items: ITEMS });
  assert.match((await answer(a.token, 'change', { text: '' })).ERROR, /what should be different/);
  const c = await answer(a.token, 'change', { text: 'Without the arch, please' });
  assert.equal(c.st, 'ask'); assert.equal(c.change, 'Without the arch, please'); assert.equal(c.items, undefined);
  q = await quoteOf(a.token); assert.match(q.news, /asked for a change/); assert.equal(q.items.length, 2);
  await qset(q.id, 'send', { items: ITEMS.slice(0, 1) });
  q = await quoteOf(a.token); assert.equal(q.change, null); assert.equal(q.news, null);
  await db.query("update public.svc_quotes set valid_until = now() - interval '1 hour' where id = $1", [q.id]);
  assert.equal((await see(a.token)).st, 'late'); assert.match((await answer(a.token, 'yes')).ERROR, /too old/);
  await qset(q.id, 'nudge'); assert.equal((await see(a.token)).st, 'sent', 'a reminder gives a few more days');
  await qset(q.id, 'no', { why: 'Too costly' }); assert.equal((await see(a.token)).st, 'no');
  await qset(q.id, 'open'); assert.equal((await quoteOf(a.token)).st, 'ask');
  await qset(q.id, 'yes'); q = await quoteOf(a.token); assert.equal(q.st, 'yes');
  assert.match((await qset(q.id, 'no')).ERROR, /already closed/);
  await set(q.bookingId, 'cancel', { why: 'Family matter' }); assert.equal((await see(a.token)).st, 'off');
});

test('the shop writes its own price for somebody who called', async () => {
  await clean();
  const n = await qset(null, 'new'); let q = n.quotes.find((x) => x.id === n.opened);
  assert.equal(q.st, 'ask'); assert.equal(q.src, 'owner');
  assert.match((await qset(q.id, 'send', { items: ITEMS })).ERROR, /Choose the date/);
  assert.match((await qset(q.id, 'save', { phone: '123' })).ERROR, /10 digits/);
  await qset(q.id, 'send', { name: 'Kiran Shah', phone: '9820098200', service: 'Naming ceremony', serviceId: '', d: day(22), items: ITEMS });
  q = (await board()).quotes[0]; assert.equal(q.service, 'Naming ceremony'); assert.equal(q.serviceId, null); assert.equal(q.st, 'sent');
  assert.equal((await answer(q.token, 'yes')).st, 'yes');
  const b = await bookingOf((await board()).quotes[0].bookingId);
  assert.equal(b.lines[0].id, undefined); assert.equal(b.src, 'page');
});

test('an event moves to another date and takes whichever team is free', async () => {
  await clean();
  const one1 = await own('svc_add_event', { p: { name: 'Priya', title: 'Haldi', price: 15000, d: day(25), adv: 4000 } });
  const two = await own('svc_add_event', { p: { name: 'Amit', title: 'Reception', price: 35000, d: day(26) } });
  let b = await bookingOf(one1.added); const other = await bookingOf(two.added);
  assert.equal(b.advDue, 4000);
  assert.equal(b.worker.id, other.worker.id, 'both days start with the same team');
  await set(b.id, 'move', { d: day(26), m: 600 }); b = await bookingOf(b.id);
  assert.notEqual(b.worker.id, other.worker.id); assert.equal(b.st, 'confirmed');
  await own('svc_add_event', { p: { name: 'Third', title: 'Haldi', price: 15000, d: day(27) } });
  await own('svc_add_event', { p: { name: 'Fourth', title: 'Haldi', price: 15000, d: day(27) } });
  assert.match((await set(b.id, 'move', { d: day(27), m: 600 })).ERROR, /not free/);
  const r = await rpc('svc_change', { p_token: b.token, p_action: 'move', p: { d: day(29), m: 600 } });
  assert.match(r.ERROR, /call the shop/);
  assert.equal((await rpc('svc_booking', { p_token: b.token })).canMove, false);
});

test('a discount never goes below what is paid', async () => {
  await clean();
  const r = await own('svc_add_event', { p: { name: 'Priya', title: 'Haldi', price: 10000, d: day(25), adv: 4000 } });
  await set(r.added, 'advgot', { how: 'cash' });
  assert.match((await set(r.added, 'disc', { disc: 6001 })).ERROR, /more than what is left/);
  await set(r.added, 'disc', { disc: 1000 }); assert.equal((await bookingOf(r.added)).toPay, 5000);
  await set(r.added, 'finish'); await set(r.added, 'disc', { disc: 6000 });
  const b = await bookingOf(r.added); assert.equal(b.toPay, 0); assert.ok(b.paidAt); assert.equal(b.how, 'cash');
  const o = await one('select total, subtotal, paid_via from public.orders order by created_at desc limit 1');
  assert.deepEqual([Number(o.total), Number(o.subtotal), o.paid_via], [4000, 10000, 'seller']);
  assert.match((await set(r.added, 'disc', { disc: 0 })).ERROR, /already closed/);
});

test('money that comes while the price changes is never lost', async () => {
  await clean();
  const paid = (id, kind, amount, ref) => rpc('svc_paid_online', { p_id: id, p_kind: kind, p_amount: amount, p_ref: ref }, 'service_role');
  const r = await own('svc_add_event', { p: { name: 'Priya', title: 'Haldi', price: 10000, d: day(24), adv: 4000 } }); const id = r.added;
  assert.equal((await paid(id, 'advance', 10, 'pay_0')).ok, false, 'a wrong amount is refused');
  await set(id, 'advgot', { how: 'cash' });
  assert.deepEqual(await paid(id, 'advance', 4000, 'pay_1'), { ok: true, twice: true });
  assert.match((await bookingOf(id)).news, /Also paid the advance of ₹4,000 online/);
  await set(id, 'finish'); await rpc('svc_pay_started', { p_id: id, p_kind: 'bill', p_order: 'order_1' }, 'service_role');
  await set(id, 'disc', { disc: 500 });
  assert.match((await set(id, 'disc', { disc: 0 })).ERROR, /only go down/);
  assert.equal((await paid(id, 'bill', 100, 'pay_2')).ok, false);
  assert.equal((await paid(id, 'bill', 6000, 'pay_2')).ok, true, 'the full bill was open when the discount came');
  const b = await bookingOf(id); assert.ok(b.paidAt); assert.match(b.news, /₹500 more than the bill/);
});

test('the ready lists: names for customers, prices only for the shop and its team', async () => {
  await clean();
  assert.match((await own('svc_lists_save', { p: { picks: [{ name: 'Stage' }] } })).ERROR, /Write a price for Stage/);
  await own('svc_lists_save', { p: { picks: [{ name: 'Stage with flowers', price: 9500 }, { name: 'Transport and team', price: 2000, ask: false }] } });
  const b = await own('svc_lists_save', { p: { extras: [{ name: 'Extra lights', price: 1800 }] } });
  assert.equal(b.picks.length, 2, 'saving one list keeps the other'); assert.deepEqual(b.extras, [{ name: 'Extra lights', price: 1800 }]);
  const s = await rpc('svc_shop', { p_slug: 'sparkle' });
  assert.deepEqual(s.wants, ['Stage with flowers']); assert.ok(!JSON.stringify(s).includes('9500'));
  assert.deepEqual((await rpc('svc_work', { p_key: b.team[0].key })).extras, [{ name: 'Extra lights', price: 1800 }]);
  const r = await rpc('svc_lists_save', { p_slug: 'sparkle', p_hashed_pin: 'wrong', p: { picks: [] } }); assert.ok(r.REFUSED);
  assert.equal((await board()).picks.length, 2);
});

test('photos: who may add, how many, and who may take one off', async () => {
  await clean();
  const who = (by, key, id = null) => rpc('svc_photo_who', { p_by: by, p_key: key, p_id: id }, 'service_role');
  const add = (w, kind, file) => rpc('svc_photo_add', { p_what: w.what, p_id: w.id, p_who: w.who, p_kind: kind, p_file: file }, 'service_role');
  const a = await ask({ d: day(21) }); const q = await quoteOf(a.token);
  const wq = await who('quote', a.token); assert.deepEqual([wq.what, wq.slug, wq.left], ['quote', 'sparkle', 4]);
  await add(wq, null, 'sparkle/q/room-1.jpg'); assert.equal((await who('quote', a.token)).left, 3);
  assert.match((await add(wq, null, 'https://evil.example/x.jpg')).ERROR, /bad file/);
  await qset(q.id, 'yes', {}).then((r) => assert.match(r.ERROR, /price first/));
  await qset(q.id, 'save', { items: ITEMS }); await qset(q.id, 'yes');
  const b = await bookingOf((await quoteOf(a.token)).bookingId);
  assert.equal(b.photos[0].k, 'problem', 'the photo of the request goes with the job');
  assert.equal(await who('quote', a.token), null, 'a closed request takes no more photos');
  const key = (await board()).team.find((t) => t.id === b.worker.id).key; const other = (await board()).team.find((t) => t.id !== b.worker.id).key;
  assert.equal(await who('work', other, b.id), null, 'not somebody else’s job');
  await add(await who('work', key, b.id), 'before', 'sparkle/b/before-1.jpg');
  await add(await who('booking', b.token), 'after', 'sparkle/b/mine-1.jpg');
  let p = (await bookingOf(b.id)).photos; assert.deepEqual(p.map((x) => [x.by, x.k]), [['customer', 'problem'], ['worker', 'before'], ['customer', 'problem']]);
  const off = (w, file) => rpc('svc_photo_off', { p_what: 'booking', p_id: b.id, p_who: w, p_file: file }, 'service_role');
  assert.equal(await off('customer', 'sparkle/b/before-1.jpg'), false); assert.equal(await off('shop', 'sparkle/b/before-1.jpg'), true);
  p = (await bookingOf(b.id)).photos; assert.equal(p.length, 2);
  for (const n of [2, 3, 4]) await add(await who('booking', b.token), null, `sparkle/b/mine-${n}.jpg`);
  assert.ok((await who('booking', b.token)).left <= 0); assert.equal((await rpc('svc_booking', { p_token: b.token })).canPhoto, false);
  assert.ok((await rpc('svc_photo_who', { p_by: 'booking', p_key: b.token, p_id: null })).ERROR, 'closed to the browser');
});

test('home visits: a service without a fixed price is asked for, with a day and a time', async () => {
  await clean();
  await setCfg({});
  const a = await rpc('svc_ask', { p_slug: 'sparkle', p: { service: 'full', name: 'Asha Joshi', phone: phone(), area: 'Baner' } });
  assert.equal(a.st, 'ask'); assert.equal(a.d, null); const q = await quoteOf(a.token);
  assert.equal(q.mins, 300); assert.equal(q.m, 540);
  assert.match((await qset(q.id, 'send', { items: [{ name: 'Full home, 3 rooms', price: 6500 }] })).ERROR, /Choose the date/);
  await qset(q.id, 'send', { items: [{ name: 'Full home, 3 rooms', price: 6500 }], d: day(2), m: 600, mins: 240 });
  assert.equal((await answer(a.token, 'yes')).st, 'yes');
  const b = await bookingOf((await quoteOf(a.token)).bookingId);
  assert.equal(b.mode, 'visit'); assert.equal(b.mins, 240); assert.equal(b.st, 'confirmed'); assert.equal(b.title, 'Full home');
  await set(b.id, 'going'); assert.equal((await bookingOf(b.id)).st, 'going');
  await setCfg(EVENT);
});

test('limits: 3 open requests for one number, and a wrong PIN changes nothing', async () => {
  await clean();
  const ph = phone();
  for (const n of [30, 31, 32]) assert.equal((await ask({ phone: ph, d: day(n) })).st, 'ask');
  assert.match((await ask({ phone: ph, d: day(33) })).ERROR, /already has 3 requests/);
  const id = (await board()).quotes[0].id;
  assert.ok((await rpc('svc_quote_set', { p_slug: 'sparkle', p_hashed_pin: 'no', p_id: id, p_action: 'no', p: {} })).REFUSED);
  assert.ok((await rpc('svc_add_event', { p_slug: 'sparkle', p_hashed_pin: 'no', p: {} })).REFUSED);
  assert.match((await own('svc_quote_set', { p_id: id, p_action: 'no', p: {} }, 'other')).ERROR, /Turn bookings on|not found/);
  assert.equal((await board()).quotes.length, 3);
});

test('the rollback puts part 1 back exactly and keeps the data', async () => {
  const before = await one('select count(*)::int as n from public.svc_quotes');
  await db.exec(read('service-quotes-ROLLBACK.sql'));
  assert.equal((await one("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname ~ '^svc_'")).n, 39);
  assert.equal((await one('select count(*)::int as n from public.svc_quotes')).n, before.n);
  await setCfg({}); assert.equal((await rpc('svc_shop', { p_slug: 'sparkle' })).rules.mode, 'visit');
  await db.exec(read('service-quotes-forward.sql'));   // and it can go forward again
});
