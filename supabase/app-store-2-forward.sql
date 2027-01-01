-- ===========================================================================
--  App store, part 2: more themes, widgets and connectors  --  FORWARD
--  (founder, 2027-01-01: "now make more themes for shops, services, hotels,
--  resorts and widgets and connectors")   Run after app-store-forward.sql.
--
--   1. store_items gets the new things. kind: theme, widget or connector.
--      fits: which kinds of shop may buy it (app_store_sort below; the same
--      words as src/utils/shopSort.js). Everything is paid once.
--   2. Widgets and connectors keep their settings in config.apps, written by
--      app_store_app and by nothing else (the guard of part 1 now looks after
--      both the theme and the apps). Secret settings (the address orders are
--      sent to) are in store_item_private and never in the shop's settings.
--   3. Orders out: a shop that bought "Orders to Google Sheets" or "to Zapier,
--      Make or Pabbly" gets every new order sent there. The order goes into
--      store_order_out and the app-store-run function sends it; a slow or
--      broken address never touches the order itself.
--   4. Payments that came through while the browser was closed are settled by
--      the same function (app_store_due), so nobody has to come back for what
--      they paid. Its timer is app-store-2-schedule.sql.
--   5. Admin sees kinds, and payments that are still waiting.
--
--  Safe to run again. Check: app-store-2-verify.sql. Undo: app-store-2-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_missing text;
begin
  select string_agg(f, ', ') into v_missing
    from unnest(array['public.app_store(text,text)', 'public.app_store_look(text,text,jsonb)', 'public.app_store_start(text,text,text)',
                      'public.app_store_paid(text,text,integer)', 'public.admin_app_store()', 'public.stores_look_guard()']) f
   where to_regprocedure(f) is null;
  if v_missing is not null then
    raise exception 'preflight: run app-store-forward.sql first (missing %) - nothing changed', v_missing;
  end if;
  if to_regclass('public.automation_secrets') is null or to_regclass('public.orders') is null or to_regprocedure('public.stay_rules(jsonb)') is null then
    raise exception 'preflight: automation_secrets, orders or the hotel rooms are missing - nothing changed';
  end if;
end;
$pre$;

-- ---------------------------------------------------------------------------
-- 1. What is in the store
-- ---------------------------------------------------------------------------
alter table public.store_items add column if not exists fits text[] not null default '{product}';
alter table public.store_items drop constraint if exists store_items_kind_check;
alter table public.store_items add constraint store_items_kind_check check (kind in ('theme', 'widget', 'connector'));
alter table public.store_items drop constraint if exists store_items_fits_check;
alter table public.store_items add constraint store_items_fits_check
  check (cardinality(fits) > 0 and fits <@ array['product', 'restaurant', 'hotel', 'service', 'service-plain']);

-- Running this again never changes a price.
insert into public.store_items (id, kind, name, price_paise, sort, fits) values
  ('handloom',         'theme',     'Handloom',                         69900,  70, '{product}'),
  ('studio',           'theme',     'Studio',                           59900,  80, '{product}'),
  ('raat',             'theme',     'Raat',                             69900,  90, '{product}'),
  ('masala',           'theme',     'Masala',                           49900, 100, '{product}'),
  ('barfi',            'theme',     'Barfi',                            49900, 110, '{product}'),
  ('mela',             'theme',     'Mela',                             29900, 120, '{product}'),
  ('haazir',           'theme',     'Haazir',                           49900, 200, '{service}'),
  ('aaina',            'theme',     'Aaina',                            69900, 210, '{service}'),
  ('mandap',           'theme',     'Mandap',                           69900, 220, '{service}'),
  ('safar',            'theme',     'Safar',                            69900, 300, '{hotel}'),
  ('haveli',           'theme',     'Haveli',                           99900, 310, '{hotel}'),
  ('sahyadri',         'theme',     'Sahyadri',                        149900, 320, '{hotel}'),
  ('samudra',          'theme',     'Samudra',                         149900, 330, '{hotel}'),
  ('saved',            'widget',    'Save for later',                   14900, 400, '{product}'),
  ('offer-card',       'widget',    'Offer pop-up',                     19900, 410, '{product}'),
  ('scratch',          'widget',    'Scratch card',                     24900, 420, '{product}'),
  ('arrival',          'widget',    'Delivery date',                    14900, 430, '{product}'),
  ('sizes',            'widget',    'Size guide',                        9900, 440, '{product}'),
  ('festive',          'widget',    'Festival dress',                   29900, 450, '{product,restaurant,hotel,service,service-plain}'),
  ('videos',           'widget',    'Video corner',                     19900, 460, '{product,restaurant,hotel,service,service-plain}'),
  ('questions',        'widget',    'Questions and answers',             9900, 470, '{product,restaurant}'),
  ('before-after',     'widget',    'Before and after',                 19900, 480, '{service,service-plain}'),
  ('day-plan',         'widget',    'A day with us',                    19900, 490, '{hotel}'),
  ('story',            'widget',    'Our story',                         9900, 500, '{product,restaurant,hotel,service,service-plain}'),
  ('google-analytics', 'connector', 'Google Analytics',                 19900, 600, '{product,restaurant,hotel,service,service-plain}'),
  ('google-ads',       'connector', 'Google Ads',                       29900, 610, '{product,restaurant,hotel,service,service-plain}'),
  ('clarity',          'connector', 'Microsoft Clarity',                 9900, 620, '{product,restaurant,hotel,service,service-plain}'),
  ('google-search',    'connector', 'Google Search Console',             9900, 630, '{product,restaurant,hotel,service,service-plain}'),
  ('product-feed',     'connector', 'Google and Instagram shop list',   49900, 640, '{product}'),
  ('orders-sheet',     'connector', 'Orders to Google Sheets',          29900, 650, '{product,restaurant}'),
  ('orders-zapier',    'connector', 'Orders to Zapier, Make or Pabbly', 29900, 660, '{product,restaurant}')
on conflict (id) do nothing;

-- Which kind of page this shop has (src/utils/shopSort.js says the same). A hotel
-- is a shop whose rooms can be booked: stay_rules, the rule of the rooms page.
create or replace function public.app_store_sort(p_config jsonb)
returns text
language sql
stable
set search_path = public, pg_temp
as $fn$
  select case coalesce(nullif(p_config ->> 'businessType', ''), 'product')
    when 'service' then case when p_config #>> '{booking,mode}' in ('visit', 'shop', 'quote') then 'service' else 'service-plain' end
    when 'restaurant' then case when (public.stay_rules(p_config) ->> 'on')::boolean then 'hotel' else 'restaurant' end
    else 'product' end
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Widgets and connectors: settings, written only here
-- ---------------------------------------------------------------------------
create table if not exists public.store_item_private (
  store_slug text not null references public.stores (slug) on delete cascade,
  item_id    text not null references public.store_items (id),
  url        text not null check (length(url) <= 600 and url ~ '^https://[^[:space:]]+$'),
  on_now     boolean not null default true,
  since      timestamptz not null default now(),        -- orders from here on are sent
  updated_at timestamptz not null default now(),
  primary key (store_slug, item_id)
);
alter table public.store_item_private enable row level security;
revoke all on public.store_item_private from public, anon, authenticated;
grant select on public.store_item_private to service_role;

-- The theme and the apps of a shop are kept as they were, whatever a save brings,
-- unless one of the two functions below is the one writing.
create or replace function public.stores_look_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
declare
  v_was  jsonb;
  v_apps jsonb;
begin
  if jsonb_typeof(new.config) is distinct from 'object' or new.config ? 'purgedAt'
     or current_setting('pl.look_for', true) = new.slug then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_was := old.config #> '{theme,look}';
    v_apps := old.config -> 'apps';
  end if;
  if new.config -> 'apps' is distinct from v_apps then
    new.config := case when v_apps is null then new.config - 'apps' else new.config || jsonb_build_object('apps', v_apps) end;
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

-- Where an order may be sent: the tools we know, and nowhere else.
create or replace function public.app_store_url_ok(p_item text, p_url text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case p_item
    when 'orders-sheet' then coalesce(p_url, '') ~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,200}/exec$'
    when 'orders-zapier' then coalesce(p_url, '') ~ '^https://(hooks\.zapier\.com|hook\.([a-z0-9-]{1,20}\.)?(make|integromat)\.com|(connect|flows)\.pabbly\.com|[a-z0-9-]{1,60}\.app\.n8n\.cloud|webhooks\.integrately\.com)/[A-Za-z0-9_./?=&%-]+$' and length(p_url) between 30 and 560
    else false end
$fn$;

-- p_set: { ...settings } saves them and turns the thing on; null turns it off and
-- keeps the settings for the next time. `url` is the secret address, kept apart.
create or replace function public.app_store_app(p_slug text, p_hashed_pin text, p_item text, p_set jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_apps   jsonb;
  v_item   public.store_items;
  v_one    jsonb;
  v_url    text;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found or jsonb_typeof(v_config) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'why', 'shop');
  end if;
  select * into v_item from public.store_items where id = p_item and kind in ('widget', 'connector');
  if not found or not exists (select 1 from public.store_item_owned o where o.store_slug = p_slug and o.item_id = p_item) then
    return jsonb_build_object('ok', false, 'why', 'buy');
  end if;
  v_apps := case when jsonb_typeof(v_config -> 'apps') = 'object' then v_config -> 'apps' else '{}'::jsonb end;
  v_one := case when jsonb_typeof(v_apps -> p_item) = 'object' then v_apps -> p_item else '{}'::jsonb end;

  if p_set is null or jsonb_typeof(p_set) = 'null' then
    v_one := v_one || '{"on": false}'::jsonb;
    update public.store_item_private set on_now = false, updated_at = now() where store_slug = p_slug and item_id = p_item;
  else
    if jsonb_typeof(p_set) <> 'object' or length(p_set::text) > 16000 then
      return jsonb_build_object('ok', false, 'why', 'big');
    end if;
    if not public.app_store_sort(v_config) = any (v_item.fits) then
      return jsonb_build_object('ok', false, 'why', 'type');
    end if;
    -- A number that is put into somebody else's script is checked here as well.
    if (p_item = 'google-analytics' and coalesce(p_set ->> 'id', '') !~ '^G-[A-Z0-9]{6,14}$')
       or (p_item = 'google-ads' and (coalesce(p_set ->> 'id', '') !~ '^AW-[0-9]{8,13}$' or coalesce(p_set ->> 'label', '') !~ '^[A-Za-z0-9_-]{6,40}$'))
       or (p_item = 'clarity' and coalesce(p_set ->> 'id', '') !~ '^[a-z0-9]{8,14}$')
       or (p_item = 'google-search' and coalesce(p_set ->> 'token', '') !~ '^[A-Za-z0-9_-]{20,100}$') then
      return jsonb_build_object('ok', false, 'why', 'id');
    end if;
    if p_item in ('orders-sheet', 'orders-zapier') then
      v_url := coalesce(nullif(btrim(p_set ->> 'url'), ''), (select url from public.store_item_private where store_slug = p_slug and item_id = p_item));
      if not public.app_store_url_ok(p_item, v_url) then
        return jsonb_build_object('ok', false, 'why', 'url');
      end if;
      insert into public.store_item_private (store_slug, item_id, url) values (p_slug, p_item, v_url)
      on conflict (store_slug, item_id) do update
        set url = excluded.url, on_now = true, updated_at = now(),
            since = case when store_item_private.on_now then store_item_private.since else now() end;
    end if;
    v_one := (p_set - 'url' - 'on') || '{"on": true}'::jsonb;
  end if;

  v_apps := v_apps || jsonb_build_object(p_item, v_one);
  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('apps', v_apps), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  return jsonb_build_object('ok', true, 'apps', v_apps);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Orders out
-- ---------------------------------------------------------------------------
create table if not exists public.store_order_out (
  id          bigint generated always as identity primary key,
  store_slug  text not null,
  item_id     text not null references public.store_items (id),
  order_id    uuid,                                     -- null: the owner pressed "Send a test"
  tries       integer not null default 0,
  next_at     timestamptz not null default now(),
  state       text not null default 'waiting' check (state in ('waiting', 'sent', 'failed')),
  last_status integer,
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);
create unique index if not exists store_order_out_once on public.store_order_out (item_id, order_id) where order_id is not null;
create index if not exists store_order_out_due on public.store_order_out (next_at) where state = 'waiting';
create index if not exists store_order_out_shop on public.store_order_out (store_slug, id desc);
alter table public.store_order_out enable row level security;
revoke all on public.store_order_out from public, anon, authenticated;
grant select on public.store_order_out to service_role;

-- Wakes the sender at once. If that fails, the timer does it within five minutes.
create or replace function public.app_store_kick()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_secret text;
begin
  select secret into v_secret from public.automation_secrets where name = 'app-store-run';
  if v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/app-store-run',
    body := '{"only":"orders"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 20000);
exception when others then
  raise warning 'app_store_kick: %', sqlerrm;
end;
$fn$;

-- An order is sent once it is a sale: at once for cash on delivery, and when the
-- money is in for an online payment or an advance (the rule of the phone alerts).
create or replace function public.orders_app_store_out()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_new integer;
begin
  if not exists (select 1 from public.store_item_private p where p.store_slug = new.store_slug and p.on_now) then
    return null;
  end if;
  begin
    if (new.payment_method = 'online' and new.paid is not true)
       or (coalesce(new.advance_due, 0) > 0 and coalesce(new.advance_paid, 0) <= 0 and new.paid is not true)
       or new.status in ('cancelled', 'abandoned') or coalesce(new.total, 0) <= 0
       or new.created_at < now() - interval '3 days' then
      return null;
    end if;
    insert into public.store_order_out (store_slug, item_id, order_id)
    select new.store_slug, p.item_id, new.id from public.store_item_private p
     where p.store_slug = new.store_slug and p.on_now and p.since <= new.created_at
    on conflict (item_id, order_id) where order_id is not null do nothing;
    get diagnostics v_new = row_count;
    if v_new > 0 then
      perform public.app_store_kick();
    end if;
  exception when others then
    raise warning 'orders_app_store_out: % (order %)', sqlerrm, new.id;
  end;
  return null;
end;
$fn$;

drop trigger if exists trg_app_store_out on public.orders;
create trigger trg_app_store_out
  after insert or update of paid, advance_paid, advance_due on public.orders
  for each row execute function public.orders_app_store_out();

-- A shop deleted for good in Admin takes its addresses with it.
create or replace function public.stores_apps_purged()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  delete from public.store_item_private where store_slug = new.slug;
  delete from public.store_order_out where store_slug = new.slug;
  return null;
end;
$fn$;
drop trigger if exists stores_apps_purged on public.stores;
create trigger stores_apps_purged after update on public.stores
  for each row when (new.config ? 'purgedAt' and not (old.config ? 'purgedAt')) execute function public.stores_apps_purged();

-- What to send now, for the app-store-run function. Taken rows wait five minutes
-- before anybody else may take them, so a run that dies loses nothing.
create or replace function public.app_store_out_take(p_limit integer default 20)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_out jsonb;
begin
  delete from public.store_order_out where state <> 'waiting' and created_at < now() - interval '60 days';
  with due as (
    select o.id from public.store_order_out o
     where o.state = 'waiting' and o.next_at <= now()
     order by o.next_at limit least(greatest(coalesce(p_limit, 20), 1), 50)
     for update skip locked
  ), got as (
    update public.store_order_out o set next_at = now() + interval '5 minutes', tries = o.tries + 1
      from due where o.id = due.id returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'item', g.item_id, 'slug', g.store_slug, 'tries', g.tries, 'url', p.url,
           'shop', s.config ->> 'businessName',
           'order', case when d.id is null then null else jsonb_build_object(
             'id', d.id, 'at', d.created_at, 'name', d.customer_name, 'phone', d.customer_phone, 'address', d.destination, 'pincode', d.pincode,
             'items', d.items, 'count', d.item_count, 'total', d.total, 'method', d.payment_method, 'paid', d.paid is true,
             'advance', coalesce(d.advance_paid, 0), 'notes', d.notes) end,
           'test', g.order_id is null) order by g.id), '[]'::jsonb)
    into v_out
    from got g
    left join public.store_item_private p on p.store_slug = g.store_slug and p.item_id = g.item_id and p.on_now
    left join public.stores s on s.slug = g.store_slug
    left join public.orders d on d.id = g.order_id;
  return v_out;
end;
$fn$;

-- p_ok: it arrived. Else it is tried again after 2, 4, 8... minutes, eight times in all.
create or replace function public.app_store_out_done(p_id bigint, p_ok boolean, p_status integer)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $fn$
  update public.store_order_out
     set state = case when p_ok then 'sent' when tries >= 8 then 'failed' else 'waiting' end,
         last_status = p_status,
         done_at = case when p_ok or tries >= 8 then now() end,
         next_at = now() + make_interval(mins => least(2 ^ tries, 180)::integer)
   where id = p_id and state = 'waiting'
$fn$;

-- "Send a test": one made-up order to the shop's own address. Once in 20 seconds.
create or replace function public.app_store_out_test(p_slug text, p_hashed_pin text, p_item text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id bigint;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  if not exists (select 1 from public.store_item_private where store_slug = p_slug and item_id = p_item and on_now) then
    return jsonb_build_object('ok', false, 'why', 'url');
  end if;
  if exists (select 1 from public.store_order_out where store_slug = p_slug and order_id is null and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('ok', false, 'why', 'wait');
  end if;
  insert into public.store_order_out (store_slug, item_id) values (p_slug, p_item) returning id into v_id;
  perform public.app_store_kick();
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- The App store screen, buying and wearing: now for every kind of shop
-- ---------------------------------------------------------------------------
create or replace function public.app_store(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_sort   text;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug;
  v_sort := public.app_store_sort(v_config);
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'price', i.price_paise,
                                          'on_sale', i.on_sale and v_sort = any (i.fits), 'bought', o.got_at, 'paid', o.amount_paise)
                       order by i.sort, i.id)
        from public.store_items i
        left join public.store_item_owned o on o.item_id = i.id and o.store_slug = p_slug
       where (i.on_sale and v_sort = any (i.fits)) or o.item_id is not null), '[]'::jsonb),
    'waiting', (select count(*) from public.store_item_orders w
                 where w.store_slug = p_slug and w.status = 'created' and w.created_at > now() - interval '7 days'),
    'look', v_config #> '{theme,look}',
    'apps', coalesce(v_config -> 'apps', '{}'::jsonb),
    -- The owner's own secret addresses, and how the sending goes.
    'out', coalesce((
      select jsonb_object_agg(p.item_id, jsonb_build_object('url', p.url, 'on', p.on_now,
               'sent', (select count(*) from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id and x.state = 'sent' and x.order_id is not null),
               'failed', (select count(*) from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id and x.state = 'failed' and x.created_at > now() - interval '7 days'),
               'last', (select jsonb_build_object('at', coalesce(x.done_at, x.created_at), 'state', x.state, 'status', x.last_status, 'tries', x.tries, 'test', x.order_id is null)
                          from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id order by x.id desc limit 1)))
        from public.store_item_private p where p.store_slug = p_slug), '{}'::jsonb));
end;
$fn$;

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
  v_fits   text[];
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
    select i.fits into v_fits from public.store_item_owned o join public.store_items i on i.id = o.item_id and i.kind = 'theme'
     where o.store_slug = p_slug and o.item_id = p_look ->> 'id';
    if not found then
      return jsonb_build_object('ok', false, 'why', 'buy');
    end if;
    if not public.app_store_sort(v_config) = any (v_fits) then
      return jsonb_build_object('ok', false, 'why', 'type');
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
  select * into v_item from public.store_items where id = p_item;
  if not found then
    return jsonb_build_object('why', 'item');
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug;
  if not found or not public.app_store_sort(v_config) = any (v_item.fits) then
    return jsonb_build_object('why', 'type');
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
drop function if exists public.app_store_fits(jsonb);

-- ---------------------------------------------------------------------------
-- 4. Payments whose browser was closed
-- ---------------------------------------------------------------------------
alter table public.store_item_orders add column if not exists checked_at timestamptz;
create index if not exists store_item_orders_open on public.store_item_orders (created_at) where status = 'created';

-- The unpaid orders to ask Razorpay about now: every few minutes while they are
-- fresh, then less and less often, for seven days.
create or replace function public.app_store_due(p_limit integer default 20)
returns table (razorpay_order_id text, amount_paise integer, account text, item_id text)
language sql
volatile
security definer
set search_path = public, pg_temp
as $fn$
  with due as (
    select w.id from public.store_item_orders w
     where w.status = 'created' and w.created_at > now() - interval '7 days' and w.created_at < now() - interval '2 minutes'
       and (w.checked_at is null or now() - w.checked_at > greatest(interval '4 minutes', (now() - w.created_at) / 12))
     order by w.checked_at nulls first, w.created_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
     for update skip locked
  )
  update public.store_item_orders w set checked_at = now() from due where w.id = due.id
  returning w.razorpay_order_id, w.amount_paise, w.account, w.item_id
$fn$;

-- As in part 1; the invoice now says what was bought.
create or replace function public.app_store_paid(p_order_id text, p_payment_id text, p_amount_paise integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_o    public.store_item_orders;
  v_item public.store_items;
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
    select * into v_item from public.store_items i where i.id = v_o.item_id;
    perform public.pl_invoice_record(p_payment_id, v_o.account, v_o.store_slug, 'app', 'App store: ' || v_item.name || ' ' || v_item.kind,
                                     v_o.amount_paise, now(), null, p_order_id, null, null, null);
  exception when others then
    raise warning 'app_store_paid: invoice skipped for %: %', p_order_id, sqlerrm;
  end;
  return jsonb_build_object('ok', true, 'item', v_o.item_id, 'again', v_new = 0);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Admin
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
      ), mine as (
        -- Only shops that own something can use it: no need to open every shop.
        select s.config #>> '{theme,look,id}' as look, case when jsonb_typeof(s.config -> 'apps') = 'object' then s.config -> 'apps' else '{}'::jsonb end as apps
          from public.stores s
         where s.slug in (select w.store_slug from public.store_item_owned w) and s.admin_status is distinct from 'deleted'
      ), used as (
        select id, count(*) as n from (
          select look as id from mine where look is not null
          union all
          select e.key from mine, jsonb_each(mine.apps) e where e.value -> 'on' = 'true'::jsonb) u group by 1
      )
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind, 'fits', i.fits, 'name', i.name, 'price', i.price_paise, 'on_sale', i.on_sale,
               'sold', coalesce(sold.n, 0), 'money', coalesce(sold.paise, 0), 'worn', coalesce(used.n, 0))
             order by i.sort, i.id)
        from public.store_items i left join sold on sold.item_id = i.id left join used on used.id = i.id), '[]'::jsonb),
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

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
-- The secret the timer and the function share; made once, never shown.
insert into public.automation_secrets (name, secret)
values ('app-store-run', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

revoke all on function public.app_store_sort(jsonb), public.app_store_url_ok(text, text), public.app_store_app(text, text, text, jsonb),
  public.app_store_kick(), public.orders_app_store_out(), public.stores_apps_purged(), public.app_store_out_take(integer), public.app_store_out_done(bigint, boolean, integer),
  public.app_store_out_test(text, text, text), public.app_store_due(integer) from public, anon, authenticated;
grant execute on function public.app_store_app(text, text, text, jsonb), public.app_store_out_test(text, text, text) to anon, authenticated, service_role;
grant execute on function public.app_store_out_take(integer), public.app_store_out_done(bigint, boolean, integer), public.app_store_due(integer) to service_role;

commit;
