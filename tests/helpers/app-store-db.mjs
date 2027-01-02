// A database with the App store, the live invoice code and three shops, for the
// App store's tests. Everything in memory.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { read, fnOf, hash } from './svc-db.mjs';

export { read, hash };
export const db = new PGlite({ extensions: { pgcrypto } });
export const PIN = hash('1234');
export const one = async (s, p) => (await db.query(s, p)).rows[0];
export const call = async (role, fn, args) => {
  const k = Object.keys(args); await db.exec(`set role ${role}`);
  try { return (await one(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map((x) => (args[x] && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x])))).r; }
  catch (e) { return { ERROR: e.message }; } finally { await db.exec('reset role'); }
};
export const shop = (fn, a = {}, slug = 'jeweller', pin = PIN) => call('anon', fn, { p_slug: slug, p_hashed_pin: pin, ...a });
export const server = (fn, a) => call('service_role', fn, a);
export const look = async (slug = 'jeweller') => (await one("select config #> '{theme,look}' as l from public.stores where slug = $1", [slug])).l;
export const order = (slug, item, no, amount, age = '0 minutes') => db.query("insert into public.store_item_orders (store_slug, item_id, amount_paise, razorpay_order_id, account, created_at) values ($1, $2, $3, $4, 'pocketlink', now() - $5::interval)", [slug, item, amount, no, age]);
export const SHOP = { businessName: 'Demo Jewellery', businessType: 'product', whatsappNumber: '919999900001', theme: { primary: '#0d9488', banner: 'mesh' }, products: [] };

export async function setUp() {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;
create schema extensions; create extension pgcrypto schema extensions; create schema auth; create function auth.uid() returns uuid language sql as $$ select null::uuid $$; create function auth.role() returns text language sql as $$ select 'anon' $$;
create table public.stores (slug text primary key, config jsonb, pin text, admin_status text, admin_status_at timestamptz, updated_at timestamptz default now());
create table public.automation_secrets (name text primary key, secret text not null, created_at timestamptz default now(), updated_at timestamptz default now()); create schema storage; create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table public.wallet_topups (id uuid primary key default gen_random_uuid(), store_slug text, razorpay_order_id text unique, razorpay_payment_id text, amount_paise integer, bonus_paise integer, account text, status text default 'created', paid_at timestamptz);
create table public.admin_seen (what text, target text, before jsonb, after jsonb, reason text);
create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean language sql security definer as $$ select exists (select 1 from public.stores where slug = p_slug and pin = p_hashed_pin) $$;
create function public.admin_require(p_what text) returns void language plpgsql security definer as $$ begin if coalesce(current_setting('test.admin', true), '') <> 'yes' then raise exception 'not on the admin team'; end if; end $$;
create function public.admin_log(p_action text, p_kind text, p_target text, p_before jsonb, p_after jsonb, p_reason text) returns void language sql security definer as $$ insert into public.admin_seen values (p_action, p_target, p_before, p_after, p_reason) $$;`);
  await db.exec(fnOf('waiter-check-forward.sql', 'dine_refused'));
  await db.exec(read('invoices-forward.sql')); await db.exec(read('invoices-no-sac-forward.sql')); await db.exec(fnOf('signup-paid-first-forward.sql', 'pl_invoice_record'));
  await db.exec("update public.pl_seller set legal_name = 'TEST PRIVATE LIMITED', gstin = '27AAPFU0939F1ZV', address = 'Main Road', state_code = '27', sac_coins = '998599', enabled = true where id");
  for (const [s, c] of [['jeweller', SHOP], ['mangal', { ...SHOP, businessName: 'Mangal' }], ['tadka', { ...SHOP, businessType: 'restaurant' }]]) await db.query('insert into public.stores (slug, config, pin) values ($1, $2, $3)', [s, JSON.stringify(c), PIN]);
  await db.exec(read('app-store-forward.sql')); await db.exec(read('app-store-forward.sql'));
}

/** Part 2 on top, and the price list of part 3: orders, a net.http_post that is written down, shops of every kind. */
export async function setUp2() {
  await setUp();
  await db.exec(`create table public.orders (id uuid primary key default gen_random_uuid(), store_slug text, customer_name text, customer_phone text, destination text, pincode text,
  payment_method text, notes text, items jsonb, item_count int, total numeric, status text default 'new', paid boolean default false, advance_due numeric, advance_paid numeric, created_at timestamptz default now());
create schema net; create table public.net_seen (url text, body jsonb, secret text);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as $$ insert into public.net_seen values (url, body, headers ->> 'x-sweep-secret'); select 1::bigint $$;
create schema cron; create table cron.job (jobid bigserial, jobname text, schedule text, command text);
create function cron.unschedule(j bigint) returns boolean language sql as $$ delete from cron.job where jobid = j returning true $$;
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid $$;`);
  for (const f of ['stay_num', 'stay_date', 'stay_rules']) await db.exec(fnOf('hotel-rooms-forward.sql', f));
  for (const [s, c] of Object.entries(KINDS)) await db.query('insert into public.stores (slug, config, pin) values ($1, $2, $3)', [s, JSON.stringify({ ...SHOP, businessName: s, ...c }), PIN]);
  await db.exec(read('app-store-2-forward.sql')); await db.exec(read('app-store-2-forward.sql')); await db.exec(read('app-store-3-forward.sql')); await db.exec(read('app-store-3-forward.sql'));
}
export const KINDS = { rooms: { businessType: 'restaurant', stay: { on: true, kind: 'resort', types: [{ id: 'a', name: 'Room', price: 2000, rooms: ['1', '2'] }] } }, parlour: { businessType: 'service', booking: { mode: 'shop' } }, askonly: { businessType: 'service' } };
/** Gives a shop something, as a payment would. */
let gave = 0;
export async function give(slug, item) {
  const { price_paise: p } = await one('select price_paise from public.store_items where id = $1', [item]); gave += 1;
  await order(slug, item, `order_give${gave}`, p); return server('app_store_paid', { p_order_id: `order_give${gave}`, p_payment_id: `pay_give${gave}`, p_amount_paise: p });
}
