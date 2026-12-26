// The automatic WhatsApp messages of bookings: supabase/service-messages-*.sql on
// a real Postgres (in memory), with the live wallet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, db, one, rpc, own, set, day, setCfg, phone, book, read, fnOf } from './helpers/svc-db.mjs';
import { readTemplates, templateSecret, sameSecret, BOOKING_EVENTS } from '../shared/booking-messages.mjs';

const ALL = { confirmed: ['en', 'mr'], going: ['en'], extra: ['en'], bill: ['en'], price: ['en'], due: ['en'] };
const ON = { lang: 'en', confirmed: true, going: true, extra: true, bill: true, price: true, due: true };
const svc = (fn, a = {}) => rpc(fn, a, 'service_role');
const claim = (have = ALL) => svc('svc_msg_claim', { p_have: have });
const finish = (id, ok = true, why = null) => svc('svc_msg_finish', { p_id: id, p_sent: ok, p_error: why });
const coins = async () => Number((await one("select balance_paise as p from public.store_wallets where store_slug = 'sparkle'")).p) / 50;
const queue = async () => (await db.query('select event, status, why, vals, phone from public.svc_messages order by created_at')).rows;
const clean = () => db.exec("delete from public.svc_messages; delete from public.svc_quotes; delete from public.svc_bookings; delete from public.svc_reminders; delete from public.whatsapp_consents; update public.store_wallets set balance_paise = 5000 where store_slug = 'sparkle';");

test.before(async () => {
  await base();
  await db.exec(`create schema cron; create table cron.job (jobid bigserial, jobname text, schedule text, command text, active boolean default true);
create function cron.unschedule(bigint) returns boolean language sql as $$ delete from cron.job where jobid = $1 returning true $$;
create function cron.schedule(text, text, text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values ($1, $2, $3) returning jobid $$;
create table public.whatsapp_consents (id bigserial primary key, store_slug text, phone text, granted boolean, created_at timestamptz default now());
create table public.store_wallets (store_slug text primary key, balance_paise bigint not null default 0, updated_at timestamptz default now());
create table public.wallet_ledger (id bigserial primary key, store_slug text, kind text, amount_paise bigint, balance_after_paise bigint, ref text, note text, created_at timestamptz default now());
create table public.kicks (at timestamptz default now(), url text, headers jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as $$ insert into public.kicks (url, headers) values (url, headers) returning 1::bigint $$;
insert into public.store_wallets values ('sparkle', 5000);`);
  await db.exec(fnOf('messages-v2-forward.sql', 'whatsapp_opted_out'));
  for (const f of ['wallet_message_price_paise', 'wallet_debit', 'wallet_refund']) await db.exec(fnOf('wallet-forward.sql', f));
  for (const f of ['service-bookings-forward.sql', 'service-quotes-forward.sql', 'service-messages-forward.sql', 'service-messages-forward.sql', 'service-messages-schedule.sql', 'service-messages-schedule.sql']) await db.exec(read(f));
  await own('svc_team_save', { p_action: 'add', p: { name: 'Sandeep More' } });
  await svc('svc_msg_ready', { p_have: ALL });
});

test('every line of the verify file passes, and there is one timer', async () => {
  const rows = (await db.exec(read('service-messages-verify.sql'))).at(-1).rows;
  assert.equal(rows.length, 6); for (const r of rows) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
  const q = (await db.exec(read('service-quotes-verify.sql'))).at(-1).rows; for (const r of q) assert.equal(r.result, 'PASS', `${r.id} ${r.what}`);
  assert.equal((await one('select count(*)::int as n from cron.job')).n, 1);
});

test('nothing goes until the shop turns it on', async () => {
  await clean(); await setCfg({});
  const b = await book(); const row = (await own('svc_board')).bookings[0];
  await set(row.id, 'confirm'); assert.equal((await queue()).length, 0); assert.ok(b.token);
  await setCfg({ booking: { msg: { ...ON, confirmed: false } } }); await set(row.id, 'move', { d: day(1), m: 720 });
  assert.equal((await queue()).length, 0, 'one switch at a time');
});

test('a booking tells its whole story, one Coin a message', async () => {
  await clean(); await setCfg({ booking: { msg: ON } }); await db.exec('delete from public.kicks');
  const b = await book({ d: day(1), m: 600 }); assert.equal((await queue()).length, 0, 'not confirmed yet');
  const id = (await own('svc_board')).bookings[0].id;
  await set(id, 'confirm');
  const kick = await one("select url, headers from public.kicks where url like '%booking-messages' limit 1");
  assert.match(kick.url, /functions\/v1\/booking-messages$/); assert.ok(kick.headers['x-sweep-secret'].length >= 32);
  let m = await claim();
  assert.equal(m.event, 'confirmed'); assert.equal(m.lang, 'en'); assert.match(m.receiver, /^9198\d{8}$/);
  assert.deepEqual([m.values['1'], m.values['2'], m.values['3'], m.values['5']], ['Neha', 'Sparkle Home', 'AC service', `booking/${b.token}`]);
  assert.match(m.values['4'], /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, 10:00 am$/);
  assert.equal(await coins(), 99); await finish(m.id);
  assert.match((await own('svc_board')).bookings[0].log.at(-1).what, /booking confirmed/);
  assert.equal(await claim(), null, 'once');
  await set(id, 'move', { d: day(1), m: 660 }); m = await claim(); assert.equal(m.event, 'confirmed'); assert.match(m.values['4'], /11:00 am$/); await finish(m.id);
  await set(id, 'going'); m = await claim(); assert.equal(m.event, 'going'); assert.equal(m.values['2'], 'Sandeep'); await finish(m.id);
  await set(id, 'extra', { name: 'Gas top-up', price: 800 }); m = await claim(); assert.deepEqual([m.event, m.values['3'], m.values['4']], ['extra', 'Gas top-up', '₹800']); await finish(m.id);
  await set(id, 'agree', { k: '1' }); await set(id, 'finish'); m = await claim(); assert.deepEqual([m.event, m.values['4']], ['bill', '₹1,399']); await finish(m.id);
  await set(id, 'paid', { how: 'cash' }); assert.equal(await claim(), null); assert.equal(await coins(), 95);
});

test('a price that is ready, and again when it changes', async () => {
  await clean(); await setCfg({ booking: { msg: ON } });
  const a = await rpc('svc_ask', { p_slug: 'sparkle', p: { service: 'full', name: 'Asha Joshi', phone: phone(), area: 'Baner' } });
  const q = (await own('svc_board')).quotes[0]; const items = [{ name: 'Full home', price: 6500 }];
  await own('svc_quote_set', { p_id: q.id, p_action: 'send', p: { items, d: day(3) } });
  let m = await claim(); assert.deepEqual([m.event, m.values['3'], m.values['4'], m.values['6']], ['price', 'Full home', '₹6,500', `quote/${a.token}`]); await finish(m.id);
  assert.ok((await own('svc_board')).quotes[0].waAt);
  await db.query("update public.svc_quotes set sent_at = sent_at - interval '1 minute'"); await db.exec("update public.svc_messages set ref = ref || ':earlier'");   // (this test is faster than a second)
  await own('svc_quote_set', { p_id: q.id, p_action: 'send', p: { items: [{ name: 'Full home', price: 6000 }] } });
  m = await claim(); assert.equal(m.values['4'], '₹6,000'); await finish(m.id);
  await rpc('svc_quote_answer', { p_token: a.token, p_action: 'yes', p: {} }); m = await claim(); assert.equal(m.event, 'confirmed'); assert.equal(m.values['3'], 'Full home');
  await finish(m.id);
});

test('what is no longer true is not sent, and not paid for', async () => {
  await clean(); await setCfg({ booking: { msg: ON } });
  await book(); const id = (await own('svc_board')).bookings[0].id; await set(id, 'confirm'); await set(id, 'cancel');
  assert.equal(await claim(), null); assert.equal((await queue())[0].status, 'skipped'); assert.equal(await coins(), 100);
});

test('no Coins, no wish for messages, no template: nobody pays', async () => {
  await clean(); await setCfg({ booking: { msg: ON } });
  await book(); const b = (await own('svc_board')).bookings[0]; await set(b.id, 'confirm');
  assert.equal(await claim({ going: ['en'] }), null, 'no template for it'); assert.equal((await queue())[0].status, 'queued');
  await db.query("insert into public.whatsapp_consents (store_slug, phone, granted) values ('sparkle', $1, false)", [b.phone]);
  assert.equal(await claim(), null); assert.match((await queue())[0].why, /does not want/); await db.exec('delete from public.whatsapp_consents');
  await db.exec("update public.store_wallets set balance_paise = 20 where store_slug = 'sparkle'");
  await set(b.id, 'move', { d: day(2), m: 600 }); assert.equal(await claim(), null); assert.equal((await queue()).at(-1).why, 'Not enough Coins');
  const i = await own('svc_msg_info'); assert.equal(i.month.nocoins, 1); assert.equal(i.coins, 0); assert.deepEqual(i.ready.confirmed, ['en', 'mr']);
});

test('a refused or lost message gives the Coin back', async () => {
  await clean(); await setCfg({ booking: { msg: { ...ON, lang: 'mr' } } });
  await book(); const id = (await own('svc_board')).bookings[0].id; await set(id, 'confirm');
  let m = await claim(); assert.equal(m.lang, 'mr'); assert.equal(await coins(), 99); await finish(m.id, false, '400 bad'); assert.equal(await coins(), 100);
  await finish(m.id, false, '400 bad'); assert.equal(await coins(), 100, 'once');
  await set(id, 'going'); m = await claim(); assert.equal(m.lang, 'en', 'no Marathi template for this one yet');
  await db.exec("update public.svc_messages set claimed_at = now() - interval '40 minutes' where status = 'sending'");
  await svc('svc_msg_expire'); assert.equal(await coins(), 100);
  await db.exec("update public.svc_messages set status = 'queued', created_at = now() - interval '7 hours' where event = 'going'"); await svc('svc_msg_expire');
  assert.equal((await queue()).find((x) => x.event === 'going').why, 'Waited too long');
});

test('customers whose next service is due: by the button, or by itself in the day', async () => {
  await clean(); await setCfg({ booking: { msg: ON } });
  for (const [n, d] of [['Meena', -200], ['Rahul', -190], ['Soon', -179]]) await own('svc_add', { p_kind: 'old', p: { name: n, phone: phone(), ids: ['ac'], d: day(d), m: 600 } });
  const at = (h) => `${day(0)}T${String(h).padStart(2, '0')}:00:00+05:30`;
  assert.equal(await svc('svc_due_fill', { p_now: at(9) }), 0, 'not before 10'); assert.equal(await svc('svc_due_fill', { p_now: at(18) }), 0, 'not after 6');
  assert.equal(await svc('svc_due_fill', { p_now: at(11) }), 2, 'only on the day it is due');
  let m = await claim(); assert.equal(m.event, 'due'); assert.equal(m.values['4'], 'sparkle?again=ac'); assert.equal(await coins(), 97, '3 Coins, like an offer'); await finish(m.id);
  m = await claim(); await finish(m.id);
  assert.equal(await svc('svc_due_fill', { p_now: at(12) }), 0, 'not twice');
  assert.equal((await own('svc_due'))[0].people.length, 1, 'the third is due within a week');
  await db.exec("update public.store_wallets set balance_paise = 100 where store_slug = 'sparkle'");
  assert.deepEqual(await own('svc_due_send', { p_service: 'ac' }), { ok: false, why: 'coins', need: 3, have: 2 });
  await db.exec("update public.store_wallets set balance_paise = 5000 where store_slug = 'sparkle'");
  assert.deepEqual(await own('svc_due_send', { p_service: 'ac' }), { ok: true, sent: 1 });
  assert.deepEqual(await own('svc_due_send', { p_service: 'ac' }), { ok: false, why: 'nobody' });
  assert.ok((await rpc('svc_due_send', { p_slug: 'sparkle', p_hashed_pin: 'no', p_service: 'ac' })).REFUSED);
  await svc('svc_msg_ready', { p_have: { ...ALL, due: [] } }); assert.equal((await own('svc_due_send', { p_service: 'ac' })).why, 'template'); await svc('svc_msg_ready', { p_have: ALL });
});

test('a broken message never stops a booking', async () => {
  await clean(); await setCfg({ booking: { msg: ON } });
  await db.exec('alter table public.svc_messages rename to svc_messages_x');
  await book(); const id = (await own('svc_board')).bookings[0].id; assert.equal((await set(id, 'confirm')).st, 'confirmed');
  await db.exec('alter table public.svc_messages_x rename to svc_messages');
});

test('the rest of bookings works with the messages on top, and the rollback leaves it working', async () => {
  await clean(); await db.exec(read('service-messages-ROLLBACK.sql')); await setCfg({ booking: { msg: ON } });
  await book(); const id = (await own('svc_board')).bookings[0].id; assert.equal((await set(id, 'confirm')).st, 'confirmed');
  assert.equal((await queue()).length, 0); assert.equal((await one('select count(*)::int as n from cron.job')).n, 0);
  await db.exec(read('service-messages-forward.sql'));
});

test('the templates come from their secrets, one per message and language', () => {
  assert.equal(templateSecret('confirmed', 'en'), 'SENIQIFY_BOOKING_CONFIRMED_TEMPLATE_URL'); assert.equal(templateSecret('due', 'mr'), 'SENIQIFY_BOOKING_DUE_MR_TEMPLATE_URL');
  const env = { SENIQIFY_BOOKING_BILL_TEMPLATE_URL: ' https://x.example/1 ', SENIQIFY_BOOKING_BILL_HI_TEMPLATE_URL: 'https://x.example/2', SENIQIFY_BOOKING_DUE_TEMPLATE_URL: 'nonsense' };
  assert.deepEqual(readTemplates((n) => env[n]), { urls: { bill: { en: 'https://x.example/1', hi: 'https://x.example/2' } }, have: { bill: ['en', 'hi'] } });
  assert.equal(BOOKING_EVENTS.length, 6); assert.ok(sameSecret('abc', 'abc')); assert.ok(!sameSecret('abc', 'abd')); assert.ok(!sameSecret('', ''));
});
