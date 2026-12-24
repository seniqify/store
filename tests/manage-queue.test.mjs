// manage-queue (2026-12-24): a shop's dashboard requests waited for each other
// on verify_store_pin's lock until the API's 3 s limit cancelled them, mostly
// behind get_review_ask_auto. Correct PINs now share the lock, wrong ones still
// run one at a time, and the review count looks at delivered orders first.
//
// PGlite has one connection, so this checks the rules and which lock is taken.
// The parallel behaviour was proven on a real Postgres 17 with 60 connections
// (numbers in the pull request).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const FORWARD = read('supabase/manage-queue-forward.sql');
const ROLLBACK = read('supabase/manage-queue-ROLLBACK.sql');
const VERIFY = read('supabase/manage-queue-verify.sql');
const PHASE3A = read('supabase/security-phase-3a-forward.sql');
const AUTO = read('supabase/review-asks-auto-forward.sql');
const block = (src, name) => {
  const i = src.indexOf(`create or replace function public.${name}(`);
  assert.ok(i > -1, `${name} must be defined`);
  return src.slice(i, src.indexOf('$function$;', src.indexOf('as $function$', i)) + '$function$;'.length);
};

async function world({ forward = true } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create table public.stores (slug text primary key, pin text, config jsonb);
    create table public.orders (id uuid primary key default gen_random_uuid(), store_slug text, status text, returned_at timestamptz,
      total numeric, items jsonb, payment_method text, paid boolean, payment_ref text, customer_phone text, delivered_at timestamptz, created_at timestamptz);
    create table public.pin_attempts (id bigserial primary key, slug text not null, ip text, success boolean not null,
      attempted_at timestamptz not null default now(), kind text not null default 'pin');
    create table public.store_message_settings (store_slug text primary key, review_ask_auto boolean, review_ask_days int, review_ask_lang text,
      review_ask_couriers boolean, review_ask_manual boolean, review_ask_since timestamptz);
    create table public.store_wallets (store_slug text primary key, balance_paise int);
    create table public.review_ask_sends (id bigserial, store_slug text, order_id uuid, source text, status text, created_at timestamptz);
    create table public.product_reviews (order_id uuid); create table public.review_invites (order_id uuid); create table public.review_ask_skips (order_id uuid);
    create function public.review_ask_price_paise() returns int language sql immutable as 'select 50';
    insert into public.stores values ('shop', 'right', '{"whatsappNumber":"919000000001","ownerPhone":"9000000002","products":[1,2,3]}'), ('two', 'right', '{}');`);
  for (const n of ['review_ask_ok', 'review_ask_fresh']) await db.exec(block(AUTO.includes(`function public.${n}(`) ? AUTO : read('supabase/review-asks-forward.sql'), n));
  await db.exec(block(PHASE3A, 'verify_store_pin'));
  await db.exec(block(AUTO, 'get_review_ask_auto'));
  if (forward) await db.exec(FORWARD);
  return db;
}
const from = (db, ip) => db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ 'x-forwarded-for': ip })]);
const pin = async (db, p, slug = 'shop') => (await db.query('select public.verify_store_pin($1, $2) v', [slug, p])).rows[0].v;
const attempts = async (db) => (await db.query('select count(*)::int n from public.pin_attempts')).rows[0].n;
const locks = async (db, p) => {
  await db.exec('begin');
  await pin(db, p);
  const { rows } = await db.query("select mode from pg_locks where locktype = 'advisory' and classid = 774412 and granted");
  await db.exec('commit');
  return rows.map((r) => r.mode).sort();
};

test('a correct PIN shares the lock, a wrong one takes it alone, and both budgets are covered', async () => {
  const db = await world();
  await from(db, '1.1.1.1');
  assert.deepEqual(await locks(db, 'right'), ['ShareLock', 'ShareLock']);
  assert.deepEqual(await locks(db, 'wrong'), ['ExclusiveLock', 'ExclusiveLock']);
  await db.close();
  const old = await world({ forward: false });
  await from(old, '1.1.1.1');
  assert.deepEqual(await locks(old, 'right'), ['ExclusiveLock', 'ExclusiveLock'], 'before: the owner queued like a guesser');
  await old.close();
});

test('the answer is only given after counting again under the lock', () => {
  const body = block(FORWARD, 'verify_store_pin').replace(/--.*$/gm, '');
  const counts = [...body.matchAll(/count\(\*\) filter/g)].map((m) => m.index);
  const lastLock = body.lastIndexOf('pg_advisory_xact_lock');
  assert.equal(counts.length, 2);
  assert.ok(counts[0] < body.indexOf('pg_advisory_xact_lock') && counts[1] > lastLock, 'once before, once after');
  assert.ok(body.indexOf('return false') < body.indexOf('pin = p_hashed_pin'), 'a locked-out caller is refused before the PIN is looked at');
  assert.equal((body.match(/least\(v_k_slug, v_k_ip\)/g) || []).length, 2, 'keys in ascending order in both modes');
  assert.ok(!/pg_advisory_lock|pg_advisory_unlock/.test(body), 'released with the transaction, never by hand');
});

test('the limits are the same: 10 per address, 50 per shop, 15 minutes', async () => {
  for (const forward of [false, true]) {
    const db = await world({ forward });
    await from(db, '1.1.1.1');
    for (let i = 0; i < 9; i++) assert.equal(await pin(db, 'wrong'), false);
    assert.equal(await pin(db, 'right'), true, 'nine mistakes are forgiven');
    assert.equal(await attempts(db), 9, 'a success is not recorded and clears nothing');
    await pin(db, 'wrong');
    assert.equal(await pin(db, 'right'), false, 'the tenth locks this address');
    assert.equal(await attempts(db), 11, 'a refusal is recorded too');
    assert.equal(await pin(db, 'right', 'two'), true, 'another shop is not affected');
    await from(db, '2.2.2.2');
    assert.equal(await pin(db, 'right'), true, 'another address is not affected');
    await db.exec("insert into public.pin_attempts (slug, ip, success) select 'shop', '9.9.9.' || g, false from generate_series(1, 40) g");
    assert.equal(await pin(db, 'right'), false, '50 failures lock the shop');
    await db.exec("update public.pin_attempts set attempted_at = now() - interval '16 minutes'");
    assert.equal(await pin(db, 'right'), true, 'and it opens again after 15 minutes');
    await db.close();
  }
});

test('no address header: only the shop limit applies, as before', async () => {
  const db = await world();
  for (let i = 0; i < 12; i++) await pin(db, 'wrong');
  assert.equal(await pin(db, 'right'), true);
  await db.close();
});

test('the review setting answers exactly as before, for a shop with every kind of order', async () => {
  const db = await world({ forward: false });
  await db.exec(`insert into public.orders (store_slug, status, returned_at, total, items, payment_method, paid, payment_ref, customer_phone, delivered_at, created_at)
    select 'shop', (array['delivered','abandoned','confirmed','new','cancelled','delivered','Delivered',null])[1 + g % 8],
      case when g % 11 = 0 then now() end, case when g % 13 = 0 then 0 else 100 end, case when g % 17 = 0 then '[]' else '[{"name":"a","qty":1}]' end::jsonb,
      case when g % 3 = 0 then 'online' else 'cod' end, g % 2 = 0, null,
      case when g % 19 = 0 then '9000000001' when g % 23 = 0 then '9000000002' when g % 29 = 0 then '12' else (9100000000 + g)::text end,
      case when g % 5 = 0 then now() - make_interval(days => g % 45) end, now() - make_interval(hours => g * 2) from generate_series(1, 800) g;
    insert into public.review_invites select id from public.orders where status = 'delivered' order by created_at limit 40;
    insert into public.store_message_settings values ('shop', true, 3, 'mr', true, false, now());`);
  const ask = async (s, p) => (await db.query('select public.get_review_ask_auto($1, $2) v', [s, p])).rows[0].v;
  const before = [await ask('shop', 'right'), await ask('two', 'right'), await ask('shop', 'wrong')];
  assert.ok(before[0].to_ask > 20, 'the shop has orders to ask about');
  await db.exec(FORWARD);
  assert.deepEqual([await ask('shop', 'right'), await ask('two', 'right'), await ask('shop', 'wrong')], before);
  assert.equal(before[2], null);
  await db.close();
});

test('forward twice, verify passes; rollback restores the older functions exactly; an unknown version is left alone', async () => {
  const db = await world({ forward: false });
  const results = async () => (await db.query(VERIFY)).rows.map((r) => r.result);
  const bodies = async () => (await db.query("select md5(prosrc) m from pg_proc where proname in ('verify_store_pin', 'get_review_ask_auto') order by proname")).rows.map((r) => r.m);
  const old = await bodies();
  assert.deepEqual(await results(), ['FAIL', 'FAIL', 'PASS', 'PASS']);
  await db.exec(FORWARD);
  await db.exec(FORWARD);
  assert.deepEqual(await results(), ['PASS', 'PASS', 'PASS', 'PASS']);
  await db.exec(ROLLBACK);
  assert.deepEqual(await bodies(), old);
  await db.exec("create or replace function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean language plpgsql volatile as $$ begin return false; end $$");
  await assert.rejects(db.exec(FORWARD), /not the reviewed version/);
  await db.close();
});

test('a time-out is told in plain words, never as database text', () => {
  const svc = read('src/utils/reviewService.js');
  assert.match(svc, /57014/);
  assert.equal((svc.match(/error: readError\(error, 'Could not load/g) || []).length, 2);
});
