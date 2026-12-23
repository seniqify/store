-- orders-one-call-forward.sql
--
-- Manage was slow for a big shop because a full read of its orders took 8
-- requests one after another (get_store_orders, then get_store_orders_before
-- 500 at a time) and its totals 9 more (get_store_order_facts, 1,000 rows a
-- request). Each request waits 0.3-1.7 s for the server's first byte from
-- India, so a full read took 4-8 seconds.
--
-- Adds FOUR read-only functions that answer in ONE request, as one JSON value
-- (a single value is not cut at the API's 1,000-row limit):
--
--   get_store_orders_recent(slug, pin, days)  the last 30 days of real orders,
--                                             never fewer than the newest 500;
--                                             older ones stay in the database
--                                             and the sales statement (founder,
--                                             2026-12-24)
--   get_store_orders_all(slug, pin)          every real order (Customers, Stats)
--   get_store_order_facts_all(slug, pin)     get_store_order_facts, in one value
--   get_store_abandoned_carts_all(slug, pin) get_store_abandoned_carts, in one value
--
-- The order lists leave out the ad-tracking columns (client_ua, fbc, fbp) and
-- every empty field, and send the column list once; the app puts the empty
-- fields back as null. For a big shop that halves the size.
--
-- The last two call the existing functions, so their rules (PIN check, what
-- is withheld) stay in one place. The order lists use the same filter as
-- get_store_orders / get_store_orders_before: real orders only, abandoned
-- checkouts are never sent to the shop.
--
-- Same boundary as the others: PIN-checked once, before any row, through
-- verify_store_pin (a wrong PIN gives an empty list, never an error).
-- VOLATILE, SECURITY DEFINER, pinned search_path. PUBLIC is revoked and the
-- browser roles are granted explicitly.
--
-- Unchanged: every existing function, public.orders, its rows, triggers,
-- policies and grants. Manage falls back to paging if these are missing.
--
-- Run ONCE in the Supabase SQL editor, then orders-one-call-verify.sql.
-- Idempotent: running it twice is harmless.
-- Undo: orders-one-call-ROLLBACK.sql.

begin;

do $pre$
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null then
    raise exception 'preflight: public.verify_store_pin(text,text) does not exist -- nothing changed';
  end if;
  if to_regprocedure('public.get_store_order_facts(text,text)') is null then
    raise exception 'preflight: public.get_store_order_facts(text,text) does not exist -- nothing changed';
  end if;
  if to_regprocedure('public.get_store_abandoned_carts(text,text)') is null then
    raise exception 'preflight: public.get_store_abandoned_carts(text,text) does not exist -- nothing changed';
  end if;
end
$pre$;

create or replace function public.get_store_orders_recent(
  p_slug       text,
  p_hashed_pin text,
  p_days       integer default 30
)
returns json
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
declare
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 3650);
  v_cols  json;
  v_rows  json;
  v_kept  bigint;
  v_total bigint;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return json_build_object('columns', '[]'::json, 'rows', '[]'::json, 'older', 0, 'days', v_days);
  end if;
  -- Every column of public.orders except the ad-tracking ones (client_ua, fbc,
  -- fbp: written by the shop page for Meta, never shown in Manage). Rows leave
  -- out empty fields; the app puts them back as null from this list.
  select coalesce(json_agg(c.column_name::text order by c.ordinal_position), '[]'::json)
    into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'orders'
     and c.column_name not in ('client_ua', 'fbc', 'fbp');
  -- The last p_days days of real orders, and never fewer than the newest 500,
  -- so a quiet shop still sees all its recent orders. Same filter as
  -- get_store_orders: abandoned checkouts are never sent to the shop.
  with real as (
    select o.*, row_number() over (order by o.created_at desc, o.id desc) as rn
      from public.orders o
     where o.store_slug = p_slug
       and lower(coalesce(o.status, '')) <> 'abandoned'
  ), pick as (
    select * from real
     where rn <= 500 or created_at > now() - make_interval(days => v_days)
  )
  select coalesce(json_agg(jsonb_strip_nulls(to_jsonb(p) - 'rn' - 'client_ua' - 'fbc' - 'fbp')
                           order by p.created_at desc, p.id desc), '[]'::json),
         count(*)
    into v_rows, v_kept
    from pick p;
  select count(*) into v_total
    from public.orders o
   where o.store_slug = p_slug
     and lower(coalesce(o.status, '')) <> 'abandoned';
  return json_build_object('columns', v_cols, 'rows', v_rows, 'older', v_total - v_kept, 'days', v_days);
end;
$function$;

comment on function public.get_store_orders_recent(text, text, integer) is
  'PIN-checked: a store''s real orders from the last p_days days (at least the newest 500), newest first, in one request: { columns, rows, older, days }. Older orders stay in the database and in the sales statement.';

create or replace function public.get_store_orders_all(
  p_slug       text,
  p_hashed_pin text
)
returns json
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
declare
  v_cols json;
  v_rows json;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return json_build_object('columns', '[]'::json, 'rows', '[]'::json, 'older', 0);
  end if;
  -- Every column of public.orders except the ad-tracking ones (client_ua, fbc,
  -- fbp: written by the shop page for Meta, never shown in Manage). Rows leave
  -- out empty fields; the app puts them back as null from this list.
  select coalesce(json_agg(c.column_name::text order by c.ordinal_position), '[]'::json)
    into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'orders'
     and c.column_name not in ('client_ua', 'fbc', 'fbp');
  select coalesce(json_agg(jsonb_strip_nulls(to_jsonb(o) - 'client_ua' - 'fbc' - 'fbp')
                           order by o.created_at desc, o.id desc), '[]'::json)
    into v_rows
    from public.orders o
   where o.store_slug = p_slug
     and lower(coalesce(o.status, '')) <> 'abandoned';
  return json_build_object('columns', v_cols, 'rows', v_rows, 'older', 0);
end;
$function$;

comment on function public.get_store_orders_all(text, text) is
  'PIN-checked: every real order of a store, newest first, in one request: { columns, rows, older: 0 }. For screens that need the whole history (Customers, Stats).';

create or replace function public.get_store_order_facts_all(
  p_slug       text,
  p_hashed_pin text
)
returns json
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
begin
  -- get_store_order_facts does the PIN check and decides every row. Rows leave
  -- out empty fields; the app puts them back from `columns`.
  return (
    with f as (
      select to_jsonb(x) as j from public.get_store_order_facts(p_slug, p_hashed_pin) x
    )
    select json_build_object(
      'columns', coalesce((select json_agg(k) from jsonb_object_keys((select j from f limit 1)) k), '[]'::json),
      'rows', coalesce((select json_agg(jsonb_strip_nulls(j)
                                 order by (j ->> 'created_at') desc, (j ->> 'id') desc) from f), '[]'::json))
  );
end;
$function$;

comment on function public.get_store_order_facts_all(text, text) is
  'get_store_order_facts in one request (same PIN check, same rows): { columns, rows }, instead of pages of 1,000.';

create or replace function public.get_store_abandoned_carts_all(
  p_slug       text,
  p_hashed_pin text
)
returns json
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
begin
  -- get_store_abandoned_carts does the PIN check and withholds what it withholds.
  return coalesce((
    select json_agg(c order by c.created_at desc)
      from public.get_store_abandoned_carts(p_slug, p_hashed_pin) c
  ), '[]'::json);
end;
$function$;

comment on function public.get_store_abandoned_carts_all(text, text) is
  'get_store_abandoned_carts as one JSON array (same PIN check, same rows), one request instead of pages of 1,000.';

revoke all on function public.get_store_orders_recent(text, text, integer) from public;
revoke all on function public.get_store_orders_all(text, text) from public;
revoke all on function public.get_store_order_facts_all(text, text) from public;
revoke all on function public.get_store_abandoned_carts_all(text, text) from public;
grant execute on function public.get_store_orders_recent(text, text, integer) to anon, authenticated, service_role;
grant execute on function public.get_store_orders_all(text, text) to anon, authenticated, service_role;
grant execute on function public.get_store_order_facts_all(text, text) to anon, authenticated, service_role;
grant execute on function public.get_store_abandoned_carts_all(text, text) to anon, authenticated, service_role;

commit;
