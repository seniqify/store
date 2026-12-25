// A real Postgres (PGlite) with the message tables of this project, built from
// the repo's own SQL files, for the tests of supabase/wa-own-number-forward.sql.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const read = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

const BASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create schema net;
  create table net.calls (url text, body jsonb, headers jsonb);
  create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer) returns bigint language sql as
    $$ insert into net.calls values (url, body, headers) returning 1::bigint $$;
  create table public.stores (id uuid primary key default gen_random_uuid(), slug text unique not null, pin text, config jsonb not null default '{}', created_at timestamptz default now());
  create table public.orders (
    id uuid primary key default gen_random_uuid(), store_slug text not null, customer_name text, customer_phone text, destination text, pincode text,
    payment_method text, notes text, items jsonb, item_count integer, subtotal numeric, tax numeric, shipping numeric, packaging numeric, cod_fee numeric,
    total numeric, status text, paid boolean default false, awb text, courier text, confirm_token uuid default gen_random_uuid(), advance_due numeric, advance_paid numeric,
    prepay_discount numeric, price_check text, price_expected numeric, created_at timestamptz not null default now(), delivered_at timestamptz, returned_at timestamptz,
    shipment_outcome text, shipment_status text, shipment_updated_at timestamptz, customer_confirmed_at timestamptz, accepted_at timestamptz, updated_at timestamptz, shipped_at timestamptz);
  create table public.automation_secrets (name text primary key, secret text not null);
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.crm_team (user_id uuid primary key, name text, role text);
  create function public.verify_store_pin(p_slug text, p_hashed_pin text) returns boolean language sql stable security definer as
    $$ select exists (select 1 from public.stores where slug = p_slug and pin = p_hashed_pin) $$;
`;

/** One function, exactly as the named file defines it. */
export function functionFrom(file, name) {
  const sql = read(file);
  const at = sql.indexOf(`create or replace function public.${name}(`);
  if (at < 0) throw new Error(`${name} is not in ${file}`);
  const tag = sql.slice(at).match(/as (\$[a-z_]*\$)/)[1];
  const open = sql.indexOf(tag, at) + tag.length;
  return `${sql.slice(at, sql.indexOf(tag, open) + tag.length)};`;
}

export const PATCHED = ['wallet_debit', 'order_message_claim', 'cart_reminders_due', 'ship_updates_due', 'review_asks_due'];

/** Parameters the functions take as jsonb (everything else is passed as it is). */
const JSON_ARGS = new Set(['p_items', 'p_body', 'p_t', 'p_a', 'p_x', 'p_o', 'p_vals']);

/** The part of supabase-js the functions use: rpc(name, args) -> value. */
export function rpcOver(db) {
  return async (name, args = {}) => {
    const keys = Object.keys(args);
    const vals = keys.map((k) => (JSON_ARGS.has(k) && args[k] != null ? JSON.stringify(args[k]) : args[k] ?? null));
    const { rows } = await db.query(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    return rows[0]?.r ?? null;
  };
}

// The live versions, in the order the database got them. Reviews have tables of
// their own; the few pieces review_asks_due reads are stood in for.
const REVIEW_PIECES = `
  alter table public.store_message_settings add column review_ask_auto boolean not null default false, add column review_ask_since timestamptz,
    add column review_ask_days integer not null default 2, add column review_ask_couriers boolean not null default true, add column review_ask_manual boolean not null default true;
  create function public.review_ask_ok(p_order public.orders, p_cfg jsonb) returns boolean language sql stable as $$ select true $$;
  create function public.review_ask_fresh(p_order uuid) returns boolean language sql stable as $$ select true $$;`;
const LADDER = 'supabase/plan-ladder-forward.sql';
const bench = () => [
  ...['wallet', 'whatsapp-consent', 'cart-reminders', 'offers', 'messages-v2', 'delivery-tools', 'whatsapp-coins'].map((f) => read(`supabase/${f}-forward.sql`)),
  REVIEW_PIECES,
  functionFrom('supabase/review-asks-auto-forward.sql', 'review_ask_price_paise'),
  ...['store_plan_limited', 'cart_reminders_due', 'review_asks_due'].map((f) => functionFrom(LADDER, f)),
  'revoke all on function public.review_asks_due(integer, timestamptz) from public, anon, authenticated',
];

export async function waDb({ forward = true } = {}) {
  const db = await PGlite.create();
  await db.exec(BASE);
  for (const sql of bench()) await db.exec(sql);
  if (forward) await db.exec(read('supabase/wa-own-number-forward.sql'));
  return db;
}

/** md5 of the live text of the functions the new SQL changes. */
export async function patchedMd5(db) {
  const { rows } = await db.query('select proname, md5(pg_get_functiondef(oid)) as m from pg_proc where pronamespace = \'public\'::regnamespace and proname = any ($1)', [PATCHED]);
  return Object.fromEntries(rows.map((r) => [r.proname, r.m]));
}
