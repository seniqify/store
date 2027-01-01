-- ===========================================================================
--  App store, part 1: themes a product shop can buy  --  FORWARD
--  (founder, 2027-01-01: "start yes payment also")
--
--   1. store_items        the price list. Nothing in it is free (a price of 0 is
--                         refused). Changed in Admin > App store; one place only.
--   2. store_item_orders  one row per Razorpay order for an item (app-store edge
--                         function). Prices are GST-inclusive, like the plans.
--   3. store_item_owned   what each shop owns. A theme is paid once and stays.
--   4. app_store(slug, pin)              the App store screen in Manage.
--      app_store_look(slug, pin, look)   wear a theme the shop owns, or none.
--      app_store_start / app_store_paid  for the edge function only.
--   5. A shop's theme (config.theme.look) is set by app_store_look and by
--      nothing else. Every other save keeps the one that was there, so an old
--      dashboard tab cannot take a theme away or bring one in.
--   6. Every payment gets a GST invoice, kind 'app' (supabase/invoices-forward.sql).
--      It carries no SAC code until the CA names one.
--   7. admin_app_store() / admin_app_store_set()   prices, on sale or not, sales.
--
--  Safe to run again. Check: app-store-verify.sql. Undo: app-store-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_missing text;
begin
  select string_agg(f, ', ') into v_missing
    from unnest(array[
      'public.verify_store_pin(text,text)', 'public.dine_refused()', 'public.admin_require(text)',
      'public.admin_log(text,text,text,jsonb,jsonb,text)', 'public.pl_invoice_issue(uuid)',
      'public.pl_invoice_record(text,text,text,text,text,integer,timestamptz,text,text,date,date,text)']) f
   where to_regprocedure(f) is null;
  if v_missing is not null then
    raise exception 'preflight: missing % - nothing changed', v_missing;
  end if;
end;
$pre$;

-- ---------------------------------------------------------------------------
-- 1-3. Price list, payments, what a shop owns
-- ---------------------------------------------------------------------------
create table if not exists public.store_items (
  id          text primary key check (id ~ '^[a-z][a-z0-9-]{1,39}$'),
  kind        text not null default 'theme' check (kind in ('theme')),
  name        text not null check (length(btrim(name)) between 1 and 60),
  price_paise integer not null check (price_paise between 100 and 10000000),
  on_sale     boolean not null default true,
  sort        integer not null default 0,
  updated_at  timestamptz not null default now()
);

create table if not exists public.store_item_orders (
  id                  uuid primary key default gen_random_uuid(),
  store_slug          text not null,
  item_id             text not null references public.store_items (id),
  amount_paise        integer not null check (amount_paise >= 100),
  razorpay_order_id   text not null unique,
  account             text not null default 'first',
  status              text not null default 'created' check (status in ('created', 'paid')),
  razorpay_payment_id text unique,
  created_at          timestamptz not null default now(),
  paid_at             timestamptz
);
create index if not exists store_item_orders_shop on public.store_item_orders (store_slug, created_at desc);

create table if not exists public.store_item_owned (
  store_slug   text not null,
  item_id      text not null references public.store_items (id),
  order_id     uuid not null references public.store_item_orders (id),
  amount_paise integer not null,
  got_at       timestamptz not null default now(),
  primary key (store_slug, item_id)
);

alter table public.store_items       enable row level security;
alter table public.store_item_orders enable row level security;
alter table public.store_item_owned  enable row level security;
revoke all on public.store_items, public.store_item_orders, public.store_item_owned from public, anon, authenticated;
grant select, insert, update on public.store_items, public.store_item_orders, public.store_item_owned to service_role;

-- The prices of the approved mockup. Running this again never changes a price.
insert into public.store_items (id, name, price_paise, sort) values
  ('paithani', 'Paithani', 69900, 10),
  ('vitrine',  'Vitrine',  99900, 20),
  ('mul',      'Mul',      49900, 30),
  ('sprint',   'Sprint',   69900, 40),
  ('circuit',  'Circuit',  69900, 50),
  ('bazaar',   'Bazaar',   39900, 60)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 5. Only app_store_look sets a shop's theme
-- ---------------------------------------------------------------------------
create or replace function public.stores_look_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_was jsonb;
begin
  if jsonb_typeof(new.config) is distinct from 'object' or new.config ? 'purgedAt'
     or current_setting('pl.look_for', true) = new.slug then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_was := old.config #> '{theme,look}';
  end if;
  if new.config #> '{theme,look}' is not distinct from v_was then
    return new;
  end if;
  if v_was is null then
    new.config := new.config #- '{theme,look}';
  else
    new.config := new.config || jsonb_build_object('theme',
      (case when jsonb_typeof(new.config -> 'theme') = 'object' then new.config -> 'theme' else '{}'::jsonb end)
      || jsonb_build_object('look', v_was));
  end if;
  return new;
end;
$fn$;

drop trigger if exists stores_look_guard on public.stores;
create trigger stores_look_guard
  before insert or update of config on public.stores
  for each row execute function public.stores_look_guard();

-- ---------------------------------------------------------------------------
-- 4. The shop (PIN)
-- ---------------------------------------------------------------------------
-- Themes are made for shops that sell products from a cart.
create or replace function public.app_store_fits(p_config jsonb)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select coalesce(nullif(p_config ->> 'businessType', ''), 'product') not in ('service', 'restaurant')
$fn$;

create or replace function public.app_store(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'price', i.price_paise,
                                          'on_sale', i.on_sale, 'bought', o.got_at, 'paid', o.amount_paise)
                       order by i.sort, i.id)
        from public.store_items i
        left join public.store_item_owned o on o.item_id = i.id and o.store_slug = p_slug
       where i.on_sale or o.item_id is not null), '[]'::jsonb),
    'waiting', (select count(*) from public.store_item_orders w
                 where w.store_slug = p_slug and w.status = 'created' and w.created_at > now() - interval '7 days'),
    'look', (select s.config #> '{theme,look}' from public.stores s where s.slug = p_slug));
end;
$fn$;

-- p_look: null takes the theme off; { id, title, photo, color } puts one on.
create or replace function public.app_store_look(p_slug text, p_hashed_pin text, p_look jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_theme  jsonb;
  v_look   jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found or jsonb_typeof(v_config) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'why', 'shop');
  end if;
  v_theme := case when jsonb_typeof(v_config -> 'theme') = 'object' then v_config -> 'theme' else '{}'::jsonb end;

  if p_look is null or jsonb_typeof(p_look) = 'null' then
    v_theme := v_theme - 'look';
  else
    if not public.app_store_fits(v_config) then
      return jsonb_build_object('ok', false, 'why', 'type');
    end if;
    if not exists (select 1 from public.store_item_owned o join public.store_items i on i.id = o.item_id and i.kind = 'theme'
                    where o.store_slug = p_slug and o.item_id = p_look ->> 'id') then
      return jsonb_build_object('ok', false, 'why', 'buy');
    end if;
    v_look := jsonb_strip_nulls(jsonb_build_object(
      'id',    p_look ->> 'id',
      'title', nullif(left(btrim(regexp_replace(coalesce(p_look ->> 'title', ''), '\s+', ' ', 'g')), 80), ''),
      'photo', nullif(left(btrim(coalesce(p_look ->> 'photo', '')), 80), ''),
      'color', case when p_look ->> 'color' = 'shop' then 'shop' end));
    v_theme := v_theme || jsonb_build_object('look', v_look);
  end if;

  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('theme', v_theme), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  return jsonb_build_object('ok', true, 'look', v_look);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- For the app-store edge function (after its own PIN check)
-- ---------------------------------------------------------------------------
-- What this shop would pay for this item, and the unpaid order of the last day to
-- use again: one Razorpay order can be paid only once, so nobody pays twice.
create or replace function public.app_store_start(p_slug text, p_item text, p_account text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_item   public.store_items;
begin
  select s.config into v_config from public.stores s where s.slug = p_slug;
  if not found or not public.app_store_fits(v_config) then
    return jsonb_build_object('why', 'type');
  end if;
  select * into v_item from public.store_items where id = p_item;
  if not found then
    return jsonb_build_object('why', 'item');
  end if;
  if exists (select 1 from public.store_item_owned where store_slug = p_slug and item_id = p_item) then
    return jsonb_build_object('why', 'owned');
  end if;
  if not v_item.on_sale then
    return jsonb_build_object('why', 'item');
  end if;
  return jsonb_build_object('amount', v_item.price_paise, 'name', v_item.name, 'order_id', (
    select w.razorpay_order_id from public.store_item_orders w
     where w.store_slug = p_slug and w.item_id = p_item and w.status = 'created' and w.account = p_account
       and w.amount_paise = v_item.price_paise and w.created_at > now() - interval '1 day'
     order by w.created_at desc limit 1));
end;
$fn$;

-- Razorpay says this order is paid: the item is the shop's, once, with an invoice.
create or replace function public.app_store_paid(p_order_id text, p_payment_id text, p_amount_paise integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_o    public.store_item_orders;
  v_name text;
  v_new  integer;
begin
  if coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]+$' then
    raise exception 'app_store_paid: a Razorpay payment id is required' using errcode = '22023';
  end if;
  select * into v_o from public.store_item_orders where razorpay_order_id = p_order_id for update;
  if not found then
    raise exception 'app_store_paid: unknown order' using errcode = 'P0002';
  end if;
  if v_o.status = 'paid' then
    return jsonb_build_object('ok', true, 'item', v_o.item_id, 'again', true);
  end if;
  if v_o.amount_paise is distinct from p_amount_paise then
    raise exception 'app_store_paid: the amount does not match' using errcode = '22023';
  end if;

  update public.store_item_orders
     set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now()
   where id = v_o.id;
  insert into public.store_item_owned (store_slug, item_id, order_id, amount_paise)
  values (v_o.store_slug, v_o.item_id, v_o.id, v_o.amount_paise)
  on conflict (store_slug, item_id) do nothing;
  get diagnostics v_new = row_count;

  -- The invoice never stands in the way of what was paid for.
  begin
    select i.name into v_name from public.store_items i where i.id = v_o.item_id;
    perform public.pl_invoice_record(p_payment_id, v_o.account, v_o.store_slug, 'app', 'App store: ' || v_name || ' theme',
                                     v_o.amount_paise, now(), null, p_order_id, null, null, null);
  exception when others then
    raise warning 'app_store_paid: invoice skipped for %: %', p_order_id, sqlerrm;
  end;
  return jsonb_build_object('ok', true, 'item', v_o.item_id, 'again', v_new = 0);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Invoices of kind 'app'
-- ---------------------------------------------------------------------------
do $inv$
declare
  v_def  text;
  v_new  text;
  r      record;
begin
  alter table public.pl_invoices drop constraint if exists pl_invoices_kind_check;
  alter table public.pl_invoices add constraint pl_invoices_kind_check check (kind in ('plan', 'coins', 'app'));
  for r in
    select * from (values
      ('public.pl_invoice_record(text,text,text,text,text,integer,timestamptz,text,text,date,date,text)',
       'p_kind not in (''plan'', ''coins'')',
       'p_kind not in (''plan'', ''coins'', ''app'')'),
      ('public.pl_invoice_issue(uuid)',
       'case when v_inv.kind = ''plan'' then v_sel.sac_plan else v_sel.sac_coins end',
       'case v_inv.kind when ''plan'' then v_sel.sac_plan when ''coins'' then v_sel.sac_coins end')) t(fn, was, now)
  loop
    v_def := pg_get_functiondef(to_regprocedure(r.fn));
    if position(r.now in v_def) > 0 then
      continue;   -- done before
    end if;
    v_new := replace(v_def, r.was, r.now);
    if v_new = v_def then
      raise exception '% is not the version this file was made for - nothing changed', r.fn;
    end if;
    execute v_new;
  end loop;
end;
$inv$;

-- ---------------------------------------------------------------------------
-- 7. Admin
-- ---------------------------------------------------------------------------
create or replace function public.admin_app_store()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('money');
  return jsonb_build_object(
    'items', coalesce((
      with sold as (
        select o.item_id, count(*) as n, sum(o.amount_paise) as paise
          from public.store_item_orders o where o.status = 'paid' group by 1
      ), worn as (
        -- Only shops that own something can wear it: no need to open every shop.
        select s.config #>> '{theme,look,id}' as id, count(*) as n from public.stores s
         where s.slug in (select w.store_slug from public.store_item_owned w) and s.admin_status is distinct from 'deleted' group by 1
      )
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'name', i.name, 'price', i.price_paise, 'on_sale', i.on_sale,
               'sold', coalesce(sold.n, 0), 'money', coalesce(sold.paise, 0), 'worn', coalesce(worn.n, 0))
             order by i.sort, i.id)
        from public.store_items i left join sold on sold.item_id = i.id left join worn on worn.id = i.id), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(x.j order by x.paid_at desc) from (
        select o.paid_at, jsonb_build_object(
                 'slug', o.store_slug, 'shop', s.config ->> 'businessName', 'item', i.name, 'amount', o.amount_paise,
                 'paid_at', o.paid_at, 'payment_id', o.razorpay_payment_id,
                 -- Paid for something the shop already had: give this money back.
                 'twice', not exists (select 1 from public.store_item_owned w where w.order_id = o.id)) as j
          from public.store_item_orders o
          join public.store_items i on i.id = o.item_id
          left join public.stores s on s.slug = o.store_slug
         where o.status = 'paid'
         order by o.paid_at desc limit 200) x), '[]'::jsonb));
end;
$fn$;

create or replace function public.admin_app_store_set(p_item text, p_price_paise integer, p_on_sale boolean, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_was public.store_items;
begin
  perform public.admin_require('plan');
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a reason' using errcode = '22023';
  end if;
  if p_price_paise is null or p_price_paise < 100 or p_price_paise > 10000000 or p_price_paise % 100 <> 0 then
    raise exception 'write a price of Rs 1 or more, in whole rupees: nothing in the App store is free' using errcode = '22023';
  end if;
  select * into v_was from public.store_items where id = p_item for update;
  if not found then
    raise exception 'item not found' using errcode = 'P0002';
  end if;
  update public.store_items set price_paise = p_price_paise, on_sale = coalesce(p_on_sale, on_sale), updated_at = now() where id = p_item;
  perform public.admin_log('app_store_item', 'setting', p_item,
    jsonb_build_object('price', v_was.price_paise / 100, 'on_sale', v_was.on_sale),
    jsonb_build_object('price', p_price_paise / 100, 'on_sale', coalesce(p_on_sale, v_was.on_sale)), p_reason);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.stores_look_guard(), public.app_store_fits(jsonb), public.app_store(text, text),
  public.app_store_look(text, text, jsonb), public.app_store_start(text, text, text), public.app_store_paid(text, text, integer),
  public.admin_app_store(), public.admin_app_store_set(text, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.app_store(text, text), public.app_store_look(text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.app_store_start(text, text, text), public.app_store_paid(text, text, integer) to service_role;
grant execute on function public.admin_app_store(), public.admin_app_store_set(text, integer, boolean, text) to authenticated;

commit;
