// pin-login: the shop PIN on a real Postgres (in memory), on top of the live
// PIN, reset, restaurant and hotel rules. supabase/pin-login-*.sql
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, db, one, rpc, read, hash, fnOf } from './helpers/stay-db.mjs';

const IP = '203.0.113.5';
const from = (ip, forwarded) => db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ ...(ip ? { 'cf-connecting-ip': ip } : {}), 'x-forwarded-for': forwarded || ip })]);
const login = (pin, slug = 'panch', staff = false) => rpc('store_login', { p_slug: slug, p_pin: pin, p_staff: staff });
const gate = (key, slug = 'panch') => rpc('verify_store_pin', { p_slug: slug, p_hashed_pin: key });
const pinOf = async (slug = 'panch') => (await one('select pin from public.stores where slug = $1', [slug])).pin;
const tries = async (w = 'true') => (await one(`select count(*)::int n from public.pin_attempts where ${w}`)).n;
const later = (t) => db.exec(`update public.pin_attempts set attempted_at = attempted_at - interval '${t}'`);
const oldHash = (on) => db.query('update public.store_auth_settings set accept_old_hash = $1', [on]);
const WRONG = ['0001', '0002', '0003', '0004', '0005'];
const miss = async (n, slug = 'panch') => { let r; for (const p of WRONG.slice(0, n)) r = await login(p, slug); return r; };
const token = async (pin = '1234', slug = 'panch', staff = false) => { const r = await login(pin, slug, staff); assert.equal(r.ok, true, JSON.stringify(r)); return r.token; };
const refused = (r) => assert.ok(r?.REFUSED, `expected a refusal, got ${JSON.stringify(r)?.slice(0, 120)}`);

test.before(async () => {
  await base();
  await db.exec(read('hotel-rooms-forward.sql'));
  await db.exec(read('resort-forward.sql'));
  await db.exec('alter table public.stores add column updated_at timestamptz; grant usage on schema extensions to anon;');
  await db.exec(fnOf('manage-queue-forward.sql', 'verify_store_pin'));
  await db.exec(fnOf('security-phase-3a-forward.sql', 'reset_store_pin'));
  await db.exec("alter table public.pin_attempts add column subject text; insert into public.pin_attempts (slug, ip, success, kind, subject) values ('', '203.0.113.77', true, 'otp_send', 'x')");   // as live: a code was sent just now
  await db.exec(fnOf('security-phase-1-forward.sql', 'otp_guard'));
  await db.exec("create or replace function public.otp_consume(p_phone text, p_code text) returns boolean language sql as $$ select p_code = '123456' $$;");
  await db.exec(`create function public.admin_require(t text) returns void language plpgsql as $$ begin end $$;
    create function public.admin_log(a text, b text, c text, d jsonb, e jsonb, f text) returns void language plpgsql as $$ begin end $$;`);
  await db.exec(fnOf('admin-part2-forward.sql', 'admin_reset_pin'));
  await db.exec(read('pin-login-forward.sql'));
  await db.exec(read('pin-login-forward.sql'));   // twice: safe to run again
});
test.beforeEach(async () => {
  await db.exec('reset role; delete from public.pin_attempts; delete from public.store_sessions; delete from public.dine_staff; update public.dine_settings set kitchen_pin_hash = null; update public.store_auth_settings set accept_old_hash = false;');
  await db.exec('alter table public.stores disable trigger user');   // as it was before the migration
  await db.query('update public.stores set pin = $1', [hash('1234')]);
  await db.exec('alter table public.stores enable trigger user');
  await from(IP);
});

test('right PIN: a token that opens this shop, and only this shop', async () => {
  const r = await login('1234');
  assert.equal(r.ok, true); assert.equal(r.role, 'owner'); assert.match(r.token, /^5e5510[0-9a-f]{58}$/); assert.equal(r.seconds, 12 * 3600);
  assert.equal(await gate(r.token), true);
  assert.ok((await rpc('stay_board', { p_slug: 'panch', p_hashed_pin: r.token })).bookings);
  assert.equal(await gate(r.token, 'dhaba'), false, 'another shop with the same PIN');
  assert.notEqual((await login('1234')).token, r.token);
  const kept = await one('select * from public.store_sessions limit 1');
  assert.equal(JSON.stringify(kept).includes(r.token), false, 'the token itself is not stored');
});

test('the first sign-in moves the PIN to bcrypt; the PIN does not change', async () => {
  assert.match(await pinOf(), /^[0-9a-f]{64}$/);
  await miss(1); assert.match(await pinOf(), /^[0-9a-f]{64}$/, 'not on a wrong PIN');
  await token(); const a = await pinOf();
  assert.match(a, /^\$2a\$10\$/);
  await token(); assert.equal(await pinOf(), a, 'once');
  await token('1234', 'dhaba'); assert.notEqual(await pinOf('dhaba'), a, 'same PIN, its own salt');
});

test('wrong PIN: counted, kept, and no token', async () => {
  const r = await login('9999');
  assert.deepEqual(r, { ok: false, reason: 'wrong', left: 4 });
  assert.equal(await tries(`slug = 'panch' and ip = '${IP}' and kind = 'pin' and not success`), 1);
  assert.equal((await one('select count(*)::int n from public.store_sessions')).n, 0);
  for (const bad of [null, '', '12', '12345678', "1234' or 1=1", hash('1234')]) { await db.exec('delete from public.pin_attempts'); assert.equal((await login(bad)).ok, false, String(bad)); }
  await db.exec('delete from public.pin_attempts');
  assert.deepEqual(await login('1234', 'no-such-shop'), { ok: false, reason: 'wrong', left: 4 }, 'says nothing about which shops exist');
});

test('5 wrong tries lock the shop for 15 minutes, from every address', async () => {
  assert.equal((await miss(4)).left, 1);
  const r = await login('0005');
  assert.equal(r.reason, 'locked'); assert.ok(r.wait > 890 && r.wait <= 900, String(r.wait));
  assert.equal((await login('1234')).reason, 'locked', 'the right PIN too');
  await from('198.51.100.9');
  assert.equal((await login('1234')).reason, 'locked', 'another address');
  assert.equal(await tries("kind = 'blocked'"), 2, 'tries while locked are kept too');
  await later('14 minutes'); assert.equal((await login('1234')).reason, 'locked');
  await later('61 seconds'); assert.equal((await login('1234')).ok, true, 'tries while locked did not make it longer');
});

test('a stranger can not keep the owner out: an address that signed in before is locked only by itself', async () => {
  await token(); await token('1234', 'dhaba');
  await from('198.51.100.9'); assert.equal((await miss(5)).reason, 'locked');
  await from('198.51.100.10'); assert.equal((await login('1234')).reason, 'locked', 'an address nobody signed in from');
  await from(IP); assert.equal((await login('1234')).ok, true, 'the shop’s own address');
  assert.deepEqual(await login('0001'), { ok: false, reason: 'wrong', left: 4 }, 'and its tries are counted from its own');
  for (const p of WRONG.slice(1, 4)) await login(p);
  assert.equal((await login('0005')).reason, 'locked'); assert.equal((await login('1234')).reason, 'locked', 'no free guesses from there');
  await from('198.51.100.9'); assert.equal((await login('1234', 'dhaba')).reason, 'locked', 'known at no shop');
  await from(IP); await db.exec("delete from public.pin_attempts where not success; update public.pin_attempts set attempted_at = now() - interval '31 days'");
  await from('198.51.100.9'); await miss(5); await from(IP); assert.equal((await login('1234')).reason, 'locked', 'forgotten after 30 days');
  assert.match((await one("select prosrc from pg_proc where proname = 'otp_guard'")).prosrc, /interval '2 days' and kind <> 'pin';/, 'the WhatsApp code limit leaves the sign-ins alone');
});

test('5 wrong tries lock the address for every shop, but not the shops for others', async () => {
  await miss(3, 'panch'); assert.equal((await miss(2, 'dhaba')).reason, 'locked');
  assert.equal((await login('1234', 'dhaba')).reason, 'locked');
  await from('198.51.100.9');
  assert.equal((await login('1234', 'dhaba')).ok, true);
});

test('the address is the one Cloudflare saw; a made-up header does not help', async () => {
  for (let i = 0; i < 5; i += 1) { await from(IP, `10.0.0.${i}`); await login(WRONG[i], i % 2 ? 'panch' : 'dhaba'); }
  await from(IP, '10.9.9.9');
  assert.equal((await login('1234')).reason, 'locked');
  assert.equal(await tries(`ip <> '${IP}'`), 0);
  await from('2001:db8:1:2:aaaa::1'); await login('0001'); assert.equal(await tries("ip = '2001:db8:1:2::'"), 1, 'one IPv6 home is one address');
});

test('an open session keeps working while the sign-in is locked', async () => {
  const t = await token();
  await from('198.51.100.9'); await miss(5);
  assert.equal(await gate(t), true);
});

test('an old, missing, made-up or expired token opens nothing and locks nobody', async () => {
  const t = await token();
  const board = (k) => rpc('stay_board', { p_slug: 'panch', p_hashed_pin: k });
  const floor = (k) => rpc('dine_floor', { p_slug: 'panch', p_hashed_pin: k });
  for (const k of [null, '', hash('1234'), '1234', `5e5510${'0'.repeat(58)}`, await pinOf()]) {
    assert.equal(await gate(k), false, String(k)); refused(await board(k)); refused(await floor(k));
  }
  await db.exec("update public.store_sessions set expires_at = now() - interval '1 second'");
  assert.equal(await gate(t), false); refused(await board(t)); refused(await floor(t));
  assert.equal(await tries('not success'), 0);
  assert.equal((await login('1234')).ok, true);
});

test('signing out and a new PIN end the session', async () => {
  const a = await token(); const b = await token();
  await rpc('store_logout', { p_slug: 'dhaba', p_token: a }); assert.equal(await gate(a), true, 'another shop can not');
  await rpc('store_logout', { p_slug: 'panch', p_token: a });
  assert.equal(await gate(a), false); assert.equal(await gate(b), true);
  await db.query("update public.stores set pin = $1 where slug = 'panch'", [hash('5678')]);
  assert.equal(await gate(b), false);
});

test('the WhatsApp reset and the Admin reset: bcrypt, new PIN works, the lock ends', async () => {
  await miss(5);
  const r = await rpc('reset_store_pin', { p_slug: 'panch', p_whatsapp: '919999900000', p_code: '123456', p_new_hashed_pin: hash('5678') }, 'postgres');
  assert.equal(r?.ERROR, undefined, r?.ERROR);
  assert.match(await pinOf(), /^\$2a\$10\$/);
  await from('198.51.100.9');
  assert.equal((await login('5678')).ok, true); assert.equal((await login('1234')).ok, false);
  assert.equal(await tries("cleared"), 5, 'the record stays');
  const a = await rpc('admin_reset_pin', { p_slug: 'panch', p_new_hashed_pin: hash('2468'), p_reason: 'owner asked' }, 'postgres');
  assert.equal(a?.ERROR, undefined, a?.ERROR);
  assert.match(await pinOf(), /^\$2a\$10\$/); assert.equal((await login('2468')).ok, true);
});

test('WhatsApp codes for sign-up and PIN reset are still sent and counted', async () => {
  const ask = async (action) => (await one("select public.otp_guard($1, 'a-phone', '203.0.113.50') ok", [action])).ok;
  assert.equal(await ask('send'), true); assert.equal(await tries("kind = 'otp_send'"), 1);
  await ask('verify'); assert.equal(await tries("kind = 'otp_verify'"), 1);
});

test('sign-up: a new shop is bcrypt from the first second; no PIN, no shop', async () => {
  await db.query("insert into public.stores (slug, config, pin) values ('fresh', '{}', $1)", [hash('1357')]);
  assert.match(await pinOf('fresh'), /^\$2a\$10\$/); assert.equal((await login('1357', 'fresh')).ok, true);
  for (const bad of [null, '1234', '', '$2a$04$' + 'a'.repeat(53)]) await assert.rejects(db.query("insert into public.stores (slug, config, pin) values ('bad', '{}', $1)", [bad]), /PIN is missing/);
  await assert.rejects(db.query("insert into public.stores (slug, config) values ('bad', '{}')"), /PIN is missing/);
  await db.exec("delete from public.stores where slug = 'fresh'");
});

test('waiters, kitchen and hotel team: their own sign-in and their own doors', async () => {
  const o = await token();
  const add = await rpc('dine_staff_save', { p_slug: 'panch', p_hashed_pin: o, p_action: 'add', p_id: null, p_name: 'Ravi', p_pin_hash: hash('2222'), p_active: null });
  assert.equal(add?.ERROR, undefined, add?.ERROR);
  const same = await rpc('dine_staff_save', { p_slug: 'panch', p_hashed_pin: o, p_action: 'add', p_id: null, p_name: 'Two', p_pin_hash: hash('1234'), p_active: null });
  assert.ok(same.ERROR && !same.REFUSED, 'a waiter can not have the owner’s PIN');
  const kit = (p) => rpc('dine_settings_save', { p_slug: 'panch', p_hashed_pin: o, p_settings: { kitchenPinHash: hash(p) } });
  assert.ok((await kit('1234')).ERROR, 'nor can the kitchen');
  assert.equal((await kit('3333'))?.ERROR, undefined);

  assert.equal((await login('2222')).reason, 'wrong', 'a waiter PIN does not open Manage');
  const w = await login('2222', 'panch', true); const k = await login('3333', 'panch', true); const own = await login('1234', 'panch', true);
  assert.deepEqual([w.role, k.role, own.role], ['staff', 'kitchen', 'owner']);
  assert.equal(w.seconds, 24 * 3600);
  const floor = (t) => rpc('dine_floor', { p_slug: 'panch', p_hashed_pin: t });
  const kitchen = (t) => rpc('dine_kitchen', { p_slug: 'panch', p_hashed_pin: t });
  assert.equal((await floor(w.token)).who.name, 'Ravi'); assert.equal((await floor(own.token)).who.role, 'owner');
  refused(await floor(k.token)); assert.ok((await kitchen(k.token)).rounds); 
  for (const t of [w.token, k.token]) { assert.equal(await gate(t), false); refused(await rpc('dine_settings_save', { p_slug: 'panch', p_hashed_pin: t, p_settings: {} })); }
  // In use: 24 hours from the last use, never more than 30 days. The owner's stays at 24 hours.
  const left = async (t) => Number((await one("select extract(epoch from expires_at - now()) / 3600 h from public.store_sessions where token_hash = encode(sha256(convert_to($1, 'UTF8')), 'hex')", [t])).h);
  await db.exec("update public.store_sessions set expires_at = now() + interval '2 hours'");
  await floor(w.token); await kitchen(k.token); await floor(own.token);
  assert.deepEqual((await Promise.all([w, k, own].map((x) => left(x.token)))).map(Math.round), [24, 24, 2]);
  await db.exec("update public.store_sessions set created_at = now() - interval '29 days 20 hours', expires_at = now() + interval '1 hour'");
  await floor(w.token); assert.equal(Math.round(await left(w.token)), 4);
  await db.exec("update public.dine_staff set active = false where name = 'Ravi'"); refused(await floor(w.token));
  await kit('4444'); refused(await kitchen(k.token));
});

test('until it is closed the old hash works under the same limit; closing moves everyone to bcrypt', async () => {
  await oldHash(true);
  assert.equal(await gate(hash('1234')), true); await token(); assert.equal(await gate(hash('1234')), true, 'after the move to bcrypt too');
  assert.equal(await tries('true'), 1, 'remembered, not counted'); assert.equal((await one("select count(*)::int n from public.store_sessions where token_hash like 'old:%'")).n, 1);
  assert.ok((await rpc('dine_floor', { p_slug: 'panch', p_hashed_pin: hash('1234') })).tables);
  for (const p of WRONG) assert.equal(await gate(hash(p)), false);
  assert.equal(await gate(hash('1234')), false, 'locked after 5'); assert.equal((await login('1234')).reason, 'locked');
  assert.match((await rpc('dine_floor', { p_slug: 'panch', p_hashed_pin: hash('1234') })).ERROR, /Too many wrong PINs/);
  await db.exec('delete from public.pin_attempts');
  await db.exec(read('pin-login-close.sql'));
  assert.equal((await one("select count(*)::int n from public.store_sessions where token_hash like 'old:%'")).n, 0);
  assert.equal(await gate(hash('1234')), false); assert.match(await pinOf('dhaba'), /^\$2a\$10\$/);
  assert.equal((await login('1234', 'dhaba')).ok, true, 'no shop has to reset its PIN');
  await db.exec(read('pin-login-ROLLBACK.sql')); assert.equal(await gate(hash('1234'), 'dhaba'), true, 'the old app works again');
});

test('a page left open when the PIN was changed is one wrong try, not one every 15 seconds', async () => {
  await oldHash(true); const key = hash('1234');
  for (const before of [true, false]) {                       // seen here with the right PIN before, or not
    await db.exec('delete from public.pin_attempts; delete from public.store_sessions');
    await db.query("update public.stores set pin = $1 where slug = 'panch'", [key]); if (before) assert.equal(await gate(key), true);
    await db.query("update public.stores set pin = $1 where slug = 'panch'", [hash('5678')]);
    for (let i = 0; i < 20; i += 1) assert.equal(await gate(key), false);
    assert.ok(await tries('true') <= 1, 'at most one'); assert.equal((await login('5678')).ok, true, 'the new PIN still opens the shop');
  }
  await db.query("update public.stores set pin = $1 where slug = 'panch'", [key]); assert.equal(await gate(key), true, 'changed back: right again');
  await db.exec("delete from public.pin_attempts; delete from public.store_sessions");
  for (const p of WRONG) await gate(hash(p)); assert.equal(await tries('not success'), 5, 'five different PINs are five tries');
  assert.equal(await gate(key), false); assert.equal((await login('1234')).reason, 'locked');
  const open = async () => (await db.query(read('pin-login-verify.sql'))).rows.find((r) => r.id === 'I3').result;
  await db.exec('delete from public.pin_attempts; delete from public.store_sessions'); assert.equal(await open(), '0'); await gate(key); assert.equal(await open(), '1');
});

test('no PIN looks like a token, and the browser reads none of it', async () => {
  for (let i = 0; i < 10000; i += 1) assert.notEqual(hash(String(i).padStart(4, '0')).slice(0, 6), '5e5510');
  await db.exec('set role anon');
  for (const q of ['select * from public.store_sessions', 'select * from public.pin_attempts', 'select pin from public.stores', "update public.stores set pin = 'x'", 'select * from public.dine_staff', "select public.store_session('panch', 'x')", "select public.store_pin_is('a', 'b')", "select public.stay_who('panch', 'x', true)", 'update public.store_auth_settings set accept_old_hash = true']) {
    await assert.rejects(db.query(q), /permission denied/, q);
  }
  await db.exec('reset role');
  const v = (await db.query(read('pin-login-verify.sql'))).rows;
  assert.equal(v.length, 12); assert.deepEqual(v.filter((r) => r.result === 'FAIL'), []);
});
