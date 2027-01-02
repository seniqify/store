-- ============================================================================
-- shop-isolation: what a browser without a key can still do in somebody's shop.
--
-- Run by hand in the SQL editor, after pin-login-forward.sql. Safe to run twice.
-- Put the website live first: the old pages ask for the visit numbers without a
-- key, and would show 0 visits until they are reloaded. Nothing else changes.
--
--   1. orders       the browser places an order; it does not say what happened
--                   to it (booked, delivered, confirmed, refunded, paid).
--   2. visits       a shop's visitor numbers need that shop's key.
--   3. consent      60 WhatsApp choices an hour from one address in one shop.
--   4. grants       reads and writes no page uses are taken away.
--
-- shop-rules-2-verify.sql asks that a browser may add to ai_searches: that row
-- says FAIL after this file, as meant.
--
-- Undo: shop-isolation-ROLLBACK.sql. Check: shop-isolation-verify.sql.
-- ============================================================================
begin;
set local lock_timeout = '3s';
set local search_path = public, pg_temp;

do $pre$
declare
  v_bad text;
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null or to_regprocedure('public.request_ip()') is null then
    raise exception 'preflight: run pin-login-forward.sql first - nothing changed';
  end if;
  if to_regprocedure('public.record_whatsapp_consent(text,text,boolean,text)') is null then
    raise exception 'preflight: record_whatsapp_consent is not there - nothing changed';
  end if;
  -- The guard below empties these. One that may not be empty would stop orders.
  select string_agg(a.attname, ', ') into v_bad
    from pg_attribute a
   where a.attrelid = 'public.orders'::regclass and a.attnum > 0 and not a.attisdropped and a.attnotnull
     and a.attname in ('awb', 'courier', 'shipment_id', 'shipment_status', 'shipment_outcome', 'shipping_cost', 'tracking_url',
       'label_url', 'booked_at', 'delivered_at', 'returned_at', 'cod_remitted_at', 'customer_confirmed_at', 'confirm_msg',
       'delivery_choice', 'delivery_choice_at', 'delivery_choice_address', 'delivery_choice_sent_at',
       'payment_link_id', 'payment_link_url', 'payment_link_created_at');
  if v_bad is not null then
    raise exception 'preflight: orders.% may not be empty - nothing changed', v_bad;
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Orders from a browser
-- ---------------------------------------------------------------------------
-- The columns below are written by the server later. The name sorts before
-- orders_insert_guard and orders_payment_automation, so it runs first.
--
-- NOT security definer, on purpose: current_user is then the browser role only
-- for a direct insert, and the owner inside dine_order, svc_book and the like.
-- jsonb_populate_record skips a column this database does not have.
create or replace function public.orders_browser_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  return jsonb_populate_record(new, '{
    "awb": null, "courier": null, "shipment_id": null, "shipment_status": null, "shipment_outcome": null,
    "shipping_cost": null, "tracking_url": null, "label_url": null, "booked_at": null, "delivered_at": null,
    "returned_at": null, "cod_remitted_at": null, "customer_confirmed_at": null, "confirm_msg": null,
    "delivery_choice": null, "delivery_choice_at": null, "delivery_choice_address": null, "delivery_choice_sent_at": null,
    "payment_link_id": null, "payment_link_url": null, "payment_link_created_at": null
  }'::jsonb);
end;
$$;
revoke all on function public.orders_browser_guard() from public, anon, authenticated;

drop trigger if exists orders_browser_guard on public.orders;
create trigger orders_browser_guard before insert on public.orders
  for each row execute function public.orders_browser_guard();

-- ---------------------------------------------------------------------------
-- 2. Visitor numbers
-- ---------------------------------------------------------------------------
create or replace function public.get_store_view_stats(p_slug text, p_hashed_pin text)
returns table (today integer, this_week integer, last_week integer, total integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.verify_store_pin(p_slug, p_hashed_pin) is not true then
    return;
  end if;
  return query
    with d as (select (now() at time zone 'Asia/Kolkata')::date as today)
    select count(*) filter (where v.viewed_on = d.today)::int,
           count(*) filter (where v.viewed_on > d.today - 7)::int,
           count(*) filter (where v.viewed_on > d.today - 14 and v.viewed_on <= d.today - 7)::int,
           count(*)::int
      from public.store_views v, d
     where v.store_slug = p_slug;
end;
$$;
revoke all on function public.get_store_view_stats(text, text) from public;
grant execute on function public.get_store_view_stats(text, text) to anon, authenticated, service_role;
-- the one without a key stays for the service role (and for the undo)
revoke all on function public.get_store_view_stats(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. WhatsApp choices: one address cannot opt a whole customer list in or out
-- ---------------------------------------------------------------------------
alter table public.whatsapp_consents add column if not exists ip_h text;
create index if not exists whatsapp_consents_ip_idx on public.whatsapp_consents (ip_h, created_at) where ip_h is not null;

create or replace function public.record_whatsapp_consent(p_slug text, p_phone text, p_granted boolean, p_wording text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_last  boolean;
  v_ip    text := md5('consent' || public.request_ip());   -- null without an address
begin
  if p_granted is null or v_phone !~ '^[6-9][0-9]{9}$' then
    return false;
  end if;
  if not exists (select 1 from public.stores s where s.slug = p_slug) then
    return false;
  end if;

  -- The newest choice already says this: nothing to add.
  select c.granted into v_last
    from public.whatsapp_consents c
   where c.store_slug = p_slug and c.phone = v_phone
   order by c.id desc
   limit 1;
  if v_last is not distinct from p_granted then
    return true;
  end if;

  -- 60 an hour: many real shoppers share one address on a phone network.
  if v_ip is not null and (select count(*) from public.whatsapp_consents c
      where c.ip_h = v_ip and c.store_slug = p_slug and c.created_at > now() - interval '1 hour') >= 60 then
    return false;
  end if;

  insert into public.whatsapp_consents (store_slug, phone, granted, source, wording, ip_h)
  values (p_slug, v_phone, p_granted, 'checkout', left(nullif(trim(coalesce(p_wording, '')), ''), 300), v_ip);
  return true;
end;
$$;
revoke all on function public.record_whatsapp_consent(text, text, boolean, text) from public;
grant execute on function public.record_whatsapp_consent(text, text, boolean, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Reads and writes no page uses
-- ---------------------------------------------------------------------------
-- No row was readable here (row level security), but one careless policy later
-- would have opened the whole table. The team still reads as `authenticated`.
revoke select, update, delete, truncate, references, trigger on public.orders from anon;
revoke update, delete, truncate, references, trigger on public.orders from authenticated;
revoke select, update, delete, truncate, references, trigger on public.store_views from anon;
revoke update, delete, truncate, references, trigger on public.store_views from authenticated;

do $grants$
begin
  -- what shoppers asked the shop's assistant: written by /api/ai-chat now
  if to_regclass('public.ai_searches') is not null then
    revoke all on public.ai_searches from anon, authenticated;
  end if;
  if to_regclass('public.crm_team') is not null then
    revoke all on public.crm_team from anon;
  end if;
  if to_regclass('public.console_audit') is not null then
    revoke all on public.console_audit from anon;
    revoke truncate, references, trigger on public.console_audit from authenticated;
  end if;
  if to_regclass('public.ads_testers') is not null then
    revoke truncate, references, trigger on public.ads_testers from authenticated;
  end if;
  -- adds a wrong try to any phone's code; nothing calls it
  if to_regprocedure('public.increment_otp_attempts(text)') is not null then
    revoke all on function public.increment_otp_attempts(text) from public, anon, authenticated;
  end if;
end
$grants$;

notify pgrst, 'reload schema';
commit;
