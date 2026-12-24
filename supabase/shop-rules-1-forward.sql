-- Shop rules, part 1 (24 December 2026). Only adds; run before the new site.
--
--   1. Free-plan codes live in the database: plan_codes (the codes) and
--      plan_code_claims (who used one). plan_code_check() says what a code
--      gives, plan_code_claim() gives it to the shop with that number, or keeps
--      it for the shop that number is about to build. A running plan is never
--      made shorter.
--   2. pending_signup_get(): does this number have a paid plan waiting for its
--      shop? Answers the plan and its end only.
--   3. What the dashboard calls private -- the buying cost of products, the
--      packing and delivery cost per order, the delivery boys -- is read with the
--      PIN (store_private) and kept when a page saves the shop without it
--      (update_store_config).
--   4. console_store_notes(): the two notes the Console shows per shop.
--   5. tidy_old_records(): old timer history and used-up login codes go after
--      two weeks (timer: once a day).
--   6. Photos: images only, up to 10 MB each.
--   7. store_remove(): the owner's "Delete this page" closes the shop the same
--      way PocketLink Admin does (kept 30 days, can be brought back).
--
-- The codes themselves are added by hand (never in this file).
-- Safe to run again. Undo: shop-rules-1-ROLLBACK.sql. Check: shop-rules-1-verify.sql.
begin;
set local lock_timeout = '3s';

do $pre$
declare v text;
begin
  if to_regclass('public.pending_signups') is null or to_regprocedure('public.dine_refused()') is null
     or to_regprocedure('public.is_crm_member()') is null then
    raise exception 'preflight: this database is not the one this file was made for - nothing changed';
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.update_store_config(text,text,jsonb)');
  if v is null or v not in ('544340fb0874676dd5483eaed6a6314a', '00b64cc2238899c4949d54b942d57a6e') then
    raise exception 'preflight: update_store_config is not the version this file was made for (%) - nothing changed', v;
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Free-plan codes
-- -----------------------------------------------------------------------------
create table if not exists public.plan_codes (
  code       text primary key check (code = upper(code) and code !~ '\s'),
  plan       text not null check (plan in ('premium', 'business')),
  days       integer not null check (days between 1 and 366),
  label      text not null,
  once       boolean not null default true,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.plan_code_claims (
  id         bigint generated always as identity primary key,
  code       text not null,
  phone      text not null,
  store_slug text,
  claimed_at timestamptz not null default now()
);
create index if not exists plan_code_claims_phone on public.plan_code_claims (phone, code);
alter table public.plan_codes enable row level security;
alter table public.plan_code_claims enable row level security;
revoke all on public.plan_codes, public.plan_code_claims from public, anon, authenticated;
grant select, insert, update, delete on public.plan_codes, public.plan_code_claims to service_role;

create or replace function public.plan_code_check(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('plan', c.plan, 'days', c.days, 'label', c.label)
    from public.plan_codes c
   where c.active and c.code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
$fn$;

-- { ok: true, shop, plan, until } or { ok: false, reason: 'unknown' | 'phone' | 'used' | 'running', until }
create or replace function public.plan_code_claim(p_code text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_code  public.plan_codes%rowtype;
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_until timestamptz;
  v_shop  record;
  v_wait  record;
  v_end   timestamptz;
begin
  select * into v_code from public.plan_codes c
   where c.active and c.code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then
    return jsonb_build_object('ok', false, 'reason', 'phone');
  end if;
  perform pg_advisory_xact_lock(hashtext('plan_code'), hashtext(v_phone));
  if v_code.once and exists (select 1 from public.plan_code_claims k where k.phone = v_phone and k.code = v_code.code) then
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;
  v_until := now() + make_interval(days => v_code.days);

  select s.slug, s.config into v_shop from public.stores s
   where right(regexp_replace(coalesce(s.config ->> 'whatsappNumber', ''), '[^0-9]', '', 'g'), 10) = v_phone
     and s.admin_status is distinct from 'deleted'
   order by s.created_at limit 1
   for update;
  if found then
    v_end := public.plan_end_of(v_shop.config);
    if coalesce(v_shop.config ->> 'plan', 'free') <> 'free' and (v_end is null or v_end > v_until) then
      return jsonb_build_object('ok', false, 'reason', 'running', 'until', v_end);
    end if;
    update public.stores s
       set config = s.config || jsonb_build_object('plan', v_code.plan,
             'planExpiresAt', to_char(v_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
           updated_at = now()
     where s.slug = v_shop.slug;
  else
    select * into v_wait from public.pending_signups w
     where right(regexp_replace(coalesce(w.phone, ''), '[^0-9]', '', 'g'), 10) = v_phone
     order by w.plan_expires_at desc nulls first limit 1;
    if found and (v_wait.plan_expires_at is null or v_wait.plan_expires_at > v_until) then
      return jsonb_build_object('ok', false, 'reason', 'running', 'until', v_wait.plan_expires_at);
    end if;
    insert into public.pending_signups (phone, plan, plan_expires_at, subscription_id)
    values (v_phone, v_code.plan, v_until, null)
    on conflict (phone) do update
       set plan = excluded.plan, plan_expires_at = excluded.plan_expires_at, subscription_id = null;
  end if;
  insert into public.plan_code_claims (code, phone, store_slug) values (v_code.code, v_phone, v_shop.slug);
  return jsonb_build_object('ok', true, 'shop', v_shop.slug, 'plan', v_code.plan, 'until', v_until);
end;
$fn$;

-- The end of a shop's plan, or null when it has none (or one that is not a date).
create or replace function public.plan_end_of(p_config jsonb)
returns timestamptz
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $fn$
begin
  return nullif(p_config ->> 'planExpiresAt', '')::timestamptz;
exception when others then
  return null;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 2. A paid plan waiting for its shop
-- -----------------------------------------------------------------------------
create or replace function public.pending_signup_get(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('plan', w.plan, 'planExpiresAt', w.plan_expires_at)
    from public.pending_signups w
   where w.phone = right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10)
     and (w.plan_expires_at is null or w.plan_expires_at > now());
$fn$;

-- -----------------------------------------------------------------------------
-- 3. The private part of a shop
-- -----------------------------------------------------------------------------
-- { "<product id>": { "cost": 230, "options": { "1 kg": 410 } } }; only products with one.
create or replace function public.shop_costs(p_config jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
  select coalesce(jsonb_object_agg(x.id, x.c), '{}'::jsonb)
    from (
      select e ->> 'id' as id,
             (case when e ? 'cost' then jsonb_build_object('cost', e -> 'cost') else '{}'::jsonb end)
             || coalesce((
               select jsonb_build_object('options', jsonb_object_agg(o ->> 'name', o -> 'cost'))
                 from jsonb_array_elements(case when jsonb_typeof(e #> '{variants,options}') = 'array' then e #> '{variants,options}' else '[]'::jsonb end) o
                where jsonb_typeof(o) = 'object' and o ? 'cost' and o ->> 'name' is not null
               having count(*) > 0), '{}'::jsonb) as c
        from jsonb_array_elements(case when jsonb_typeof(p_config -> 'products') = 'array' then p_config -> 'products' else '[]'::jsonb end) e
       where jsonb_typeof(e) = 'object' and e ->> 'id' is not null
    ) x
   where x.c <> '{}'::jsonb;
$fn$;

-- p_new with the costs of p_old put back wherever p_new does not name one.
create or replace function public.shop_keep_costs(p_new jsonb, p_old jsonb)
returns jsonb
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
declare
  v_costs jsonb := public.shop_costs(p_old);
begin
  if v_costs = '{}'::jsonb or jsonb_typeof(p_new -> 'products') is distinct from 'array' then
    return p_new;
  end if;
  return p_new || jsonb_build_object('products', coalesce((
    select jsonb_agg(
             case when jsonb_typeof(t.e) = 'object' and v_costs ? coalesce(t.e ->> 'id', '') then
               t.e
               || (case when not t.e ? 'cost' and v_costs -> (t.e ->> 'id') ? 'cost'
                        then jsonb_build_object('cost', v_costs #> array[t.e ->> 'id', 'cost']) else '{}'::jsonb end)
               || (case when jsonb_typeof(t.e #> '{variants,options}') = 'array' and v_costs -> (t.e ->> 'id') ? 'options'
                        then jsonb_build_object('variants', (t.e -> 'variants') || jsonb_build_object('options', coalesce((
                          select jsonb_agg(
                                   case when jsonb_typeof(u.o) = 'object' and not u.o ? 'cost'
                                         and (v_costs #> array[t.e ->> 'id', 'options']) ? coalesce(u.o ->> 'name', '')
                                        then u.o || jsonb_build_object('cost', v_costs #> array[t.e ->> 'id', 'options', u.o ->> 'name'])
                                        else u.o end order by u.n)
                            from jsonb_array_elements(t.e #> '{variants,options}') with ordinality u(o, n)), '[]'::jsonb)))
                        else '{}'::jsonb end)
             else t.e end order by t.i)
      from jsonb_array_elements(p_new -> 'products') with ordinality t(e, i)), '[]'::jsonb));
end;
$fn$;

-- { "products": <shop_costs>, "cart": { "packagingCost", "deliveryCost" }, "delivery": { "riders" } }; only what there is.
create or replace function public.shop_private(p_config jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
  select jsonb_build_object('products', public.shop_costs(p_config))
      || coalesce((select jsonb_build_object('cart', jsonb_object_agg(e.key, e.value))
                     from jsonb_each(case when jsonb_typeof(p_config -> 'cart') = 'object' then p_config -> 'cart' else '{}'::jsonb end) e
                    where e.key in ('packagingCost', 'deliveryCost') having count(*) > 0), '{}'::jsonb)
      || coalesce((select jsonb_build_object('delivery', jsonb_object_agg(e.key, e.value))
                     from jsonb_each(case when jsonb_typeof(p_config -> 'delivery') = 'object' then p_config -> 'delivery' else '{}'::jsonb end) e
                    where e.key in ('riders', 'riderPhone') having count(*) > 0), '{}'::jsonb);
$fn$;

-- p_new with the private part of p_old put back wherever p_new does not name it.
create or replace function public.shop_keep_private(p_new jsonb, p_old jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog, pg_temp
as $fn$
  select public.shop_keep_costs(p_new, p_old)
      || coalesce((select jsonb_object_agg(e.key, e.value || coalesce(p_new -> e.key, '{}'::jsonb))
                     from jsonb_each(public.shop_private(p_old) - 'products') e
                    where jsonb_typeof(coalesce(p_new -> e.key, '{}'::jsonb)) = 'object'), '{}'::jsonb);
$fn$;

create or replace function public.store_private(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  return coalesce((select public.shop_private(s.config) from public.stores s where s.slug = p_slug), '{"products": {}}'::jsonb);
end;
$fn$;

-- The save from the dashboard. A page that has read the private part says so
-- (privateKnown) and is taken as it is; any other keeps what was saved before.
create or replace function public.update_store_config(p_slug text, p_hashed_pin text, p_config jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  n     integer;
  v_old jsonb;
  v_new jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return false;
  end if;
  if jsonb_typeof(p_config) is distinct from 'object' then
    return false;
  end if;
  select s.config into v_old from public.stores s where s.slug = p_slug for update;
  if not found then
    return false;
  end if;

  v_new := p_config - array['privateKnown', 'billingNote', 'managedBy'];
  if (p_config ->> 'privateKnown') is distinct from 'true' then
    v_new := public.shop_keep_private(v_new, v_old);
  end if;

  update public.stores s
     set config = v_new || jsonb_build_object(
                    'plan',                   s.config->'plan',
                    'planExpiresAt',          s.config->'planExpiresAt',
                    'razorpaySubscriptionId', s.config->'razorpaySubscriptionId',
                    'ownerPhone',             s.config->'ownerPhone'
                  )
                  || (case when s.config ? 'billingNote' then jsonb_build_object('billingNote', s.config->'billingNote') else '{}'::jsonb end)
                  || (case when s.config ? 'managedBy'   then jsonb_build_object('managedBy',   s.config->'managedBy')   else '{}'::jsonb end),
         updated_at = now()
   where s.slug = p_slug;

  get diagnostics n = row_count;
  return n > 0;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 4. The Console's two notes
-- -----------------------------------------------------------------------------
create or replace function public.console_store_notes()
returns table (slug text, billing jsonb, mgr text)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select s.slug, s.config -> 'billingNote', s.config ->> 'managedBy'
    from public.stores s
   where public.is_crm_member() and (s.config ? 'billingNote' or s.config ? 'managedBy');
$fn$;

-- -----------------------------------------------------------------------------
-- 5. Old records
-- -----------------------------------------------------------------------------
create or replace function public.tidy_old_records()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_runs  integer := 0;
  v_codes integer := 0;
begin
  delete from cron.job_run_details d where d.end_time < now() - interval '14 days';
  get diagnostics v_runs = row_count;
  delete from public.otp_codes o where o.expires_at < now() - interval '1 day';
  get diagnostics v_codes = row_count;
  return jsonb_build_object('runs', v_runs, 'codes', v_codes);
end;
$fn$;

-- The "new orders" number on every phone alert counts these.
create index if not exists orders_new_by_shop on public.orders (store_slug, created_at) where status = 'new';

-- -----------------------------------------------------------------------------
-- 6. Photos
-- -----------------------------------------------------------------------------
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/x-ms-bmp', 'image/avif', 'image/heic', 'image/heif']
 where id = 'product-images';

-- -----------------------------------------------------------------------------
-- 7. The owner's own "Delete this page"
-- -----------------------------------------------------------------------------
-- 'removed', or 'autopay' (it still renews by itself: that is stopped first, the
-- same rule as admin_set_status).
create or replace function public.store_remove(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if coalesce(v_config ->> 'razorpaySubscriptionId', '') like 'sub\_%'
     and v_config #>> '{autopayStopped,sub}' is distinct from v_config ->> 'razorpaySubscriptionId'
     and public.plan_end_of(v_config) > now() then
    return jsonb_build_object('result', 'autopay');
  end if;
  update public.stores s set admin_status = 'deleted', admin_status_at = now()
   where s.slug = p_slug and s.admin_status is distinct from 'deleted';
  return jsonb_build_object('result', 'removed');
end;
$fn$;

-- -----------------------------------------------------------------------------
-- Who may call what
-- -----------------------------------------------------------------------------
revoke all on function public.plan_code_check(text), public.plan_code_claim(text, text), public.pending_signup_get(text),
  public.store_private(text, text), public.shop_costs(jsonb), public.shop_keep_costs(jsonb, jsonb), public.shop_private(jsonb),
  public.shop_keep_private(jsonb, jsonb), public.plan_end_of(jsonb),
  public.console_store_notes(), public.tidy_old_records(), public.store_remove(text, text) from public, anon, authenticated;
grant execute on function public.plan_code_check(text), public.plan_code_claim(text, text), public.pending_signup_get(text),
  public.store_private(text, text), public.store_remove(text, text) to anon, authenticated;
grant execute on function public.console_store_notes() to authenticated;
revoke all on function public.update_store_config(text, text, jsonb) from public;
grant execute on function public.update_store_config(text, text, jsonb) to anon, authenticated, service_role;

do $cron$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'pocketlink-tidy';
  perform cron.schedule('pocketlink-tidy', '40 21 * * *', 'select public.tidy_old_records()');
end
$cron$;

commit;
