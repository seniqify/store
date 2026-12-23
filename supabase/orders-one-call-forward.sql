-- orders-one-call-forward.sql
--
-- Manage was slow for a big shop because a full read of its orders took 8
-- requests one after another (get_store_orders, then get_store_orders_before
-- 500 at a time) and its totals 9 more (get_store_order_facts, 1,000 rows a
-- request). Each request waits 0.3-1.7 s for the server's first byte from
-- India, so a full read took 4-8 seconds.
--
-- Adds THREE read-only functions that answer in ONE request, as one JSON value
-- (a single value is not cut at the API's 1,000-row limit):
--
--   get_store_orders_all(slug, pin)         every real order, newest first -
--                                           exactly what paging returns
--   get_store_order_facts_all(slug, pin)    get_store_order_facts, in one value
--   get_store_abandoned_carts_all(slug, pin) get_store_abandoned_carts, in one value
--
-- The last two call the existing functions, so their rules (PIN check, what
-- is withheld) stay in one place. The first uses the same filter as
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
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return '[]'::json;            -- empty list, exactly like get_store_orders
  end if;
  return coalesce((
    select json_agg(o order by o.created_at desc, o.id desc)
      from public.orders o
     where o.store_slug = p_slug
       and lower(coalesce(o.status, '')) <> 'abandoned'
  ), '[]'::json);
end;
$function$;

comment on function public.get_store_orders_all(text, text) is
  'PIN-checked: every real order of a store, newest first, as one JSON array. One request instead of paging get_store_orders / get_store_orders_before.';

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
  -- get_store_order_facts does the PIN check and decides every row.
  return coalesce((
    select json_agg(f order by f.created_at desc, f.id desc)
      from public.get_store_order_facts(p_slug, p_hashed_pin) f
  ), '[]'::json);
end;
$function$;

comment on function public.get_store_order_facts_all(text, text) is
  'get_store_order_facts as one JSON array (same PIN check, same rows), so the totals are one request instead of pages of 1,000.';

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

revoke all on function public.get_store_orders_all(text, text) from public;
revoke all on function public.get_store_order_facts_all(text, text) from public;
revoke all on function public.get_store_abandoned_carts_all(text, text) from public;
grant execute on function public.get_store_orders_all(text, text) to anon, authenticated, service_role;
grant execute on function public.get_store_order_facts_all(text, text) to anon, authenticated, service_role;
grant execute on function public.get_store_abandoned_carts_all(text, text) to anon, authenticated, service_role;

commit;
