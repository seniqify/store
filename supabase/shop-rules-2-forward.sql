-- Shop rules, part 2 (24 December 2026). Run AFTER part 1, the new plan-activate
-- and the new site are live.
--
--   1. A new shop's plan comes from the plan kept for its number
--      (pending_signups), read here in the database.
--   2. Plans, waiting sign-ups and uploaded photos are changed by the server only.
--   3. public_config leaves out what is the owner's own business: the private part
--      of a shop (shop_private, part 1) and the two office notes.
--   4. Rights nobody uses are taken off tables and internal functions.
--
-- Safe to run again. Undo: shop-rules-2-ROLLBACK.sql. Check: shop-rules-2-verify.sql.
begin;
set local lock_timeout = '3s';

do $pre$
begin
  if to_regprocedure('public.store_private(text,text)') is null or to_regprocedure('public.plan_code_claim(text,text)') is null
     or to_regprocedure('public.pending_signup_get(text)') is null then
    raise exception 'preflight: run shop-rules-1-forward.sql first - nothing changed';
  end if;
  if current_setting('server_version_num')::int < 170000 then
    raise exception 'preflight: needs Postgres 17 - nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. A new shop's plan
-- -----------------------------------------------------------------------------
-- Fires after stores_signup_gate (triggers run by name), which still decides
-- whether sign-ups are open.
create or replace function public.stores_signup_plan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_role  text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_phone text := right(regexp_replace(coalesce(new.config->>'ownerPhone', new.config->>'whatsappNumber', ''), '[^0-9]', '', 'g'), 10);
  v_wait  public.pending_signups%rowtype;
begin
  if v_role not in ('anon', 'authenticated') or public.admin_role() is not null then
    return new;
  end if;
  select * into v_wait from public.pending_signups w
   where w.phone = v_phone and (w.plan_expires_at is null or w.plan_expires_at > now())
   for update;
  if not found or length(v_phone) <> 10 then
    raise exception 'We could not find a plan for this number yet. If you have just paid, wait one minute and press Launch again.' using errcode = 'P0001';
  end if;
  new.config := (new.config - array['razorpaySubscriptionId', 'billingNote', 'managedBy', 'autopayStopped', 'privateKnown'])
    || jsonb_build_object('plan', v_wait.plan,
         'planExpiresAt', to_char(v_wait.plan_expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    || (case when v_wait.subscription_id is null then '{}'::jsonb
             else jsonb_build_object('razorpaySubscriptionId', v_wait.subscription_id) end);
  new.admin_status := null;
  new.admin_status_at := null;
  delete from public.pending_signups w where w.phone = v_wait.phone;
  return new;
end;
$fn$;
drop trigger if exists stores_signup_plan on public.stores;
create trigger stores_signup_plan before insert on public.stores
  for each row execute function public.stores_signup_plan();

-- -----------------------------------------------------------------------------
-- 2. Changed by the server only
-- -----------------------------------------------------------------------------
revoke all on function public.upgrade_store_plan(text, text, text, text) from public, anon, authenticated;
grant execute on function public.upgrade_store_plan(text, text, text, text) to service_role;
alter function public.upgrade_store_plan(text, text, text, text) set search_path = public, pg_temp;

drop policy if exists "pending select" on public.pending_signups;
drop policy if exists "pending insert" on public.pending_signups;
drop policy if exists "pending update" on public.pending_signups;
drop policy if exists "pending delete" on public.pending_signups;
revoke all on public.pending_signups from public, anon, authenticated;

drop policy if exists "Public can update images" on storage.objects;

-- -----------------------------------------------------------------------------
-- 3. What everybody may read of a shop
-- -----------------------------------------------------------------------------
create or replace function public.shop_public_config(p_config jsonb)
returns jsonb
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $fn$
  select (p_config - array['ownerPhone', 'billingNote', 'managedBy'])
      || (case when jsonb_typeof(p_config -> 'products') = 'array' then jsonb_build_object('products', coalesce((
           select jsonb_agg(
                    case when jsonb_typeof(t.e) = 'object' then
                      (t.e - 'cost')
                      || (case when jsonb_typeof(t.e #> '{variants,options}') = 'array'
                               then jsonb_build_object('variants', (t.e -> 'variants') || jsonb_build_object('options', coalesce((
                                 select jsonb_agg(case when jsonb_typeof(u.o) = 'object' then u.o - 'cost' else u.o end order by u.n)
                                   from jsonb_array_elements(t.e #> '{variants,options}') with ordinality u(o, n)), '[]'::jsonb)))
                               else '{}'::jsonb end)
                    else t.e end order by t.i)
             from jsonb_array_elements(p_config -> 'products') with ordinality t(e, i)), '[]'::jsonb))
           else '{}'::jsonb end)
      || (case when jsonb_typeof(p_config -> 'cart') = 'object'
               then jsonb_build_object('cart', (p_config -> 'cart') - array['packagingCost', 'deliveryCost']) else '{}'::jsonb end)
      || (case when jsonb_typeof(p_config -> 'delivery') = 'object'
               then jsonb_build_object('delivery', (p_config -> 'delivery') - array['riders', 'riderPhone']) else '{}'::jsonb end);
$fn$;
-- Whoever writes a shop needs it: Postgres works public_config out as that role.
revoke all on function public.shop_public_config(jsonb) from public;
grant execute on function public.shop_public_config(jsonb) to anon, authenticated, service_role;

do $gen$
begin
  if (select pg_get_expr(d.adbin, d.adrelid) from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'public.stores'::regclass and a.attname = 'public_config') not like '%shop_public_config(config)%' then
    alter table public.stores alter column public_config set expression as (public.shop_public_config(config));
  end if;
end
$gen$;

-- -----------------------------------------------------------------------------
-- 4. Rights nobody uses
-- -----------------------------------------------------------------------------
revoke all on public.otp_codes, public.store_payment_accounts, public.store_shipping_accounts, public.store_whatsapp from public, anon, authenticated;
revoke insert, update, delete, truncate, references, trigger, maintain on public.mobile_products, public.crm_team from public, anon, authenticated;
revoke update, delete, truncate, references, trigger, maintain on public.orders, public.ai_searches, public.store_views, public.stores from public, anon, authenticated;
revoke all on public.crm_leads from public, anon;
revoke truncate, references, trigger, maintain on public.crm_leads from authenticated;

revoke all on function public.meta_capi_claim(uuid, text, text, text, text, integer, integer), public.meta_capi_mark(uuid, text, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.meta_capi_claim(uuid, text, text, text, text, integer, integer), public.meta_capi_mark(uuid, text, text, integer, text) to service_role;
revoke all on function public.meta_snapshot_tick(), public.meta_capi_notify(), public.decrement_stock_on_order(), public.orders_advance_guard(),
  public.orders_insert_guard(), public.sales_leads_guard(), public.shipment_attempt_is_final(), public.stores_signup_plan()
  from public, anon, authenticated;
alter function public.get_store_view_stats(text) set search_path = public, pg_temp;

commit;
notify pgrst, 'reload schema';
