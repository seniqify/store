-- Price check on orders (24 December 2026).
--
-- The server works every new order's bill out again from the shop's own settings
-- (shared/order-check.mjs, in the order-create function) and writes the answer
-- on the order:
--   price_check     'ok' | 'low' | 'unknown' | 'skip'   (null = not checked yet)
--   price_expected  what the bill comes to, when price_check is 'low'
-- The owner's order card shows a note when the two totals differ.
--
--   1. The two columns, and an index for "not checked yet".
--   2. orders_insert_guard: both start empty, and an order from a browser is
--      placed now, whatever the phone's clock says.
--   3. order_check_kick(): asks the server to check orders no page asked about.
--      The timer is in safe-orders-schedule.sql, run after order-create is live.
--
-- Safe to run again. Undo: safe-orders-ROLLBACK.sql. Check: safe-orders-verify.sql.
begin;
set local lock_timeout = '3s';

do $pre$
declare r record; v text;
begin
  if to_regclass('public.automation_secrets') is null then
    raise exception 'preflight: public.automation_secrets is missing - nothing changed';
  end if;
  for r in select * from (values
      ('public.orders_insert_guard()', '3b7acd9ca911d320a8f4b46f0195d24a', 'ace54a20b6e44bfb3f4626e0f4d72957')
    ) t(sig, was, will)
  loop
    if to_regprocedure(r.sig) is null then
      raise exception 'preflight: % is missing - nothing changed', r.sig;
    end if;
    select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v not in (r.was, r.will) then
      raise exception 'preflight: % is not the version this file was made for (%) - nothing changed', r.sig, v;
    end if;
  end loop;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. The columns
-- -----------------------------------------------------------------------------
alter table public.orders add column if not exists price_check text;
alter table public.orders add column if not exists price_expected numeric(12,2);
do $c$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_price_check_known' and conrelid = 'public.orders'::regclass) then
    alter table public.orders add constraint orders_price_check_known
      check (price_check is null or price_check in ('ok', 'low', 'unknown', 'skip')) not valid;
  end if;
end
$c$;
create index if not exists orders_price_check_waiting on public.orders (created_at)
  where price_check is null and status <> 'abandoned';

-- -----------------------------------------------------------------------------
-- 2. What a new order starts with
-- -----------------------------------------------------------------------------
create or replace function public.orders_insert_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  NEW.paid             := false;
  NEW.paid_at          := null;
  NEW.paid_via         := null;
  NEW.payment_ref      := null;
  NEW.payment_provider := null;

  -- The price check is the server's own answer, written after the order is saved.
  NEW.price_check      := null;
  NEW.price_expected   := null;

  -- An order from a browser is placed now, whatever the phone's clock says.
  if coalesce(current_setting('role', true), '') in ('anon', 'authenticated') then
    NEW.created_at := now();
  end if;

  -- payment_method is the customer's CHOICE (cod / online / upi), not evidence
  -- that money moved, so it is left as sent.

  -- A checkout writes exactly two statuses. Anything else -- 'delivered',
  -- 'confirmed', a value that skips the seller entirely -- becomes 'new'.
  if NEW.status is null or NEW.status not in ('new', 'abandoned') then
    NEW.status := 'new';
  end if;

  return NEW;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Orders no page asked about
-- -----------------------------------------------------------------------------
insert into public.automation_secrets (name, secret)
values ('order-check', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create or replace function public.order_check_kick()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v_secret text;
begin
  -- The order's own page asks first; this is for the ones no page asked about.
  if not exists (
    select 1 from public.orders o
     where o.price_check is null and o.status <> 'abandoned'
       and o.created_at > now() - interval '24 hours'
       and o.created_at < now() - interval '30 seconds') then
    return;
  end if;
  select secret into v_secret from public.automation_secrets where name = 'order-check';
  if v_secret is null then return; end if;
  perform net.http_post(
    url     := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/order-create',
    body    := '{"sweep": true}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 20000);
end;
$fn$;

revoke all on function public.order_check_kick() from public, anon, authenticated;

commit;
