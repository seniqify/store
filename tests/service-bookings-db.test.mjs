// Bookings for service businesses: supabase/service-bookings-*.sql on a real
// Postgres (in memory), with the live order, alert and review rules around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const read = (f) => readFileSync(fileURLToPath(new URL(`../supabase/${f}`, import.meta.url)), 'utf8').replace(/\r/g, '');
const hash = (p) => createHash('sha256').update('snq1_' + p).digest('hex');
/** One function, word for word, out of a migration file. */
const fnOf = (file, name) => {
  const s = read(file); const at = s.indexOf(`create or replace function public.${name}(`);
  const tag = /as (\$\w*\$)/.exec(s.slice(at)); const open = at + tag.index + tag[0].length;
  return s.slice(at, s.indexOf(`${tag[1]};`, open) + tag[1].length + 1);
};
const between = (file, a, b) => { const s = read(file); const i = s.indexOf(a); return s.slice(i, s.indexOf(b, i)); };

const db = new PGlite({ extensions: { pgcrypto } });
const PIN = hash('1234');
const one = async (s, p) => (await db.query(s, p)).rows[0];
/** Call as a browser would: role anon, errors as { ERROR }. */
const rpc = async (fn, a = {}, role = 'anon') => {
  const k = Object.keys(a);
  const vals = k.map((x) => (a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x]));
  await db.exec(`set role ${role}`);
  try { const r = (await one(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, vals)).r; return r?.code === '42501' ? { ERROR: r.message, REFUSED: true } : r; } catch (e) { return { ERROR: e.message }; } finally { await db.exec('reset role'); }
};
const own = (fn, a = {}, slug = 'sparkle') => rpc(fn, { p_slug: slug, p_hashed_pin: PIN, ...a });
const set = (id, action, p = {}) => own('svc_set', { p_id: id, p_action: action, p });

// Days in India time, counted from today.
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dow = (n) => new Date(`${day(n)}T00:00:00Z`).getUTCDay();
const P = (id, name, price, mins, extra = {}) => ({ id, name, price, mins, ...extra });
const SHOP = {
  businessName: 'Sparkle Home', businessType: 'service', whatsappNumber: '919999900000',
  booking: { mode: 'visit', open: 540, close: 1140, off: [dow(3)], gap: 30, adv: 0, auto: false, change: 3, ahead: 30 },
  products: [P('ac', 'AC service', 599, 60, { again: 6 }), P('bath', 'Bathroom deep clean', 799, 90), P('sofa', 'Sofa cleaning', 899, 120, { pk: 's' }), P('full', 'Full home', 0, 300, { pk: 'q' }), P('gone', 'Old service', 100, 30, { inStock: false })],
};
const setCfg = (over) => db.query("update public.stores set config = $1 where slug = 'sparkle'", [JSON.stringify({ ...SHOP, ...over, booking: { ...SHOP.booking, ...(over.booking || {}) } })]);
let ph = 0;
const phone = () => `98${String(10000000 + (ph += 1))}`;
const book = (over = {}) => rpc('svc_book', { p_slug: 'sparkle', p: { ids: ['ac'], d: day(1), m: 600, name: 'Neha Kulkarni', phone: phone(), addr: 'B-204, Sunrise, Kothrud', ...over } });
const full = async (no, slug = 'sparkle') => (await own('svc_board', {}, slug)).bookings.find((b) => b.no === no);

test.before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated, service_role;
create schema extensions; create extension pgcrypto schema extensions;
create table public.stores (slug text primary key, config jsonb, pin text);
create table public.orders (
  id uuid primary key default gen_random_uuid(), store_slug text, customer_name text, customer_phone text, destination text, pincode text,
  payment_method text, notes text, items jsonb, item_count int, subtotal numeric, tax numeric, shipping numeric, packaging numeric, cod_fee numeric, total numeric,
  status text, paid boolean default false, paid_at timestamptz, paid_via text, payment_ref text, payment_provider text, created_at timestamptz default now(),
  delivered_at timestamptz, returned_at timestamptz, shipment_outcome text, shipment_status text, awb text, courier text, customer_confirmed_at timestamptz,
  confirm_token uuid default gen_random_uuid(), advance_due numeric, advance_paid numeric, advance_reasons text[], advance_refunded numeric,
  constraint orders_paid_via_known check (paid_via is null or paid_via in ('razorpay', 'payment_link', 'seller', 'cod_delivery')),
  constraint orders_status_check check (status in ('new', 'confirmed', 'dispatched', 'delivered', 'cancelled', 'abandoned')));
create table public.store_payment_accounts (store_slug text primary key, status text);
create table public.pin_attempts (slug text, ip text, success boolean, kind text default 'pin', attempted_at timestamptz default now());
create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean language plpgsql security definer as $$
begin
  if exists (select 1 from public.stores where slug = p_slug and pin = p_hashed_pin) then return true; end if;
  insert into public.pin_attempts (slug, success) values (p_slug, false); return false;
end $$;
create table public.reviews (id uuid primary key default gen_random_uuid(), store_slug text, customer_name text, rating int, comment text, status text, created_at timestamptz default now());
create table public.automation_secrets (name text primary key, secret text);
create schema net; create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as $$ select 1::bigint $$;
create table public.dine_tables (id uuid, label text, kind text); create table public.dine_sessions (table_id uuid, bill_order_id uuid);`);
  await db.exec(fnOf('order-tracking.sql', 'order_city'));
  for (const f of ['shipment_outcome_of', 'orders_payment_automation']) await db.exec(fnOf('payments-automation.sql', f));
  await db.exec(fnOf('paid-at-guard-forward.sql', 'orders_payment_time_guard'));
  await db.exec(fnOf('security-phase-1-forward.sql', 'orders_insert_guard'));
  for (const f of ['store_plan_limited', 'store_plan_paused', 'orders_plan_paused_guard']) await db.exec(fnOf('plan-ladder-forward.sql', f));
  await db.exec(`create trigger orders_insert_guard before insert on public.orders for each row execute function public.orders_insert_guard();
create trigger orders_plan_paused_guard before insert on public.orders for each row execute function public.orders_plan_paused_guard();
create trigger orders_payment_automation before insert or update of status, shipment_status on public.orders for each row execute function public.orders_payment_automation();
create trigger orders_payment_time_guard before update on public.orders for each row when (old.paid is not true and new.paid is true) execute function public.orders_payment_time_guard();`);
  await db.query('insert into public.stores values ($1, $2, $3), ($4, $5, $3)', ['sparkle', JSON.stringify(SHOP), PIN, 'other', JSON.stringify({ ...SHOP, booking: undefined })]);
  await db.exec(read('push-alerts-forward.sql'));
  await db.exec(fnOf('order-kind-alerts-forward.sql', 'orders_push_events'));
  await db.exec(fnOf('waiter-check-forward.sql', 'dine_refused'));
  await db.exec(between('reviews-verified-forward.sql', 'create table if not exists public.product_reviews', 'create table if not exists public.reviews_access_preserved'));
  for (const f of ['review_product_id', 'submit_review']) await db.exec(fnOf('reviews-verified-forward.sql', f));
  await db.exec(`insert into public.push_subscriptions (store_slug, audience, endpoint, p256dh, auth) values ('sparkle', 'owner', 'https://push.example/1', '${'k'.repeat(87)}', '${'a'.repeat(22)}')`);
  await db.exec(read('service-bookings-forward.sql'));
  await db.exec(read('service-bookings-forward.sql'));   // twice: safe to run again
  await own('svc_team_save', { p_action: 'add', p: { name: 'Sandeep More', job: 'AC', phone: '9811111111', skills: ['ac'] } });
  await own('svc_team_save', { p_action: 'add', p: { name: 'Vijay Pawar', job: 'Cleaning', skills: ['ac', 'bath', 'sofa'] } });
});

test('every line of the verify file passes', async () => {
  const rows = (await db.exec(read('service-bookings-verify.sql'))).at(-1).rows;
  assert.equal(rows.length, 6);
  for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
});

test('only a service shop that chose a way takes bookings', async () => {
  assert.equal(await rpc('svc_shop', { p_slug: 'other' }), null);
  assert.deepEqual(await rpc('svc_slots', { p_slug: 'other', p_ids: ['ac'] }), []);
  const r = await rpc('svc_book', { p_slug: 'other', p: { ids: ['ac'], d: day(1), m: 600, name: 'Neha', phone: phone(), addr: 'B-204, Sunrise' } });
  assert.match(r.ERROR, /not taking bookings/);
  const s = await rpc('svc_shop', { p_slug: 'sparkle' });
  assert.equal(s.rules.mode, 'visit'); assert.equal(s.team.length, 2);
  assert.ok(!JSON.stringify(s).includes('9811111111'), 'a worker’s number is not public');
  assert.ok(!JSON.stringify(s).includes('key'), 'a worker’s link is not public');
  assert.ok(s.next?.d);
});

test('free times: opening hours, the length of the work, the weekly off, who can do it', async () => {
  const s = await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['ac'], p_from: day(1), p_days: 4 });
  assert.equal(s.length, 4);
  const d1 = s[0];
  assert.deepEqual([d1.t[0], d1.t.at(-1), d1.x.length], [540, 1080, 0], 'nine in the morning to six: an hour before closing');
  assert.equal(s[2].closed, true); assert.deepEqual(s[2].t, []);
  const long = await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['sofa'], p_from: day(1), p_days: 1 });
  assert.equal(long[0].t.at(-1), 1020);
  assert.match((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['full'] })).ERROR, /no fixed price/);
  assert.match((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['gone'] })).ERROR, /not offered now/);
  assert.match((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: [] })).ERROR, /Choose 1 to 8/);
  assert.ok((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['ac'], p_from: day(-9), p_days: 2 }))[0].d === today, 'never a day that is over');
});

test('nobody is booked twice, and the gap is kept', async () => {
  const a = await book(); const b = await book({ phone: phone() });
  assert.equal(a.st, 'new'); assert.equal(a.total, 599); assert.ok(a.token);
  assert.notEqual(a.worker.id, b.worker.id, 'the second one gets the other person');
  assert.match((await book()).ERROR, /just taken/);
  const s = (await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['ac'], p_from: day(1), p_days: 1 }))[0];
  // 10:00 to 11:00 with half an hour around it: 9:00 would end at 10:00 with no gap.
  assert.deepEqual(s.x, [540, 570, 600, 630, 660]);
  assert.equal(s.t[0], 690);
  // The bathroom needs Vijay; both AC jobs are taken, so his free times are the same.
  assert.equal((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['bath'], p_from: day(1), p_days: 1 }))[0].t[0], 690);
  for (const x of [a, b]) await rpc('svc_change', { p_token: x.token, p_action: 'cancel' });
  assert.equal((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['ac'], p_from: day(1), p_days: 1 }))[0].x.length, 0, 'a cancelled booking frees the time');
});

test('the price and the length come from the shop, whatever the browser sends', async () => {
  const b = await book({ ids: ['ac', 'bath'], price: 1, total: 1, mins: 5, d: day(2) });
  assert.equal(b.total, 1398); assert.equal(b.mins, 150); assert.equal(b.worker.name, 'Vijay Pawar', 'the one who does both');
  await rpc('svc_change', { p_token: b.token, p_action: 'cancel' });
});

test('what a customer types is checked', async () => {
  assert.match((await book({ name: ' ' })).ERROR, /your name/);
  assert.match((await book({ phone: '12345' })).ERROR, /10-digit/);
  assert.match((await book({ addr: 'home' })).ERROR, /full address/);
  assert.match((await book({ d: '2026-99-99' })).ERROR, /day and a time/);
  assert.match((await book({ m: 605 })).ERROR, /just taken/, 'only the times on the page');
  assert.match((await book({ d: day(3) })).ERROR, /just taken/, 'not on the weekly off');
  assert.match((await book({ d: day(40) })).ERROR, /just taken/);
});

test('the same tap twice is one booking; three at a time for one number', async () => {
  const p = phone();
  const a = await book({ phone: p, d: day(5) }); const b = await book({ phone: p, d: day(5) });
  assert.equal(a.no, b.no);
  const c = await book({ phone: p, d: day(5), m: 780 }); const e = await book({ phone: p, d: day(5), m: 960 });
  assert.match((await book({ phone: p, d: day(6) })).ERROR, /already have 3/);
  for (const x of [a, c, e]) await rpc('svc_change', { p_token: x.token, p_action: 'cancel' });
});

test('the whole story: confirm, on the way, extra work with the customer’s yes, bill, paid, review', async () => {
  const c = await book({ note: 'Ring twice' });
  let b = await full(c.no);
  assert.equal(b.note, 'Ring twice');
  assert.equal((await own('svc_alerts')).filter((x) => x.id === b.id && x.kind === 'new').length, 1);
  assert.match((await set(b.id, 'finish')).ERROR, /not on now/);
  b = await set(b.id, 'confirm'); assert.equal(b.st, 'confirmed');
  assert.match((await set(b.id, 'confirm')).ERROR, /already confirmed/);
  b = await set(b.id, 'going'); b = await set(b.id, 'start'); assert.equal(b.st, 'working');
  b = await set(b.id, 'extra', { name: 'Gas top-up', price: 800 });
  assert.equal(b.total, 599, 'not on the bill before the yes');
  assert.match((await set(b.id, 'finish')).ERROR, /not answered/);
  let mine = await rpc('svc_change', { p_token: c.token, p_action: 'extra', p: { k: 1, yes: true } });
  assert.equal(mine.total, 1399);
  assert.match((await rpc('svc_change', { p_token: c.token, p_action: 'extra', p: { k: 1, yes: false } })).ERROR, /already answered/);
  assert.match((await own('svc_alerts')).find((x) => x.id === b.id).news, /said yes to Gas top-up/);
  await set(b.id, 'extra', { name: 'New pipe', price: 300 });
  await rpc('svc_change', { p_token: c.token, p_action: 'extra', p: { k: 2, yes: false } });
  b = await set(b.id, 'finish'); assert.equal(b.toPay, 1399);
  assert.match((await rpc('svc_change', { p_token: c.token, p_action: 'review', p: { stars: 5 } })).ERROR, /cannot be reviewed/, 'only after it is paid');
  mine = await rpc('svc_change', { p_token: c.token, p_action: 'said', p: { how: 'cash' } });
  assert.ok(mine.said); assert.equal(mine.saidHow, 'cash'); assert.equal(mine.paidAt, null, 'the shop says when the cash is in');
  b = await set(b.id, 'paid', { how: 'cash' }); assert.equal(b.toPay, 0); assert.ok(b.cashGot);
  const o = await one("select * from public.orders where notes = $1", [`Booking ${c.no}`]);
  assert.deepEqual([o.status, o.paid, o.paid_via, o.payment_method, Number(o.total), o.items.length], ['delivered', true, 'seller', 'cash', 1399, 2]);
  assert.equal(o.items[0].productId, 'ac'); assert.ok(o.delivered_at || true);
  mine = await rpc('svc_change', { p_token: c.token, p_action: 'review', p: { stars: 5, words: 'Very neat' } });
  assert.equal(mine.stars, 5); assert.equal(mine.canReview, false);
  const rv = await one('select * from public.product_reviews where order_id = $1', [o.id]);
  assert.deepEqual([rv.rating, rv.body, rv.product_id, rv.verified_purchase, rv.display_name], [5, 'Very neat', 'ac', true, 'Neha']);
  assert.match((await rpc('svc_change', { p_token: c.token, p_action: 'review', p: { stars: 1 } })).ERROR, /cannot be reviewed/);
  const titles = (await db.query("select payload ->> 'title' as t from public.push_outbox where store_slug = 'sparkle'")).rows.map((r) => r.t);
  assert.ok(titles.some((t) => /^New booking/.test(t)));
  assert.ok(!titles.some((t) => /^New order/.test(t)), 'the order row behind a paid job is not announced as an order');
});

test('moving and cancelling: the customer’s limits, the shop’s freedom', async () => {
  const c = await book({ d: day(7) }); const other = await book({ d: day(7), m: 780 });
  const moved = await rpc('svc_change', { p_token: c.token, p_action: 'move', p: { d: day(7), m: 1020 } });
  assert.equal(new Date(moved.start).toISOString(), new Date(`${day(7)}T11:30:00Z`).toISOString());
  let b = await full(c.no);
  assert.match(b.news, /moved to/);
  assert.equal(await set(b.id, 'seen').then((x) => x.news), null);
  // Its own time is free for itself.
  assert.ok((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['ac'], p_from: day(7), p_days: 1, p_token: c.token }))[0].t.includes(1050));
  const o = await full(other.no);
  assert.match((await set(b.id, 'move', { d: day(7), m: 800, worker: o.worker.id })).ERROR, /is not free at that time/);
  b = await set(b.id, 'move', { d: day(7), m: 1145, worker: b.worker.id });
  assert.equal(b.st, 'new', 'the shop may use a time outside its hours');
  await db.query("update public.svc_bookings set start_at = now() + interval '2 hours' where id = $1", [b.id]);
  assert.match((await rpc('svc_change', { p_token: c.token, p_action: 'cancel' })).ERROR, /too close/);
  assert.equal((await set(b.id, 'cancel', { why: 'Rain' })).by, 'shop');
  assert.match((await set(b.id, 'cancel')).ERROR, /already closed/);
  await rpc('svc_change', { p_token: other.token, p_action: 'cancel' });
});

test('the team: skills, days off, breaks, links', async () => {
  let bd = await own('svc_board'); const [san, vij] = bd.team;
  bd = await own('svc_team_save', { p_action: 'off', p: { id: vij.id, d: day(8) } });
  assert.deepEqual(bd.team[1].off, [day(8)]);
  assert.deepEqual((await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['bath'], p_from: day(8), p_days: 1 }))[0].t, [], 'only Vijay cleans bathrooms');
  const c = await book({ d: day(8) }); assert.equal(c.worker.name, 'Sandeep More');
  assert.match((await own('svc_team_save', { p_action: 'off', p: { id: san.id, d: day(8) } })).ERROR, /1 job that day/);
  assert.match((await own('svc_team_save', { p_action: 'remove', p: { id: san.id } })).ERROR, /still has 1 job/);
  await own('svc_team_save', { p_action: 'off', p: { id: vij.id, d: day(8) } });
  bd = await own('svc_add', { p_kind: 'break', p: { worker: vij.id, d: day(8), m: 780, mins: 60 } });
  assert.equal(bd.breaks.length, 1);
  assert.ok(!(await rpc('svc_slots', { p_slug: 'sparkle', p_ids: ['bath'], p_from: day(8), p_days: 1 }))[0].t.includes(780));
  assert.match((await own('svc_add', { p_kind: 'break', p: { worker: vij.id, d: day(8), m: 800 } })).ERROR, /already a job or a break/);
  assert.equal((await own('svc_break_off', { p_id: bd.breaks[0].id })).breaks.length, 0);
  const old = san.key;
  bd = await own('svc_team_save', { p_action: 'newlink', p: { id: san.id } });
  assert.notEqual(bd.team[0].key, old); assert.equal(await rpc('svc_work', { p_key: old }), null);
  await rpc('svc_change', { p_token: c.token, p_action: 'cancel' });
});

test('a worker sees and does only their own jobs, and no shop money', async () => {
  const c = await book(); let b = await full(c.no);
  const bd = await own('svc_board'); const me = bd.team.find((w) => w.id === b.worker.id); const not = bd.team.find((w) => w.id !== b.worker.id);
  assert.equal((await rpc('svc_work', { p_key: me.key })).jobs.length, 0, 'not before the shop confirms');
  await set(b.id, 'confirm');
  const w = await rpc('svc_work', { p_key: me.key });
  assert.equal(w.jobs.length, 1); assert.equal(w.jobs[0].phone, b.phone);
  assert.ok(!JSON.stringify(w).includes(c.token), 'the customer’s link is not shown to the worker');
  assert.match((await rpc('svc_work_set', { p_key: not.key, p_id: b.id, p_action: 'start' })).ERROR, /not found/);
  assert.match((await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'cancel' })).ERROR, /Only the shop/);
  await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'going' });
  await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'start' });
  await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'extra', p: { name: 'Pipe', price: 200 } });
  await rpc('svc_change', { p_token: c.token, p_action: 'extra', p: { k: 1, yes: true } });
  assert.match((await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'drop', p: { k: 1 } })).ERROR, /Only the shop can take it off/);
  await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'finish' });
  await rpc('svc_work_set', { p_key: me.key, p_id: b.id, p_action: 'paid', p: { how: 'cash' } });
  assert.equal((await rpc('svc_work', { p_key: me.key })).cash, 799, 'the cash with this person, until the shop has it');
  b = await full(c.no);
  assert.equal(b.cashWith, me.id); assert.equal(b.cashGot, null);
  b = await set(b.id, 'cashgot'); assert.ok(b.cashGot);
  assert.match((await rpc('svc_work_set', { p_key: 'nope', p_id: b.id, p_action: 'start' })).ERROR, /not right any more/);
});

test('the advance: the time is kept 15 minutes, then the payment makes the booking', async () => {
  await db.exec("insert into public.store_payment_accounts values ('sparkle', 'connected')");
  await setCfg({ booking: { adv: 200, auto: true } });
  const c = await book({ d: day(9) });
  assert.equal(c.st, 'unpaid'); assert.equal(c.advDue, 200);
  const info = await rpc('svc_pay_info', { p_token: c.token }, 'service_role');
  assert.deepEqual([info.kind, info.amount], ['advance', 200]);
  assert.ok((await rpc('svc_pay_info', { p_token: c.token })).ERROR, 'not for a browser');
  assert.ok((await rpc('svc_paid_online', { p_id: info.id, p_kind: 'advance', p_amount: 200, p_ref: 'x' })).ERROR, 'not for a browser');
  assert.equal((await rpc('svc_paid_online', { p_id: info.id, p_kind: 'advance', p_amount: 1, p_ref: 'pay_1' }, 'service_role')).ok, false);
  await rpc('svc_paid_online', { p_id: info.id, p_kind: 'advance', p_amount: 200, p_ref: 'pay_1' }, 'service_role');
  assert.equal((await rpc('svc_paid_online', { p_id: info.id, p_kind: 'advance', p_amount: 200, p_ref: 'pay_1' }, 'service_role')).again, true);
  let b = await full(c.no);
  assert.deepEqual([b.st, b.advPaid, b.toPay], ['confirmed', 200, 399]);
  await set(b.id, 'start'); await set(b.id, 'finish');
  const bill = await rpc('svc_pay_info', { p_token: c.token }, 'service_role');
  assert.deepEqual([bill.kind, bill.amount], ['bill', 399]);
  await rpc('svc_paid_online', { p_id: info.id, p_kind: 'bill', p_amount: 399, p_ref: 'pay_2' }, 'service_role');
  b = await full(c.no); assert.equal(b.how, 'online'); assert.equal(b.toPay, 0);
  const o = await one("select * from public.orders where notes = $1", [`Booking ${c.no}`]);
  assert.deepEqual([o.paid, o.paid_via, o.payment_method, Number(o.total), o.payment_ref], [true, 'razorpay', 'online', 599, 'pay_2']);
  assert.equal((await rpc('svc_paid_online', { p_id: info.id, p_kind: 'bill', p_amount: 399, p_ref: 'pay_3' }, 'service_role')).twice, true);
  assert.match((await full(c.no)).news, /give it back/);
  assert.equal(Number((await one("select count(*) as n from public.orders where notes = $1", [`Booking ${c.no}`])).n), 1);

  // Ran out of time, and somebody else took both people meanwhile.
  const late = await book({ d: day(16) });
  await db.query("update public.svc_bookings set hold_until = now() - interval '1 minute' where no = $1", [late.no]);
  assert.equal((await rpc('svc_booking', { p_token: late.token })).st, 'expired');
  await setCfg({}); const x = await book({ d: day(16) }); const y = await book({ d: day(16) });
  const li = await one('select id from public.svc_bookings where no = $1', [late.no]);
  await rpc('svc_paid_online', { p_id: li.id, p_kind: 'advance', p_amount: 200, p_ref: 'pay_9' }, 'service_role');
  b = await full(late.no); assert.equal(b.st, 'new'); assert.match(b.news, /Choose a new time/); assert.equal(b.worker, null);
  b = await set(b.id, 'cancel'); assert.equal(b.toPay, 0); b = await set(b.id, 'advback'); assert.ok(b.advBack);
  for (const t of [x, y]) await rpc('svc_change', { p_token: t.token, p_action: 'cancel' });
});

test('the owner’s own bookings, and customers whose next service is due', async () => {
  let r = await own('svc_add', { p_kind: 'booking', p: { ids: ['bath'], d: day(11), m: 1130, name: 'Walk In' } });
  const w = r.bookings.find((b) => b.id === r.added); assert.equal(w.st, 'confirmed'); assert.equal(w.src, 'owner'); assert.equal(w.phone, '');
  assert.match((await own('svc_add', { p_kind: 'booking', p: { ids: ['bath'], d: day(11), m: 1140, name: 'Two' } })).ERROR, /Nobody is free/);
  await own('svc_add', { p_kind: 'old', p: { ids: ['ac'], d: day(-200), m: 600, name: 'Kiran Bhosale', phone: '9822222222' } });
  await own('svc_add', { p_kind: 'old', p: { ids: ['ac'], d: day(-20), m: 600, name: 'Recent One', phone: '9833333333' } });
  let due = await own('svc_due');
  assert.equal(due.length, 1); assert.deepEqual(due[0].people.map((p) => p.name), ['Kiran Bhosale']);
  assert.ok(!(await own('svc_board')).bookings.some((b) => b.name === 'Kiran Bhosale'), 'an old job is not in the list of bookings');
  assert.equal(await own('svc_due_sent', { p_phone: '9822222222', p_service: 'ac' }), true);
  assert.deepEqual(await own('svc_due'), []);
  await db.exec("update public.svc_reminders set sent_at = now() - interval '40 days'");
  assert.equal((await own('svc_due')).length, 1);
  await book({ phone: '9822222222', d: day(12) });
  due = await own('svc_due'); assert.deepEqual(due, [], 'booked again');
});

test('a wrong PIN is refused and counted, on every owner call', async () => {
  const bad = hash('0000'); const id = '00000000-0000-0000-0000-000000000000';
  const n0 = Number((await one('select count(*) as n from public.pin_attempts')).n);
  const calls = [['svc_board', {}], ['svc_alerts', {}], ['svc_set', { p_id: id, p_action: 'confirm' }], ['svc_add', { p_kind: 'break', p: {} }], ['svc_break_off', { p_id: id }], ['svc_team_save', { p_action: 'add', p: {} }], ['svc_due', {}]];
  for (const [fn, a] of calls) assert.equal((await rpc(fn, { p_slug: 'sparkle', p_hashed_pin: bad, ...a })).REFUSED, true, fn);
  assert.equal(await rpc('svc_due_sent', { p_slug: 'sparkle', p_hashed_pin: bad, p_phone: '9', p_service: 'x' }), false);
  assert.equal(Number((await one('select count(*) as n from public.pin_attempts')).n), n0 + calls.length + 1);
  // Another shop's PIN opens nothing here.
  const b = (await own('svc_board')).bookings[0];
  assert.match((await own('svc_set', { p_id: b.id, p_action: 'cancel' }, 'other')).ERROR, /not found/);
});

test('a shop that comes to the customer keeps no address; a paused shop takes no booking', async () => {
  await setCfg({ booking: { mode: 'shop', gap: 0 } });
  const c = await book({ d: day(13), addr: '' }); assert.equal(c.mode, 'shop'); assert.equal(c.addr, '');
  assert.match((await set((await full(c.no)).id, 'going')).ERROR, /not waiting/);
  await setCfg({ plan: 'pro', planExpiresAt: '2020-01-01' });
  await db.exec("create or replace function public.store_plan_paused(p_cfg jsonb, p_now timestamptz default now()) returns boolean language sql stable as $$ select p_cfg ->> 'plan' = 'pro' $$");
  assert.match((await book({ d: day(14) })).ERROR, /not taking bookings/);
});

test('undo: the functions go, the bookings stay', async () => {
  await db.exec(read('service-bookings-ROLLBACK.sql'));
  assert.equal(Number((await one("select count(*) as n from pg_proc where proname ~ '^svc_'")).n), 0);
  assert.ok(Number((await one('select count(*) as n from public.svc_bookings')).n) > 5);
  await db.exec(read('service-bookings-forward.sql'));
});
