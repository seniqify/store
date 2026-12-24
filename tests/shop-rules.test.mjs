// The shop rules (supabase/shop-rules-1 and -2): free-plan codes, the owner's buying
// costs, deleting a page, what a sign-up may carry and what the public reads.
// Both files run here on a real Postgres 17, twice, are checked with their own
// -verify files, and are undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { PGlite } from '@electric-sql/pglite';
import { privateOf, withPrivate, withoutPrivate } from '../shared/shop-private.mjs';

const rd = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8').replace(/\r/g, '');
const fnOf = (file, name) => {
  const s = rd(file);
  const at = s.indexOf(`create or replace function public.${name}(`);
  const tag = /as (\$\w*\$)/.exec(s.slice(at));
  const open = at + tag.index + tag[0].length;
  return s.slice(at, s.indexOf(`${tag[1]};`, open) + tag[1].length + 1);
};
// The steps build on each other, so they run in order here and are reported one by one at the end.
const steps = [];
const check = (name, passed, seen = '') => steps.push({ name, passed: Boolean(passed), seen });
const db = new PGlite();
const one = async (q, p = []) => (await db.query(q, p)).rows[0];
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;
create table public.stores (id uuid primary key default gen_random_uuid(), slug text unique not null, config jsonb not null, pin text not null default '1234', created_at timestamptz default now(), updated_at timestamptz default now(),
  public_config jsonb generated always as (config - 'ownerPhone'::text) stored, admin_status text, admin_status_at timestamptz);
alter table public.stores enable row level security; create policy "Public read" on public.stores for select using (true); create policy "Public insert" on public.stores for insert with check (true);
grant insert, references, trigger, maintain on public.stores to anon, authenticated; grant select (id, slug, created_at, updated_at, public_config, admin_status) on public.stores to anon, authenticated; grant all on public.stores to service_role;
create view public.marketplace_listing with (security_invoker = on) as select slug, public_config ->> 'businessName' as "businessName", (select string_agg(p ->> 'name', ' ') from jsonb_array_elements(public_config -> 'products') p) as search_text from public.stores; grant select on public.marketplace_listing to anon;
create table public.pending_signups (phone text primary key, plan text, plan_expires_at timestamptz, subscription_id text, created_at timestamptz default now());
alter table public.pending_signups enable row level security; grant all on public.pending_signups to anon, authenticated, service_role;
create policy "pending select" on public.pending_signups for select to anon, authenticated using (true); create policy "pending insert" on public.pending_signups for insert to anon, authenticated with check (true);
create policy "pending update" on public.pending_signups for update to anon, authenticated using (true) with check (true); create policy "pending delete" on public.pending_signups for delete to anon, authenticated using (true);
create table public.pin_attempts (slug text, success boolean);
create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean language plpgsql security definer as $$ begin if exists (select 1 from public.stores where slug = p_slug and pin = p_hashed_pin) then return true; end if; insert into public.pin_attempts values (p_slug, false); return false; end $$;
create function public.dine_refused() returns jsonb language plpgsql set search_path to 'public', 'pg_temp' as $$ begin perform set_config('response.status', '403', true); return jsonb_build_object('code', '42501', 'message', 'wrong PIN', 'details', null, 'hint', null); end $$;
create function public.is_crm_member() returns boolean language sql security definer as $$ select coalesce(current_setting('test.member', true), '') = 'yes' $$;
create function public.admin_role() returns text language sql security definer as $$ select nullif(current_setting('test.admin', true), '') $$;
create table public.platform_settings (key text primary key, is_on boolean);
create function public.upgrade_store_plan(p_slug text, p_plan text, p_expires text, p_sub_id text) returns void language plpgsql security definer as $$ begin update public.stores s set config = s.config || jsonb_build_object('plan', p_plan) where s.slug = p_slug; end $$;
create function public.get_store_view_stats(p_slug text) returns int language sql security definer as $$ select 1 $$;
create function public.meta_capi_claim(uuid, text, text, text, text, integer, integer) returns text language sql as $$ select 'x' $$; create function public.meta_capi_mark(uuid, text, text, integer, text) returns void language sql as $$ select $$; create function public.meta_snapshot_tick() returns void language sql as $$ select $$;
create table public.otp_codes (phone text, code text, expires_at timestamptz, created_at timestamptz default now()); create table public.store_payment_accounts (a int); create table public.store_shipping_accounts (a int); create table public.store_whatsapp (a int);
create table public.crm_team (a int); create table public.crm_leads (a int); create table public.ai_searches (a int); create table public.store_views (a int); create table public.orders (id uuid default gen_random_uuid(), store_slug text, status text, created_at timestamptz default now()); create view public.mobile_products as select slug from public.stores;
grant all on public.otp_codes, public.store_payment_accounts, public.store_shipping_accounts, public.store_whatsapp, public.crm_team, public.crm_leads, public.ai_searches, public.store_views, public.orders, public.mobile_products to anon, authenticated, service_role;
create schema storage; create table storage.buckets (id text, file_size_limit bigint, allowed_mime_types text[]); insert into storage.buckets values ('product-images'), ('sales-visits'); create table storage.objects (bucket_id text, name text, body text); alter table storage.objects enable row level security; grant usage on schema storage to anon; grant all on storage.objects to anon;
create policy "Public can upload images" on storage.objects for insert to anon, authenticated with check (bucket_id = 'product-images'); create policy "Public can read images" on storage.objects for select to anon, authenticated using (bucket_id = 'product-images'); create policy "Public can update images" on storage.objects for update to anon, authenticated using (bucket_id = 'product-images');
create schema cron; create table cron.job (jobid bigserial, jobname text, schedule text, command text, active boolean default true); create table cron.job_run_details (end_time timestamptz);
create function cron.unschedule(id bigint) returns boolean language sql as $$ delete from cron.job where jobid = id returning true $$; create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid $$;`);
for (const f of ['decrement_stock_on_order', 'orders_advance_guard', 'orders_insert_guard', 'sales_leads_guard', 'shipment_attempt_is_final', 'meta_capi_notify'])
  await db.exec(
    `create function public.${f}() returns trigger language plpgsql as $$ begin return new; end $$; grant execute on function public.${f}() to anon, authenticated;`,
  );
await db.exec(
  'create trigger orders_insert_guard before insert on public.orders for each row execute function public.orders_insert_guard(); create policy ins on public.orders for insert to anon with check (true); alter table public.orders enable row level security',
);
await db.exec(fnOf('admin-part3-forward.sql', 'stores_signup_gate'));
await db.exec('create trigger stores_signup_gate before insert on public.stores for each row execute function public.stores_signup_gate()');
await db.exec(rd('shop-rules-1-ROLLBACK.sql').match(/create or replace function public\.update_store_config[\s\S]*?\$function\$;/)[0]);
const P = [
  {
    id: 1,
    name: 'Chutney',
    price: 120,
    cost: 60,
    stock: 4,
    variants: {
      label: 'Pack',
      options: [
        { name: '250 g', price: 120, cost: 60 },
        { name: '1 kg', price: 400 },
        { name: '2 kg', price: 700, cost: 0 },
      ],
    },
    note: null,
  },
  { id: 2, name: 'Plain', price: 50 },
  { id: 3, name: 'Tea', cost: null, price: 9 },
  'odd',
];
const cfg = {
  slug: 'a',
  businessName: 'A',
  whatsappNumber: '919800000001',
  ownerPhone: '919811111111',
  plan: 'premium',
  planExpiresAt: '2027-05-01T00:00:00.000Z',
  razorpaySubscriptionId: 'sub_A',
  billingNote: { amount: 5 },
  managedBy: 'u1',
  products: P,
  metaPixelId: '77',
  emptyList: [],
  nil: null,
  cart: { shippingCharge: 49, packagingCost: 12, deliveryCost: 60 },
  delivery: { eta: '2 days', riders: [{ name: 'Ramesh', phone: '9800000077' }], riderPhone: '9800000077' },
};
const put = (slug, c, pin = 'pin') => db.query('insert into public.stores (slug, config, pin) values ($1, $2, $3)', [slug, JSON.stringify({ ...c, slug }), pin]);
await put('a', cfg);
await put('b', { businessName: 'B', whatsappNumber: '98000 00002', plan: 'business', planExpiresAt: '2026-01-01T00:00:00Z', products: null });
await put('gone', { businessName: 'G', whatsappNumber: '919800000003', plan: 'free' });
await db.exec("update public.stores set admin_status = 'deleted' where slug = 'gone'");
const as = async (role, q, p = [], claims = `{"role":"${role}"}`) => {
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  await db.exec(`set role ${role}`);
  try {
    return { rows: (await db.query(q, p)).rows };
  } catch (e) {
    return { err: e.message };
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claims', '', false)");
  }
};
const verify = async (n) => (await db.exec(rd(`shop-rules-${n}-verify.sql`))).at(-1).rows;
const pass = (r) => r.length > 5 && r.every((x) => x.result === 'PASS');
const conf = async (s) => (await one('select config c from public.stores where slug = $1', [s]))?.c;
const early = await db.exec(rd('shop-rules-2-forward.sql')).then(
  () => '',
  (e) => e.message,
);
await db.exec('rollback');
check('step 2 refuses to run before step 1', /run shop-rules-1/.test(early), early);

await db.exec(rd('shop-rules-1-forward.sql'));
await db.exec(rd('shop-rules-1-forward.sql'));
let v = await verify(1);
check(
  'verify 1',
  pass(v),
  v.filter((x) => x.result !== 'PASS'),
);
// codes
await db.exec(
  "insert into public.plan_codes (code, plan, days, label, once) values ('WEEK', 'premium', 7, '7 days free', true), ('COMBO', 'business', 30, '1 month free', false), ('OLD', 'premium', 7, 'x', true); update public.plan_codes set active = false where code = 'OLD'",
);
const claim = async (c, p) => (await as('anon', 'select public.plan_code_claim($1, $2) r', [c, p])).rows?.[0].r;
check('a code is known in any spelling', (await as('anon', "select public.plan_code_check(' co mbo ') r")).rows[0].r.days === 30);
for (const c of ['NOPE', 'OLD', '', null])
  check(`${c} is not a code`, (await as('anon', 'select public.plan_code_check($1) r', [c])).rows[0].r === null && (await claim(c, '9800000009')).reason === 'unknown');
check('the list itself is private', /permission denied/.test((await as('anon', 'select * from public.plan_codes')).err));
check('not a mobile number', (await claim('WEEK', '12345')).reason === 'phone');
check('a running plan is not made shorter', (await claim('COMBO', '919800000001')).reason === 'running' && (await conf('a')).planExpiresAt === cfg.planExpiresAt);
let r = await claim('combo', '+91 98000-00002');
let b = await conf('b');
check(
  'an ended shop gets its month',
  r.ok &&
    r.shop === 'b' &&
    b.plan === 'business' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(b.planExpiresAt) &&
    Math.abs(Date.parse(b.planExpiresAt) - Date.now() - 30 * 864e5) < 60000 &&
    b.businessName === 'B',
  [r, b],
);
r = await claim('WEEK', '9800000004');
check(
  'no shop yet: kept for the number',
  r.ok && r.shop === null && (await one("select plan from public.pending_signups where phone = '9800000004'")).plan === 'premium',
);
check('a once-only code works once', (await claim('WEEK', '919800000004')).reason === 'used');
check('a removed shop does not count', (await claim('WEEK', '9800000003')).shop === null);
r = await claim('COMBO', '9800000004');
check('a longer code replaces a shorter wait', r.ok);
check('the plan waiting for a number', (await as('anon', "select public.pending_signup_get('+919800000004') r")).rows[0].r.plan === 'business');
check('nothing waiting', (await as('anon', "select public.pending_signup_get('9811111119') r")).rows[0].r === null);
// costs
const costs = (await as('anon', "select public.store_private('a', 'pin') r")).rows[0].r;
check(
  'the private part with the PIN',
  isDeepStrictEqual(costs, {
    products: { 1: { cost: 60, options: { '2 kg': 0, '250 g': 60 } }, 3: { cost: null } },
    cart: { packagingCost: 12, deliveryCost: 60 },
    delivery: { riders: cfg.delivery.riders, riderPhone: '9800000077' },
  }),
  costs,
);
check('a shop with none', isDeepStrictEqual((await as('anon', "select public.store_private('b', 'pin') r")).rows[0].r, { products: {} }));
r = (await as('anon', "select public.store_private('a', 'bad') r")).rows[0].r;
check('not without', r.code === '42501' && !r.products && !r.cart);
const save = async (c, pin = 'pin') => (await as('anon', "select public.update_store_config('a', $2, $1) r", [JSON.stringify(c), pin])).rows?.[0].r;
const strip = (c) => {
  const x = JSON.parse(JSON.stringify(c));
  for (const p of x.products || [])
    if (p && typeof p === 'object') {
      delete p.cost;
      for (const o of p.variants?.options || []) delete o.cost;
    }
  delete x.ownerPhone;
  delete x.billingNote;
  delete x.managedBy;
  if (x.cart) x.cart = { shippingCharge: x.cart.shippingCharge };
  if (x.delivery) x.delivery = { eta: x.delivery.eta };
  return x;
};
check('a save without costs keeps every one', (await save({ ...strip(cfg), tagline: 'new', plan: 'free' })) === true);
let a = await conf('a');
check(
  '...and the notes, the plan and the sign-up phone',
  JSON.stringify(a.products) === JSON.stringify((await one('select $1::jsonb c', [JSON.stringify(P)])).c) &&
    a.tagline === 'new' &&
    a.plan === 'premium' &&
    a.ownerPhone === cfg.ownerPhone &&
    a.managedBy === 'u1' &&
    isDeepStrictEqual([a.cart, a.delivery], [cfg.cart, cfg.delivery]) &&
    a.billingNote.amount === 5,
  a,
);
const p2 = strip(cfg);
p2.products[0].price = 130;
p2.products.push({ id: 9, name: 'New', cost: 3 });
p2.products.splice(1, 1);
await save(p2);
a = await conf('a');
check(
  'an old page: prices change, costs stay, new ones are taken',
  a.products[0].price === 130 && a.products[0].cost === 60 && a.products.at(-1).cost === 3 && a.products.length === 4,
  a.products,
);
await save({ ...strip(cfg), cart: { shippingCharge: 30, packagingCost: 5 } });
a = await conf('a');
check('...in every part', isDeepStrictEqual(a.cart, { shippingCharge: 30, packagingCost: 5, deliveryCost: 60 }), a.cart);
const p3 = { ...strip(cfg), privateKnown: true };
p3.products[0].cost = 70;
await save(p3);
a = await conf('a');
check('a page that knows the costs is taken as it is', a.products[0].cost === 70 && !('cost' in a.products[0].variants.options[0]) && !a.cart.packagingCost && !a.delivery.riders && !('privateKnown' in a));
check('a wrong PIN saves nothing', (await save(cfg, 'no')) === false);
check(
  'nor does something that is not a shop',
  (await save([1])) === false && (await as('anon', "select public.update_store_config('a','pin',null) r")).rows[0].r === false,
);
check('a forged note is dropped', (await save({ ...cfg, managedBy: 'me', billingNote: { amount: 1 } })) && (await conf('a')).managedBy === 'u1');
await save({ ...cfg, privateKnown: true });
check(
  'Console notes: members only',
  (await as('authenticated', 'select * from public.console_store_notes()')).rows.length === 0 &&
    /denied/.test((await as('anon', 'select * from public.console_store_notes()')).err),
);
await db.exec("select set_config('test.member', 'yes', false)");
check('...and there for them', (await as('authenticated', 'select * from public.console_store_notes()')).rows[0].mgr === 'u1');
await db.exec(
  "insert into cron.job_run_details values (now() - interval '20 days'), (now()), (null); insert into public.otp_codes values ('1','2', now() - interval '3 days'), ('1','2', now())",
);
r = (await one('select public.tidy_old_records() r')).r;
check('tidy', r.runs === 1 && r.codes === 1, r);

const rem = async (s, p = 'pin') => (await as('anon', 'select public.store_remove($1, $2) r', [s, p])).rows[0].r;
check('delete: a wrong PIN', (await rem('b', 'no')).code === '42501');
check('delete: auto-pay is stopped first', (await rem('a')).result === 'autopay' && !(await one("select admin_status s from public.stores where slug = 'a'")).s);
check(
  'delete: closed, kept',
  (await rem('b')).result === 'removed' && (await one("select admin_status s, config ->> 'businessName' n from public.stores where slug = 'b'")).s === 'deleted',
);
await db.exec("update public.stores set admin_status = null where slug = 'b'");
await db.exec('update public.stores set config = config || \'{"autopayStopped":{"sub":"sub_A"}}\' where slug = \'a\'');
check('delete: auto-pay stopped, so it may', (await rem('a')).result === 'removed');
await db.exec("update public.stores set admin_status = null, config = config - 'autopayStopped' where slug = 'a'");
// step 2
const listing = JSON.stringify((await as('anon', 'select * from public.marketplace_listing order by slug')).rows);
await db.exec(rd('shop-rules-2-forward.sql'));
await db.exec(rd('shop-rules-2-forward.sql'));
v = await verify(2);
check(
  'verify 2',
  pass(v),
  v.filter((x) => x.result !== 'PASS'),
);
const pub = async (s) => (await as('anon', 'select public_config c from public.stores where slug = $1', [s])).rows[0].c;
const want = (await one('select $1::jsonb c', [JSON.stringify(strip({ ...cfg }))])).c;
check('the public shop: all but the private part, the notes and the sign-up phone', JSON.stringify(await pub('a')) === JSON.stringify(want), await pub('a'));
check('a shop with no products list', (await pub('b')).products === null);
check('the marketplace is the same', JSON.stringify((await as('anon', 'select * from public.marketplace_listing order by slug')).rows) === listing);
check(
  'nobody changes a plan from a page',
  /permission denied/.test((await as('anon', "select public.upgrade_store_plan('a','premium',null,null)")).err) &&
    /permission denied/.test((await as('authenticated', "select public.upgrade_store_plan('a','premium',null,null)")).err),
);
check('the server still can', !(await as('service_role', "select public.upgrade_store_plan('a','premium',null,null)")).err);
for (const q of ['select * from public.pending_signups', "insert into public.pending_signups values ('9','premium')", 'delete from public.pending_signups'])
  check(q.slice(0, 20), /permission denied/.test((await as('anon', q)).err));
await as('anon', "insert into storage.objects values ('product-images', 'a/1.jpg', 'x')");
await as('anon', "update storage.objects set body = 'y'");
check('a new photo goes in, an old one stays', (await one('select body from storage.objects')).body === 'x');
const ins = (slug, c, role = 'anon', claims) =>
  as(
    role,
    'insert into public.stores (slug, config, pin, admin_status) values ($1, $2, $3, $4)',
    [slug, JSON.stringify({ slug, products: [{ id: 1, cost: 5 }], ...c }), 'p', null],
    claims,
  );
check(
  'no plan for this number: no shop',
  /could not find a plan/.test((await ins('x1', { ownerPhone: '919822222222', plan: 'premium', planExpiresAt: '2099-01-01' })).err) && !(await conf('x1')),
);
await db.exec(
  "insert into public.pending_signups values ('9822222222', 'premium', now() + interval '180 days', 'sub_REAL'), ('9833333333', 'premium', now() - interval '1 day', null)",
);
r = await ins('x1', {
  ownerPhone: '919822222222',
  whatsappNumber: '919844444444',
  plan: 'premium',
  planExpiresAt: '2099-01-01',
  razorpaySubscriptionId: 'sub_A',
  managedBy: 'me',
});
a = await conf('x1');
check(
  'a paid sign-up gets exactly what was paid',
  !r.err && a.razorpaySubscriptionId === 'sub_REAL' && Date.parse(a.planExpiresAt) < Date.now() + 181 * 864e5 && !a.managedBy && a.ownerPhone === '919822222222',
  r.err || a,
);
check(
  '...once',
  !(await one("select 1 x from public.pending_signups where phone = '9822222222'")) && /could not find/.test((await ins('x2', { ownerPhone: '919822222222' })).err),
);
check('an ended plan does not count', /could not find/.test((await ins('x3', { ownerPhone: '919833333333' })).err));
check('no number, no shop', /could not find/.test((await ins('x4', {})).err));
check('the server may add a shop', !(await ins('x5', { plan: 'premium' }, 'service_role')).err);
await db.exec("select set_config('test.admin', 'owner', false)");
check('so may PocketLink Admin', !(await ins('x6', { plan: 'premium' }, 'authenticated')).err);
await db.exec("select set_config('test.admin', '', false)");
await db.exec(
  "insert into public.platform_settings values ('signups', false); insert into public.pending_signups values ('9855555555', 'premium', now() + interval '9 days', null)",
);
check('sign-ups paused: a paid number still goes through', !(await ins('x7', { ownerPhone: '919855555555' })).err && (await conf('x7')).plan === 'premium');
check('...others wait', /paused/.test((await ins('x8', { ownerPhone: '919866666666' })).err));
await db.exec('delete from public.platform_settings');
check('an order still goes in', !(await as('anon', "insert into public.orders (store_slug) values ('a')")).err);
r = (await as('anon', "select public.store_private('a', 'pin') r")).rows[0].r;
check('it is still there for the owner', r.products['1'].cost === 60 && r.delivery.riders.length === 1, r);
// undo
await db.exec(rd('shop-rules-2-ROLLBACK.sql'));
await db.exec(rd('shop-rules-2-ROLLBACK.sql'));
check('undo 2: the public shop as before', (await pub('a')).products[0].cost === 60 && !(await pub('a')).ownerPhone && !(await ins('y1', { plan: 'free' })).err);
await db.exec(rd('shop-rules-1-ROLLBACK.sql'));
await db.exec(rd('shop-rules-1-ROLLBACK.sql'));
check(
  'undo 1',
  (await one("select md5(prosrc) m from pg_proc where proname = 'update_store_config'")).m === '544340fb0874676dd5483eaed6a6314a' && (await save({ ...cfg })) === true,
);
await db.exec(rd('shop-rules-1-forward.sql'));
await db.exec(rd('shop-rules-2-forward.sql'));
check('and forward again', pass(await verify(1)) && pass(await verify(2)));

// The page's own three helpers (shared/shop-private.mjs) do what the database does.
for (const c of [cfg, { products: P }, { products: null, cart: null }, {}, { cart: { packagingCost: 0 }, delivery: {} }]) {
  const sql = async (q, p) => (await one(`select ${q} c`, p.map((x) => JSON.stringify(x)))).c;
  const mine = privateOf(c);
  const shown = withoutPrivate(c);
  const name = `page = database (${Object.keys(c).slice(0, 2)})`;
  check(`${name}: the private part`, isDeepStrictEqual(mine, await sql('public.shop_private($1::jsonb)', [c])), mine);
  const { ownerPhone: _o, billingNote: _b, managedBy: _m, ...open } = shown;
  const same = (x) => JSON.parse(JSON.stringify(x));
  check(`${name}: what is left`, isDeepStrictEqual(same(open), await sql('public.shop_public_config($1::jsonb)', [c])), open);
  check(`${name}: put back`, isDeepStrictEqual(same(withPrivate(shown, mine)), same(c)) && isDeepStrictEqual(await sql('public.shop_keep_private($1::jsonb, $2::jsonb)', [shown, c]), same(c)));
}
check('the page keeps what it names itself', withPrivate({ products: [{ id: 1, cost: 5 }], cart: { packagingCost: 1 } }, privateOf(cfg)).cart.packagingCost === 1);
check('nothing to add, nothing changed', withPrivate(cfg, null) === cfg && withPrivate(null, {}) === null);
await db.close();

for (const { name, passed, seen } of steps) test(name, () => assert.ok(passed, typeof seen === 'string' ? seen : JSON.stringify(seen)?.slice(0, 900)));
