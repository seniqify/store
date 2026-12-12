// A shop deleted in PocketLink Admin frees its WhatsApp number (2026-12-12):
// the owner can sign up again at once, and a payment reaches the new shop.
// The SQL runs for real in PGlite.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const PHONE = '9822000020';

async function db() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    grant usage on schema public to anon, authenticated, service_role;
    create table public.stores (slug text primary key, config jsonb not null default '{}', pin text,
      admin_status text, admin_status_at timestamptz, updated_at timestamptz default now());
  `);
  await pg.exec(read('supabase/plan-entitlements-forward.sql'));
  await pg.exec(read('supabase/plan-activation-forward.sql'));
  return pg;
}
const grant = (pg, key) => pg.query(`select public.apply_plan_entitlement($1, 'premium', 'razorpay_subscription',
  now(), now() + interval '30 days', 'sub_X' || $2, 'pay_X' || $2, 'plan_TyU4ENXi9KxW9n', $2, now()) as r`, [PHONE, key])
  .then((x) => x.rows[0].r);
const shop = (pg, slug, status = null) => pg.query(`insert into public.stores (slug, config, admin_status) values ($1, $2, $3)`,
  [slug, JSON.stringify({ businessName: slug, whatsappNumber: `91${PHONE}`, plan: 'free' }), status]);
const planOf = async (pg, slug) => (await pg.query(`select config->>'plan' as p from public.stores where slug = $1`, [slug])).rows[0].p;

test('before: a deleted shop takes the payment, or blocks it as "two shops"', async () => {
  const pg = await db();
  await shop(pg, 'sagarmart', 'deleted');
  assert.equal((await grant(pg, 'k1')).activated, true);
  assert.equal(await planOf(pg, 'sagarmart'), 'premium', 'the payment went to the deleted shop');
  await shop(pg, 'sagarmart2');
  assert.deepEqual(await grant(pg, 'k2'), { ok: false, reason: 'owner_ambiguous' });
});

test('after: deleted shops are skipped; paused ones are not', async () => {
  const pg = await db();
  await pg.exec(read('supabase/signup-after-delete-forward.sql'));
  await shop(pg, 'sagarmart', 'deleted');
  const none = await grant(pg, 'k1');
  assert.equal(none.activated, false, 'only a deleted shop: "no shop yet", the sign-up path');
  assert.equal(none.reason, 'store_not_found');
  await shop(pg, 'sagarmart2');
  const r = await grant(pg, 'k2');
  assert.equal(r.ok, true); assert.equal(r.activated, true);
  assert.equal(await planOf(pg, 'sagarmart2'), 'premium', 'the new shop got the plan');
  assert.equal(await planOf(pg, 'sagarmart'), 'free', 'the deleted shop did not');
  await pg.query(`update public.stores set admin_status = 'paused' where slug = 'sagarmart'`);
  assert.deepEqual(await grant(pg, 'k3'), { ok: false, reason: 'owner_ambiguous' }, 'a paused shop is still the owner\'s');
  const v = (await pg.query(read('supabase/signup-after-delete-verify.sql'))).rows;
  assert.deepEqual(v.filter((x) => !x.check_name.includes('(info)')).map((x) => x.result), ['PASS', 'PASS', 'PASS'], JSON.stringify(v));
});

test('the forward refuses a live function it does not expect; the rollback restores it word for word', async () => {
  const pg = await db();
  const src = async () => (await pg.query(`select prosrc from pg_proc where proname = 'apply_plan_entitlement'`)).rows[0].prosrc;
  const before = await src();
  await pg.exec(read('supabase/signup-after-delete-forward.sql'));
  assert.notEqual(await src(), before);
  await pg.exec(read('supabase/signup-after-delete-ROLLBACK.sql'));
  assert.equal(await src(), before);
  await pg.exec(`create or replace function public.apply_plan_entitlement(p_owner_phone_last10 text, p_plan text, p_source text, p_starts_at timestamptz, p_expires_at timestamptz, p_subscription_id text, p_payment_id text, p_razorpay_plan_id text, p_idempotency_key text, p_verified_at timestamptz)
    returns jsonb language sql as $$ select '{}'::jsonb $$`);
  await assert.rejects(pg.exec(read('supabase/signup-after-delete-forward.sql')), /not the expected version/);
});

test('sign-up, checkout and the webhook skip deleted shops when they look a number up', () => {
  const svc = read('src/utils/storeService.js');
  assert.match(svc, /export const NOT_DELETED = 'admin_status\.is\.null,admin_status\.neq\.deleted';/);
  assert.equal((svc.match(/\.filter\('public_config->>whatsappNumber', 'ilike', `%\$\{last10\}`\)\n\s*\.or\(NOT_DELETED\)/g) || []).length, 2,
    'createStore and findStoreByPhone');
  const hook = read('supabase/functions/razorpay-webhook/index.ts');
  assert.match(hook, /\.filter\('config->>whatsappNumber', 'ilike', `%\$\{last10\}`\)\n[\s\S]{0,200}\.or\('admin_status\.is\.null,admin_status\.neq\.deleted'\)\n\s*\.limit\(1\);/);
});
