// Hotel rooms: supabase/hotel-rooms-*.sql on a real Postgres (in memory), with
// the live restaurant, order, alert and review rules around it. Used by
// tests/hotel-rooms-db.test.mjs.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

export const read = (f) => readFileSync(fileURLToPath(new URL(`../../supabase/${f}`, import.meta.url)), 'utf8').replace(/\r/g, '');
export const hash = (p) => createHash('sha256').update('snq1_' + p).digest('hex');
/** One function, word for word, out of a migration file. */
export const fnOf = (file, name) => {
  const s = read(file); const at = s.indexOf(`create or replace function public.${name}(`);
  const tag = /as (\$\w*\$)/.exec(s.slice(at)); const open = at + tag.index + tag[0].length;
  return s.slice(at, s.indexOf(`${tag[1]};`, open) + tag[1].length + 1);
};
const between = (file, a, b) => { const s = read(file); const i = s.indexOf(a); return s.slice(i, s.indexOf(b, i)); };

export const db = new PGlite({ extensions: { pgcrypto } });
export const PIN = hash('1234');
export const one = async (s, p) => (await db.query(s, p)).rows[0];
const isJson = (v) => v && typeof v === 'object' && !(v instanceof Date);
/** Call as a browser would: role anon, errors as { ERROR, detail }. */
export const rpc = async (fn, a = {}, role = 'anon') => {
  const k = Object.keys(a);
  await db.exec(`set role ${role}`);
  try {
    const r = (await one(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map((x) => (isJson(a[x]) ? JSON.stringify(a[x]) : a[x])))).r;
    return r?.code === '42501' ? { ERROR: r.message, REFUSED: true } : r;
  } catch (e) { return { ERROR: e.message, detail: e.detail }; } finally { await db.exec('reset role'); }
};
export const own = (fn, a = {}, slug = 'panch') => rpc(fn, { p_slug: slug, p_hashed_pin: PIN, ...a });
export const set = (id, action, p = {}) => own('stay_set', { p_id: id, p_action: action, p });
export const change = (token, action, p = {}) => rpc('stay_change', { p_token: token, p_action: action, p });

// The hotel's days: they change at 5 in the morning, India time.
export const today = new Date(Date.now() + 0.5 * 3600e3).toISOString().slice(0, 10);
export const day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const dow = (n) => new Date(`${day(n)}T00:00:00Z`).getUTCDay();

export const HOTEL = {
  businessName: 'Hotel Panchgani View', businessType: 'restaurant', whatsappNumber: '919999900000', upi: 'panch@okaxis',
  stay: {
    on: true, adv: 20, cancel: 2, gst: 5, bed: 400, bf: 120, pick: { from: 'ST stand', price: 150 },
    types: [
      { id: 'std', name: 'Standard room', price: 1400, wknd: 1800, base: 2, max: 3, rooms: ['101', '102', '103'] },
      { id: 'dlx', name: 'Deluxe AC room', price: 2200, wknd: 2800, base: 2, max: 3, rooms: ['201', '202'] },
      { id: 'fam', name: 'Family room', price: 3800, wknd: 4800, base: 4, max: 6, rooms: ['305'] },
    ],
    special: [],
  },
  products: [{ id: 'poha', name: 'Poha', price: 60, category: 'c1' }, { id: 'thali', name: 'Veg thali', price: 180, category: 'c1', stock: 50 }, { id: 'tea', name: 'Tea', price: 20, category: 'c1' }],
};
export const setCfg = (over = {}, slug = 'panch') => db.query('update public.stores set config = $1 where slug = $2', [JSON.stringify({ ...HOTEL, ...over, stay: { ...HOTEL.stay, ...(over.stay || {}) } }), slug]);
let ph = 0;
export const phone = () => `97${String(10000000 + (ph += 1))}`;

/** The price the page shows for these rooms and nights, worked out by hand. */
export const priceOf = (types, from, to) => {
  let s = 0;
  for (let n = from; n < to; n += 1) for (const id of types) { const t = HOTEL.stay.types.find((x) => x.id === id); s += [5, 6].includes(dow(n)) ? t.wknd : t.price; }
  return s;
};

export async function base() {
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
create schema cron; create table cron.job (jobid bigserial, jobname text, schedule text, command text, active boolean default true);
create function cron.unschedule(id bigint) returns boolean language sql as $$ delete from cron.job where jobid = id returning true $$;
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid $$;`);
  await db.exec(fnOf('order-tracking.sql', 'order_city'));
  for (const f of ['shipment_outcome_of', 'orders_payment_automation']) await db.exec(fnOf('payments-automation.sql', f));
  await db.exec(fnOf('paid-at-guard-forward.sql', 'orders_payment_time_guard'));
  await db.exec(fnOf('security-phase-1-forward.sql', 'orders_insert_guard'));
  for (const f of ['store_plan_limited', 'store_plan_paused', 'orders_plan_paused_guard']) await db.exec(fnOf('plan-ladder-forward.sql', f));
  await db.exec(`create trigger orders_insert_guard before insert on public.orders for each row execute function public.orders_insert_guard();
create trigger orders_plan_paused_guard before insert on public.orders for each row execute function public.orders_plan_paused_guard();
create trigger orders_payment_automation before insert or update of status, shipment_status on public.orders for each row execute function public.orders_payment_automation();
create trigger orders_payment_time_guard before update on public.orders for each row when (old.paid is not true and new.paid is true) execute function public.orders_payment_time_guard();`);
  await db.query('insert into public.stores values ($1, $2, $3), ($4, $5, $3)', ['panch', JSON.stringify(HOTEL), PIN, 'dhaba', JSON.stringify({ ...HOTEL, stay: undefined })]);
  for (const f of ['push-alerts-forward.sql', 'restaurant-forward.sql', 'hotel-dine-forward.sql', 'hotel-link-only-forward.sql', 'hotel-asks-forward.sql']) await db.exec(read(f));
  await db.exec(fnOf('advance-part2-forward.sql', 'get_order_by_token'));
  for (const f of ['hotel-fixes-forward.sql', 'order-kind-alerts-forward.sql', 'waiter-check-forward.sql']) await db.exec(read(f));
  await db.exec(between('reviews-verified-forward.sql', 'create table if not exists public.product_reviews', 'create table if not exists public.reviews_access_preserved'));
  for (const f of ['review_product_id', 'submit_review']) await db.exec(fnOf('reviews-verified-forward.sql', f));
  await db.exec(`insert into public.push_subscriptions (store_slug, audience, endpoint, p256dh, auth) values ('panch', 'owner', 'https://push.example/1', '${'k'.repeat(87)}', '${'a'.repeat(22)}')`);
}
