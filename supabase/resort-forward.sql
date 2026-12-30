-- =============================================================================
--  Restaurant, lodge and resort  --  FORWARD
--  2026-12-30. Run ONCE in the Supabase SQL editor, then resort-verify.sql.
--  Needs hotel-rooms-forward.sql and waiter-check-forward.sql. Safe to run
--  again. Undo: resort-ROLLBACK.sql.
--
--  A shop that uses none of this works exactly as before.
--
--   1. Bills at check-out. The desk ticks what goes on a bill (room, restaurant,
--      services, bar), and can make another bill for the rest. Every line a
--      guest took has a key; what is on a bill is taken away from what is left,
--      so nothing is billed twice and nothing is forgotten.
--   2. The bar. A dish marked "bar" goes on the bar bill and gets no GST.
--   3. A table's bill can be put on the room of a guest who stays here.
--   4. Housekeeping: guests ask (some things cost money), rooms to clean, who
--      does it, what is done today.
--   5. Spa and activities: a treatment never takes one person twice, a boat
--      never gets more guests than seats. The money goes on the guest's bill.
--   6. Staff of the hotel sign in with their own PIN and see only their part.
--   7. config.stay.kind: 'lodge' (rooms only) or 'resort' (everything).
--
--  No browser gets a table right: RLS is on, everything goes through functions.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
begin
  if to_regprocedure('public.stay_do(uuid,text,jsonb)') is null
     or to_regprocedure('public.stay_food_paid(uuid,text)') is null
     or to_regprocedure('public.dine_who(text,text,boolean)') is null
     or to_regprocedure('public.dine_view(text,jsonb)') is null
     or to_regprocedure('public.dine_on_duty(text)') is null
     or to_regprocedure('public.dine_staff_save(text,text,text,uuid,text,text,boolean)') is null
     or to_regprocedure('public.dine_off_today(text)') is null then
    raise exception 'preflight: hotel-rooms-forward.sql and waiter-check-forward.sql come first -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
alter table public.stay_bookings add column if not exists bills     jsonb   not null default '[]'::jsonb;   -- [{no, parts, name, gst, at, by, lines, total, tax, order}]
alter table public.stay_bookings add column if not exists bill_n    integer not null default 0;             -- the last bill number given; never used twice
alter table public.stay_bookings add column if not exists said_bill integer;                                -- the UPI payment the guest told us about is for this bill

-- Who cleans the room, and since when.
alter table public.stay_rooms add column if not exists who   text not null default '';
alter table public.stay_rooms add column if not exists go_at timestamptz;

-- A table whose bill goes on the room of this stay.
alter table public.dine_sessions add column if not exists stay_id uuid references public.stay_bookings(id) on delete set null;
create index if not exists dine_sessions_stay_idx on public.dine_sessions (stay_id) where stay_id is not null;

-- The hotel's people next to the waiters. Somebody without a phone has no PIN.
alter table public.dine_staff add column if not exists role text not null default 'waiter';
alter table public.dine_staff add column if not exists sex  text;
alter table public.dine_staff alter column pin_hash drop not null;
alter table public.dine_staff drop constraint if exists dine_staff_role;
alter table public.dine_staff add constraint dine_staff_role check (role in ('waiter', 'desk', 'house', 'spa', 'act') and (role <> 'waiter' or pin_hash is not null));
alter table public.dine_staff drop constraint if exists dine_staff_sex;
alter table public.dine_staff add constraint dine_staff_sex check (sex in ('f', 'm'));

-- Spa treatments and activities, one row for each.
create table if not exists public.stay_services (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null references public.stores(slug) on delete cascade,
  booking_id uuid        references public.stay_bookings(id) on delete cascade,     -- null: somebody who does not stay here
  kind       text        not null,
  item       text        not null,
  t          text        not null,                      -- as it was called when it was booked
  name       text        not null,
  phone      text        not null default '',
  room       text        not null default '',
  n          integer     not null default 1,            -- people
  price      numeric     not null default 0,            -- one person
  gst_rate   numeric     not null default 0,            -- already inside the price
  day        date        not null,
  start      integer     not null,                      -- minutes after midnight
  mins       integer     not null default 0,
  who        text        not null default '',           -- spa: who gives it
  st         text        not null default 'ok',
  why        text,
  by         text        not null default 'Guest',
  how        text,                                      -- not staying here: how they paid
  order_id   uuid,
  created_at timestamptz not null default now(),
  done_at    timestamptz,
  constraint stay_services_kind  check (kind in ('spa', 'act')),
  constraint stay_services_st    check (st in ('ok', 'done', 'no')),
  constraint stay_services_n     check (n between 1 and 60),
  constraint stay_services_start check (start between 0 and 1439 and mins between 0 and 600)
);
create index if not exists stay_services_day_idx     on public.stay_services (store_slug, day);
create index if not exists stay_services_booking_idx on public.stay_services (booking_id);

-- An activity that does not take place on a day (rain, repair).
create table if not exists public.stay_stops (
  store_slug text        not null references public.stores(slug) on delete cascade,
  item       text        not null,
  day        date        not null,
  why        text        not null default '',
  at         timestamptz not null default now(),
  primary key (store_slug, item, day)
);

-- Work in a room that no guest asked for, and every room that was cleaned.
create table if not exists public.stay_jobs (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null references public.stores(slug) on delete cascade,
  room       text        not null default '',
  t          text        not null,
  who        text        not null default '',
  at         timestamptz not null default now(),
  go_at      timestamptz,
  done_at    timestamptz
);
create index if not exists stay_jobs_slug_idx on public.stay_jobs (store_slug, at desc);

alter table public.stay_services enable row level security;
alter table public.stay_stops    enable row level security;
alter table public.stay_jobs     enable row level security;
revoke all on public.stay_services, public.stay_stops, public.stay_jobs from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The bar, in the restaurant part
-- -----------------------------------------------------------------------------
create or replace function public.dine_price_items(p_slug text, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_products jsonb;
  it         jsonb;
  p          jsonb;
  g          jsonb;
  v_opt      jsonb;
  v_qty      integer;
  v_price    numeric;
  v_want     text;
  v_picks    text[];
  v_asks     jsonb;
  gi         integer;
  v_lines    jsonb := '[]'::jsonb;
  v_sub      numeric := 0;
  v_off      jsonb := public.dine_off_today(p_slug);
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one dish.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 40 then
    raise exception 'Too many dishes in one order. Send it in two parts.' using errcode = '22023';
  end if;
  select s.config -> 'products' into v_products from public.stores s where s.slug = p_slug;
  if v_products is null or jsonb_typeof(v_products) <> 'array' then
    raise exception 'The menu could not be found.' using errcode = 'P0002';
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    p := null;
    select x.value into p from jsonb_array_elements(v_products) x where x.value ->> 'id' = it ->> 'id' limit 1;
    if p is null then
      raise exception 'A dish is no longer on the menu. Refresh the menu and try again.' using errcode = 'P0001';
    end if;
    v_qty := case when (it ->> 'qty') ~ '^[0-9]{1,3}$' then (it ->> 'qty')::integer else 0 end;
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Quantity of % must be 1 to 50.', p ->> 'name' using errcode = '22023';
    end if;
    if lower(coalesce(p ->> 'inStock', '')) = 'false' or v_off ? (p ->> 'id') then
      raise exception '% is not available right now.', p ->> 'name' using errcode = 'P0001';
    end if;
    if (p ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$' and (p ->> 'stock')::numeric <= 0 then
      raise exception '% is sold out.', p ->> 'name' using errcode = 'P0001';
    end if;

    v_price := case when (p ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then (p ->> 'price')::numeric end;
    v_picks := array[]::text[];
    v_want  := nullif(it ->> 'variant', '');

    if jsonb_typeof(p -> 'variants' -> 'options') = 'array' and jsonb_array_length(p -> 'variants' -> 'options') > 0 then
      v_opt := null;
      if v_want is null then
        v_opt := p -> 'variants' -> 'options' -> 0;
      else
        select o.value into v_opt from jsonb_array_elements(p -> 'variants' -> 'options') o
         where o.value ->> 'name' = v_want limit 1;
      end if;
      if v_opt is null then
        raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
      end if;
      if (v_opt ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then
        v_price := (v_opt ->> 'price')::numeric;
      end if;
      if coalesce(v_opt ->> 'name', '') <> '' then
        v_picks := v_picks || (v_opt ->> 'name');
      end if;
    elsif v_want is not null then
      raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
    end if;

    gi := 0;
    if jsonb_typeof(p -> 'variantExtras') = 'array' then
      for g in
        select x.value from jsonb_array_elements(p -> 'variantExtras') with ordinality x(value, n)
         where coalesce(x.value ->> 'label', '') <> ''
           and jsonb_typeof(x.value -> 'options') = 'array'
           and exists (select 1 from jsonb_array_elements(x.value -> 'options') o where coalesce(o.value ->> 'name', '') <> '')
         order by x.n
      loop
        v_want := case when jsonb_typeof(it -> 'extras') = 'array' then nullif(it -> 'extras' ->> gi, '') end;
        v_opt := null;
        if v_want is null then
          select o.value into v_opt from jsonb_array_elements(g -> 'options') with ordinality o(value, n)
           where coalesce(o.value ->> 'name', '') <> '' order by o.n limit 1;
        else
          select o.value into v_opt from jsonb_array_elements(g -> 'options') o
           where o.value ->> 'name' = v_want limit 1;
        end if;
        if v_opt is null then
          raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
        end if;
        v_picks := v_picks || (v_opt ->> 'name');
        if (v_opt ->> 'addPrice') ~ '^-?[0-9]+(\.[0-9]+)?$' then
          v_price := coalesce(v_price, 0) + (v_opt ->> 'addPrice')::numeric;
        end if;
        gi := gi + 1;
      end loop;
    end if;

    if v_price is null or v_price < 0 or v_price > 1000000 then
      raise exception '% has no price on the menu.', p ->> 'name' using errcode = 'P0001';
    end if;

    -- What the guest tapped for this dish (never free text): only the known
    -- words, in the order tapped, once each. The kitchen reads them in its own
    -- language (src/utils/menuText.js, ASKS).
    v_asks := (
      select jsonb_agg(z.ask order by z.n)
        from (select a.ask, min(a.n) as n
                from jsonb_array_elements_text(case when jsonb_typeof(it -> 'asks') = 'array' then it -> 'asks' else '[]'::jsonb end)
                     with ordinality a(ask, n)
               where a.ask in ('less_spicy', 'extra_spicy', 'no_onion', 'no_garlic', 'jain')
               group by a.ask) z);

    v_lines := v_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'productId', p ->> 'id',
      'name',      left(coalesce(p ->> 'name', ''), 120),
      'price',     v_price,
      'qty',       v_qty,
      'variant',   case when cardinality(v_picks) > 0 then array_to_string(v_picks, ', ') end,
      'foodType',  nullif(p ->> 'foodType', ''),
      'asks',      v_asks,
      'bar',       case when p -> 'bar' = 'true'::jsonb then true end      -- on the bar bill, no GST
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
$fn$;

-- Bill maths for one table: food (orders the kitchen accepted), GST when the
-- shop charges it (never on what comes from the bar), the tip, rounded to the
-- rupee. With drinks on it, food and bar are rounded each for itself, so that
-- they can stand on two bills.
create or replace function public.dine_totals(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_slug text;
  v_tip  numeric;
  v_on   boolean;
  v_rate numeric;
  v_sub  numeric;
  v_bar  numeric;
  v_gst  numeric := 0;
  v_raw  numeric;
  v_tot  numeric;
begin
  select s.store_slug, s.tip into v_slug, v_tip from public.dine_sessions s where s.id = p_session_id;
  select d.gst_on, d.gst_rate into v_on, v_rate from public.dine_settings d where d.store_slug = v_slug;
  v_on := coalesce(v_on, false);
  v_rate := coalesce(v_rate, 5);
  select coalesce(sum(r.subtotal), 0),
         coalesce(sum((select sum((i.value ->> 'price')::numeric * (i.value ->> 'qty')::integer) from jsonb_array_elements(r.items) i where i.value -> 'bar' = 'true'::jsonb)), 0)
    into v_sub, v_bar
    from public.dine_rounds r
   where r.session_id = p_session_id and r.status in ('new', 'cooking', 'ready', 'served');
  if v_on then
    v_gst := round((v_sub - v_bar) * v_rate / 100, 2);
  end if;
  v_raw := v_sub + v_gst + coalesce(v_tip, 0);
  v_tot := case when v_bar = 0 then round(v_raw)
                when v_sub = v_bar then round(v_bar + coalesce(v_tip, 0))
                else round(v_raw - v_bar) + round(v_bar) end;
  return jsonb_build_object(
    'subtotal', v_sub, 'gstOn', v_on, 'gstRate', v_rate, 'gst', v_gst,
    'tip', coalesce(v_tip, 0), 'roundOff', v_tot - v_raw, 'total', v_tot)
    || case when v_bar > 0 then jsonb_build_object('bar', v_bar) else '{}'::jsonb end;
end;
$fn$;

-- The bill's lines: every accepted order of the table, same dish merged.
create or replace function public.dine_bill_lines(p_session_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'productId', z.pid, 'name', z.name, 'variant', z.variant, 'price', z.price, 'qty', z.qty, 'bar', case when z.bar then true end))
           order by z.first_at, z.name), '[]'::jsonb)
    from (
      select i.value ->> 'productId' as pid,
             i.value ->> 'name'      as name,
             i.value ->> 'variant'   as variant,
             (i.value ->> 'price')::numeric as price,
             i.value -> 'bar' is not distinct from 'true'::jsonb as bar,
             sum((i.value ->> 'qty')::integer) as qty,
             min(r.created_at) as first_at
        from public.dine_rounds r, jsonb_array_elements(r.items) i
       where r.session_id = p_session_id and r.status in ('new', 'cooking', 'ready', 'served')
       group by 1, 2, 3, 4, 5
    ) z;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Who may do what. Everybody has their own PIN; a wrong one counts as before.
-- -----------------------------------------------------------------------------
create or replace function public.stay_who(p_slug text, p_hashed_pin text, p_kitchen boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_ip         text;
  v_fails_ip   integer := 0;
  v_fails_slug integer := 0;
  w            record;
begin
  if p_slug is null or coalesce(p_hashed_pin, '') = '' then
    return null;
  end if;
  begin
    v_ip := nullif(btrim(split_part(
      coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then
    v_ip := null;
  end;
  select count(*) filter (where v_ip is not null and a.ip = v_ip), count(*)
    into v_fails_ip, v_fails_slug
    from public.pin_attempts a
   where a.slug = p_slug and a.kind = 'pin' and not a.success
     and a.attempted_at > now() - interval '15 minutes';
  if (v_ip is not null and v_fails_ip >= 10) or v_fails_slug >= 50 then
    raise exception 'Too many wrong PINs. Please wait 15 minutes.' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.stores s where s.slug = p_slug and s.pin = p_hashed_pin) then
    select x.id, x.name, x.seen_at, x.role into w
      from public.dine_staff x
     where x.store_slug = p_slug and x.pin_hash = p_hashed_pin and x.active;
    if found then
      if w.seen_at is null or w.seen_at < now() - interval '1 minute' then
        update public.dine_staff set seen_at = now() where id = w.id;
      end if;
      return jsonb_build_object('role', w.role, 'id', w.id, 'name', w.name);
    end if;
    if p_kitchen and exists (select 1 from public.dine_settings d
                              where d.store_slug = p_slug and d.kitchen_pin_hash = p_hashed_pin) then
      return jsonb_build_object('role', 'kitchen', 'name', 'Kitchen');
    end if;
  end if;
  if coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return jsonb_build_object('role', 'owner', 'name', 'Owner');
  end if;
  return null;
end;
$fn$;

-- The restaurant part knows the owner, waiters and the kitchen, as before.
create or replace function public.dine_who(p_slug text, p_hashed_pin text, p_kitchen boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v jsonb := public.stay_who(p_slug, p_hashed_pin, p_kitchen);
begin
  return case when v ->> 'role' in ('owner', 'waiter', 'kitchen') then v end;
end;
$fn$;

-- The person behind this PIN when they may work in this part, else null.
create or replace function public.stay_can(p_slug text, p_hashed_pin text, p_part text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v jsonb := public.stay_who(p_slug, p_hashed_pin, false);
  r text  := v ->> 'role';
begin
  return case when r = 'owner' or r = p_part or (r = 'desk' and p_part in ('house', 'spa', 'act')) or (p_part = 'team' and r in ('desk', 'house', 'spa', 'act')) then v end;
end;
$fn$;

create or replace function public.dine_on_duty(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.dine_staff w
     where w.store_slug = p_slug and w.active and w.role = 'waiter'
       and (w.seen_at > now() - interval '5 minutes'
            or (w.seen_at > now() - interval '12 hours'
                and exists (select 1 from public.push_subscriptions p where p.staff_id = w.id))));
$fn$;

create or replace function public.dine_settings_json(p_slug text, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'firstOrder',      coalesce(d.first_order, 'every'),
           'gstOn',           coalesce(d.gst_on, false),
           'gstRate',         coalesce(d.gst_rate, 5),
           'tipOn',           coalesce(d.tip_on, true),
           'googleReviewUrl', d.google_review_url,
           'instagram',       d.instagram,
           'wifiName',        d.wifi_name,
           'wifiPass',        d.wifi_pass,
           'gstin',           d.gstin,
           'fssai',           d.fssai,
           'undoSec',         coalesce(d.undo_sec, 60),
           'callMin',         coalesce(d.call_min, 3),
           'off',             public.dine_off_today(p_slug))
         || case when p_full then jsonb_build_object(
             'kitchenPinSet', d.kitchen_pin_hash is not null,
             'parts',         coalesce(d.parts, '[]'::jsonb),
             'waiters',       (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'active', w.active, 'seenAt', w.seen_at,
                                        'rings', exists (select 1 from public.push_subscriptions x where x.staff_id = w.id)) order by w.created_at), '[]'::jsonb)
                                 from public.dine_staff w where w.store_slug = p_slug and w.role = 'waiter')) else '{}'::jsonb end
    from (select 1) one
    left join public.dine_settings d on d.store_slug = p_slug;
$fn$;

create or replace function public.dine_staff_save(p_slug text, p_hashed_pin text, p_action text, p_id uuid, p_name text, p_pin_hash text, p_active boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 20), '');
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if coalesce(p_action, '') not in ('add', 'set', 'remove') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  perform 1 from public.dine_settings where store_slug = p_slug for update;
  if p_action = 'remove' then
    delete from public.dine_staff where id = p_id and store_slug = p_slug and role = 'waiter';
    return public.dine_settings_json(p_slug, true);
  end if;
  if p_action = 'add' and (v_name is null or p_pin_hash is null) then
    raise exception 'Type the waiter''s name and a 4-digit PIN.' using errcode = '22023';
  end if;
  if p_pin_hash is not null then
    if p_pin_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'Type a 4-digit PIN.' using errcode = '22023';
    end if;
    if exists (select 1 from public.stores s where s.slug = p_slug and s.pin = p_pin_hash)
       or exists (select 1 from public.dine_settings d where d.store_slug = p_slug and d.kitchen_pin_hash = p_pin_hash)
       or exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.pin_hash = p_pin_hash and w.id is distinct from p_id) then
      raise exception 'Somebody already uses that PIN. Choose another one.' using errcode = '22023';
    end if;
  end if;
  if p_action = 'add' then
    if (select count(*) from public.dine_staff w where w.store_slug = p_slug and w.role = 'waiter') >= 20 then
      raise exception 'Up to 20 waiters.' using errcode = '22023';
    end if;
    insert into public.dine_staff (store_slug, name, pin_hash) values (p_slug, v_name, p_pin_hash);
  else
    update public.dine_staff
       set name     = coalesce(v_name, name),
           pin_hash = coalesce(p_pin_hash, pin_hash),
           active   = coalesce(p_active, active),
           seen_at  = case when p_pin_hash is not null or p_active is false then null else seen_at end
     where id = p_id and store_slug = p_slug and role = 'waiter';
    if not found then
      raise exception 'This waiter was not found.' using errcode = 'P0002';
    end if;
    if p_pin_hash is not null or p_active is false then
      delete from public.push_subscriptions where staff_id = p_id;   -- signed out: that phone stops ringing
    end if;
  end if;
  return public.dine_settings_json(p_slug, true);
end;
$fn$;

-- The hotel's people, for the owner.
create or replace function public.stay_staff_json(p_slug text)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'role', w.role, 'sex', w.sex, 'pin', w.pin_hash is not null, 'active', w.active, 'seenAt', w.seen_at) order by w.created_at), '[]'::jsonb)
    from public.dine_staff w where w.store_slug = p_slug and w.role <> 'waiter';
$fn$;

create or replace function public.stay_staff(p_slug text, p_hashed_pin text, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id   uuid;
  v_name text := nullif(left(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), 20), '');
  v_pin  text := nullif(p ->> 'pin', '');
  v_role text := p ->> 'role';
  v_old  text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  if p_action = 'list' then return public.stay_staff_json(p_slug); end if;
  if coalesce(p ->> 'id', '') ~ '^[0-9a-f-]{36}$' then v_id := (p ->> 'id')::uuid; end if;
  perform public.stay_lock(p_slug);
  if p_action = 'remove' then
    delete from public.dine_staff where id = v_id and store_slug = p_slug and role <> 'waiter';
    return public.stay_staff_json(p_slug);
  end if;
  if coalesce(p_action, '') not in ('add', 'set') then raise exception 'Unknown action.' using errcode = '22023'; end if;
  if v_role is not null and v_role not in ('desk', 'house', 'spa', 'act') then raise exception 'Choose what this person does.' using errcode = 'P0001'; end if;
  if v_pin is not null then
    if v_pin !~ '^[0-9a-f]{64}$' then raise exception 'A PIN has 4 digits.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.stores s where s.slug = p_slug and s.pin = v_pin)
       or exists (select 1 from public.dine_settings d where d.store_slug = p_slug and d.kitchen_pin_hash = v_pin)
       or exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.pin_hash = v_pin and w.id is distinct from v_id) then
      raise exception 'Somebody already uses that PIN. Choose another one.' using errcode = 'P0001';
    end if;
  end if;
  if exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.role <> 'waiter' and lower(w.name) = lower(v_name) and w.id is distinct from v_id) then
    raise exception 'There is already a %. Add the first letter of the surname.', v_name using errcode = 'P0001';
  end if;
  if p_action = 'add' then
    if v_name is null or v_role is null then raise exception 'Write the name, and choose what this person does.' using errcode = 'P0001'; end if;
    if v_role = 'desk' and v_pin is null then raise exception 'The front desk needs a PIN.' using errcode = 'P0001'; end if;
    if (select count(*) from public.dine_staff w where w.store_slug = p_slug and w.role <> 'waiter') >= 40 then raise exception 'Up to 40 people.' using errcode = 'P0001'; end if;
    insert into public.dine_staff (store_slug, name, pin_hash, role, sex) values (p_slug, v_name, v_pin, v_role, case when p ->> 'sex' in ('f', 'm') then p ->> 'sex' end);
  else
    select w.name into v_old from public.dine_staff w where w.id = v_id and w.store_slug = p_slug;
    update public.dine_staff
       set name     = coalesce(v_name, name),
           pin_hash = coalesce(v_pin, pin_hash),
           sex      = case when p ->> 'sex' in ('f', 'm') then p ->> 'sex' else sex end,
           active   = case when jsonb_typeof(p -> 'active') = 'boolean' then (p ->> 'active')::boolean else active end,
           seen_at  = case when v_pin is not null or p -> 'active' = 'false'::jsonb then null else seen_at end
     where id = v_id and store_slug = p_slug and role <> 'waiter';
    if not found then raise exception 'This person was not found.' using errcode = 'P0002'; end if;
    -- A new name: what is booked with this person stays with them.
    if v_name is not null and v_name <> v_old then
      update public.stay_services set who = v_name where store_slug = p_slug and kind = 'spa' and who = v_old;
      update public.stay_rooms set who = v_name where store_slug = p_slug and who = v_old;
      update public.stay_jobs set who = v_name where store_slug = p_slug and who = v_old and done_at is null;
    end if;
  end if;
  return public.stay_staff_json(p_slug);
end;
$fn$;


-- -----------------------------------------------------------------------------
-- 4. The rules: the kind of place, housekeeping, spa, activities
-- -----------------------------------------------------------------------------
-- A list from the settings: [{id, t, price, ...}] with an id and a name.
create or replace function public.stay_items(p jsonb, p_max integer)
returns jsonb language sql immutable set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality x
   where x.ordinality <= p_max and jsonb_typeof(x.value) = 'object' and coalesce(x.value ->> 'id', '') <> '' and btrim(coalesce(x.value ->> 't', '')) <> '';
$fn$;

-- src/utils/resort.js (serviceRules) reads the settings in the same way.
create or replace function public.stay_more(p_cfg jsonb)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  s       jsonb := case when jsonb_typeof(p_cfg -> 'stay') = 'object' then p_cfg -> 'stay' else '{}'::jsonb end;
  sp      jsonb := case when jsonb_typeof(s -> 'spa') = 'object' then s -> 'spa' else '{}'::jsonb end;
  ac      jsonb := case when jsonb_typeof(s -> 'act') = 'object' then s -> 'act' else '{}'::jsonb end;
  v_lodge boolean := coalesce(s ->> 'kind', '') = 'lodge';
  v_gst   numeric := (public.stay_rules(p_cfg) ->> 'gst')::numeric;
  v_house jsonb;
  v_spa   jsonb;
  v_act   jsonb;
  v_from  numeric;
begin
  if jsonb_typeof(s -> 'house') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.value ->> 'id', 't', left(btrim(x.value ->> 't'), 60), 'price', public.stay_num(x.value, 'price', 0, 100000, 0)) order by x.ordinality), '[]'::jsonb)
      into v_house from jsonb_array_elements(public.stay_items(s -> 'house', 40)) with ordinality x;
  else
    v_house := '[{"id":"clean","t":"Clean my room","price":0},{"id":"towels","t":"Fresh towels","price":0},{"id":"blanket","t":"Extra blanket","price":0},{"id":"water","t":"Drinking water","price":0},{"id":"hot","t":"Hot water is not coming","price":0},{"id":"bags","t":"Help with bags","price":0}]'::jsonb;
  end if;
  if not v_lodge and sp -> 'on' = 'true'::jsonb then
    v_from := public.stay_num(sp, 'from', 0, 1380, 600);
    select jsonb_build_object('from', v_from, 'to', greatest(v_from + 30, public.stay_num(sp, 'to', 30, 1440, 1140)),
             'l1', public.stay_num(sp, 'l1', 0, 1440, 0), 'l2', greatest(public.stay_num(sp, 'l1', 0, 1440, 0), public.stay_num(sp, 'l2', 0, 1440, 0)),
             'items', coalesce(jsonb_agg(jsonb_build_object('id', x.value ->> 'id', 't', left(btrim(x.value ->> 't'), 60), 'price', public.stay_num(x.value, 'price', 0, 200000, 0),
                                 'mins', public.stay_num(x.value, 'mins', 10, 300, 30), 'on', x.value -> 'on' is distinct from 'false'::jsonb) order by x.ordinality), '[]'::jsonb))
      into v_spa from jsonb_array_elements(public.stay_items(sp -> 'items', 40)) with ordinality x;
  end if;
  if not v_lodge and ac -> 'on' = 'true'::jsonb then
    select jsonb_build_object('items', coalesce(jsonb_agg(jsonb_build_object('id', x.value ->> 'id', 't', left(btrim(x.value ->> 't'), 60), 'price', public.stay_num(x.value, 'price', 0, 200000, 0),
             'seats', public.stay_num(x.value, 'seats', 1, 500, 10), 'on', x.value -> 'on' is distinct from 'false'::jsonb,
             'times', (select coalesce(jsonb_agg(q.m order by q.m), '[]'::jsonb) from (select distinct (m.value ->> 0)::integer as m from (select jsonb_build_array(y.value) as value
                         from jsonb_array_elements(case when jsonb_typeof(x.value -> 'times') = 'array' then x.value -> 'times' else '[]'::jsonb end) y
                        where jsonb_typeof(y.value) = 'number' and (y.value #>> '{}') ~ '^[0-9]{1,4}$') m where (m.value ->> 0)::integer between 0 and 1439 limit 24) q)) order by x.ordinality), '[]'::jsonb))
      into v_act from jsonb_array_elements(public.stay_items(ac -> 'items', 40)) with ordinality x;
  end if;
  return jsonb_build_object('kind', case when v_lodge then 'lodge' else 'resort' end, 'house', v_house, 'spa', v_spa, 'act', v_act,
    'gst', case when jsonb_typeof(s -> 'sgst') = 'number' and public.stay_num(s, 'sgst', 0, 18, 0) in (0, 5, 12, 18) then public.stay_num(s, 'sgst', 0, 18, 0) else v_gst end);
end;
$fn$;

create or replace function public.stay_cfg(p_slug text)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $fn$ select s.config from public.stores s where s.slug = p_slug; $fn$;

-- Minutes since the hotel's day began at midnight: after midnight more than 1440.
create or replace function public.stay_min()
returns integer language sql stable set search_path = public, pg_temp
as $fn$ select floor(extract(epoch from (now() at time zone 'Asia/Kolkata') - public.stay_today()::timestamp) / 60)::integer; $fn$;

create or replace function public.stay_tm(p integer)
returns text language sql immutable set search_path = public, pg_temp
as $fn$ select ((p / 60 + 11) % 12 + 1) || ':' || lpad((p % 60)::text, 2, '0') || case when p % 1440 < 720 then ' am' else ' pm' end; $fn$;

-- -----------------------------------------------------------------------------
-- 5. Everything a guest took, line by line, each with a key of its own
-- -----------------------------------------------------------------------------
-- The food of a guest who is here: the open bill of the room's own card, and the
-- bills of tables that were put on this room. For a stay that is over, as it
-- was at check-out.
create or replace function public.stay_food(b public.stay_bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when b.status <> 'in' then b.food else (
    select coalesce(jsonb_agg(jsonb_build_object('sid', q.id, 'room', q.room, 'at', q.opened_at, 'amt', (z.tot ->> 'total')::numeric, 'gst', (z.tot ->> 'gst')::numeric,
             'rate', z.tot -> 'gstRate', 'sub', z.tot -> 'subtotal', 'bar', coalesce(z.tot -> 'bar', '0'::jsonb), 'tip', z.tot -> 'tip', 'table', q.tbl,
             'items', (select coalesce(string_agg((i.value ->> 'name') || ' x ' || (i.value ->> 'qty'), ', ' order by i.ordinality), '') from jsonb_array_elements(z.items) with ordinality i),
             'lines', z.items, 'wait', (select count(*) from public.dine_rounds w where w.session_id = q.id and w.status = 'held'),
             'cook', (select count(*) from public.dine_rounds w where w.session_id = q.id and w.status in ('new', 'cooking', 'ready'))) order by q.opened_at), '[]'::jsonb)
      from (select s.id, s.opened_at, r.room, null::text as tbl
              from unnest(b.rooms) r(room)
              join public.dine_sessions s on s.table_id = public.stay_table(b.store_slug, r.room) and s.status = 'open' and s.stay_id is null
            union all
            select s.id, s.opened_at, b.rooms[1], t.label
              from public.dine_sessions s join public.dine_tables t on t.id = s.table_id
             where s.stay_id = b.id and s.status in ('open', 'paid', 'closed')) q
      cross join lateral (select public.dine_totals(q.id) as tot, public.dine_bill_lines(q.id) as items) z) end;
$fn$;

-- One food bill, paid with the stay. The same steps as "Paid" in Tables.
create or replace function public.stay_food_paid(p_sid uuid, p_how text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s       record;
  v_order uuid;
begin
  select x.*, t.label, t.kind into s from public.dine_sessions x join public.dine_tables t on t.id = x.table_id where x.id = p_sid for update of x;
  if s.status <> 'open' and s.stay_id is null then return s.bill_order_id; end if;
  v_order := public.dine_bill_order(p_sid, p_how);
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when p_how = 'online' then 'razorpay' else 'seller' end
   where id = v_order and paid is not true;
  perform public.dine_note(s.store_slug, 'Front desk', 'Paid at check-out', case s.kind when 'room' then 'Room ' else 'Table ' end || s.label, null, (select o.total from public.orders o where o.id = v_order));
  if s.stay_id is not null then return v_order; end if;      -- a table: it is free again long ago
  update public.dine_sessions set status = 'closed', closed_at = now(), paid_at = now(), paid_by = p_how where id = p_sid;
  update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = s.table_id;
  return v_order;
end;
$fn$;

-- Which bill an extra goes on, when nobody said.
create or replace function public.stay_extra_part(p jsonb)
returns text language sql immutable set search_path = public, pg_temp
as $fn$
  select case when p ->> 'p' in ('room', 'food', 'serv', 'bar') then p ->> 'p'
              when (p ->> 'amt')::numeric < 0 or lower(p ->> 't') in ('late leaving', 'late check-out', 'early check-in', 'early coming', 'extra bed', 'extra person', 'extra night') then 'room'
              else 'serv' end;
$fn$;

-- p: the part (room, food, serv, bar). amt: rupees, tax already inside, except
-- for food, where the GST is a line of its own. tax: the GST in this line.
create or replace function public.stay_lines(b public.stay_bookings)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_n    integer := b.to_d - b.from_d;
  v      jsonb;
  f      jsonb;
  v_food numeric;
  v_bar  numeric;
  v_tip  numeric;
  v_gst  numeric;
  v_ro   numeric;
begin
  if b.status = 'cancelled' then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('p', 'room', 'key', 'room:' || q.room, 'k', 'room', 'r', q.room, 'n', q.n, 'amt', q.amt, 'g', b.gst_rate) order by q.first_at, q.at), '[]'::jsonb) into v
    from (select x.value ->> 0 as room, count(*) as n, sum((x.value ->> 2)::numeric) as amt, min(x.value ->> 1) as first_at, min(x.ordinality) as at
            from jsonb_array_elements(b.nights) with ordinality x group by 1) q;
  if b.beds > 0 and b.bed_price > 0 then v := v || jsonb_build_object('p', 'room', 'key', 'bed', 'k', 'bed', 'q', b.beds, 'n', v_n, 'amt', b.beds * b.bed_price * v_n, 'g', b.gst_rate); end if;
  if b.bf_price is not null then
    v := v || jsonb_build_object('p', case when b.bf_price > 0 and public.stay_cfg(b.store_slug) -> 'stay' ->> 'kind' is distinct from 'lodge' then 'food' else 'room' end,
                                 'key', 'bf', 'k', 'bf', 'q', b.guests, 'n', v_n, 'amt', b.guests * b.bf_price * v_n, 'g', b.gst_rate);
  end if;
  if b.pick_from is not null then v := v || jsonb_build_object('p', 'room', 'key', 'pick', 'k', 'pick', 't', b.pick_from, 'amt', b.pick_price, 'g', b.gst_rate); end if;
  select v || coalesce(jsonb_agg(jsonb_build_object('p', public.stay_extra_part(x.value), 'key', 'x' || (x.value ->> 'id'), 'k', 'extra', 'id', x.value -> 'id', 't', x.value -> 't', 'amt', x.value -> 'amt',
             'g', case when public.stay_extra_part(x.value) = 'bar' then 0 else b.gst_rate end) order by x.ordinality), '[]'::jsonb)
    into v from jsonb_array_elements(b.extras) with ordinality x;
  select v || coalesce(jsonb_agg(jsonb_build_object('p', 'serv', 'key', 's' || s.id, 'k', s.kind, 't', s.t, 'q', s.n, 'd', s.day, 's', s.start, 'amt', s.price * s.n, 'g', s.gst_rate) order by s.day, s.start, s.created_at), '[]'::jsonb)
    into v from public.stay_services s where s.booking_id = b.id and s.st <> 'no' and s.price > 0;
  select v || coalesce(jsonb_agg(jsonb_build_object('p', 'serv', 'key', 'a' || (x.value ->> 'k'), 'k', 'house', 't', x.value -> 't', 'at', x.value -> 'at', 'amt', x.value -> 'amt', 'g', coalesce(x.value -> 'g', '0'::jsonb)) order by x.ordinality), '[]'::jsonb)
    into v from jsonb_array_elements(b.asks) with ordinality x where coalesce((x.value ->> 'amt')::numeric, 0) > 0;
  -- The GST that is inside these prices.
  select coalesce(jsonb_agg(x.value || jsonb_build_object('tax', round((x.value ->> 'amt')::numeric - (x.value ->> 'amt')::numeric / (1 + (x.value ->> 'g')::numeric / 100), 2)) order by x.ordinality), '[]'::jsonb)
    into v from jsonb_array_elements(v) with ordinality x;

  for f in select x.value from jsonb_array_elements(public.stay_food(b)) x loop
    v_bar  := coalesce((f ->> 'bar')::numeric, 0);
    v_gst  := coalesce((f ->> 'gst')::numeric, 0);
    v_tip  := coalesce((f ->> 'tip')::numeric, 0);
    v_food := coalesce((f ->> 'sub')::numeric, 0) - v_bar;
    select v || coalesce(jsonb_agg(jsonb_build_object('p', case when i.value -> 'bar' = 'true'::jsonb then 'bar' else 'food' end,
               'key', 'f:' || (f ->> 'sid') || ':' || md5(concat_ws('|', i.value ->> 'productId', i.value ->> 'name', i.value ->> 'variant', i.value ->> 'price', i.value ->> 'bar')),
               'k', 'dish', 't', (i.value ->> 'name') || coalesce(' (' || nullif(i.value ->> 'variant', '') || ')', ''), 'n', (i.value ->> 'qty')::integer, 'each', (i.value ->> 'price')::numeric,
               'pid', i.value ->> 'productId', 'at', f -> 'at', 'table', f -> 'table', 'amt', (i.value ->> 'price')::numeric * (i.value ->> 'qty')::integer, 'g', 0, 'tax', 0) order by i.ordinality), '[]'::jsonb)
      into v from jsonb_array_elements(f -> 'lines') with ordinality i;
    if v_gst > 0 then v := v || jsonb_build_object('p', 'food', 'key', 'f:' || (f ->> 'sid') || ':gst', 'k', 'gst', 'g', f -> 'rate', 'amt', v_gst, 'tax', v_gst); end if;
    if v_tip > 0 then v := v || jsonb_build_object('p', case when v_food > 0 then 'food' else 'bar' end, 'key', 'f:' || (f ->> 'sid') || ':tip', 'k', 'tip', 'amt', v_tip, 'g', 0, 'tax', 0); end if;
    if v_food > 0 then
      v_ro := round(v_food + v_gst + v_tip) - (v_food + v_gst + v_tip);
      if v_ro <> 0 then v := v || jsonb_build_object('p', 'food', 'key', 'f:' || (f ->> 'sid') || ':ro', 'k', 'round', 'amt', v_ro, 'g', 0, 'tax', 0); end if;
    end if;
    if v_bar > 0 then
      v_ro := round(v_bar + case when v_food > 0 then 0 else v_tip end) - (v_bar + case when v_food > 0 then 0 else v_tip end);
      if v_ro <> 0 then v := v || jsonb_build_object('p', 'bar', 'key', 'f:' || (f ->> 'sid') || ':rob', 'k', 'round', 'amt', v_ro, 'g', 0, 'tax', 0); end if;
    end if;
  end loop;
  return v;
end;
$fn$;

-- What is not on a bill yet. Something that is on a bill but was taken back
-- later (a dish the kitchen could not make) comes back with a minus.
create or replace function public.stay_left(b public.stay_bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  with cur as (
    select x.value as v, x.value ->> 'key' as key, (x.value ->> 'amt')::numeric as amt, (x.value ->> 'tax')::numeric as tax, (x.value ->> 'n')::numeric as n, x.ordinality as o
      from jsonb_array_elements(public.stay_lines(b)) with ordinality x
  ), done as (
    select l.value ->> 'key' as key, sum((l.value ->> 'amt')::numeric) as amt, sum((l.value ->> 'tax')::numeric) as tax, sum((l.value ->> 'n')::numeric) as n,
           (array_agg(l.value order by x.ordinality))[1] as v, min(x.ordinality * 1000 + l.ordinality) as o
      from jsonb_array_elements(b.bills) with ordinality x, jsonb_array_elements(x.value -> 'lines') with ordinality l group by 1
  )
  select coalesce(jsonb_agg(z.v order by z.back, z.o), '[]'::jsonb) from (
    select false as back, c.o, case when d.key is null then c.v
             else c.v || jsonb_build_object('amt', c.amt - d.amt, 'tax', c.tax - d.tax) || case when c.n is null then '{}'::jsonb else jsonb_build_object('n', c.n - d.n) end
                      || case when c.amt < d.amt then '{"off": true}'::jsonb else '{}'::jsonb end end as v
      from cur c left join done d on d.key = c.key where d.key is null or c.amt <> d.amt
    union all
    select true, d.o, d.v || jsonb_build_object('amt', -d.amt, 'tax', -d.tax, 'off', true) || case when d.n is null then '{}'::jsonb else jsonb_build_object('n', -d.n) end
      from done d where d.amt <> 0 and not exists (select 1 from cur c where c.key = d.key)) z;
$fn$;

-- The money of every bill. What was paid without a bill (the advance) counts on
-- the bill with the room first, as soon as there is one, then on the others.
create or replace function public.stay_settle(b public.stay_bookings)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  x      jsonb;
  v_pool numeric := (select coalesce(sum((p.value ->> 'amt')::numeric), 0) from jsonb_array_elements(b.pays) p where p.value -> 'bill' is null);
  v_free boolean := exists (select 1 from jsonb_array_elements(b.bills) q where q.value -> 'parts' ? 'room')
                    or not exists (select 1 from jsonb_array_elements(case when b.status = 'in' then public.stay_left(b) else '[]'::jsonb end) l where l.value ->> 'p' = 'room' and (l.value ->> 'amt')::numeric <> 0);
  v_own  numeric;
  v_need numeric;
  v_take numeric;
  v_out  jsonb := '[]'::jsonb;
begin
  for x in select q.value from jsonb_array_elements(b.bills) q order by (q.value -> 'parts' ? 'room') desc, (q.value ->> 'no')::integer loop
    select coalesce(sum((p.value ->> 'amt')::numeric), 0) into v_own from jsonb_array_elements(b.pays) p where p.value -> 'bill' = x -> 'no';
    v_need := (x ->> 'total')::numeric - v_own;
    v_take := case when v_free then greatest(0, least(v_need, v_pool)) else 0 end;
    v_pool := v_pool - v_take;
    v_out := v_out || (x || jsonb_build_object('before', v_take, 'due', v_need - v_take,
      'pays', (select coalesce(jsonb_agg(p.value - 'bill' - 'ref' order by p.ordinality), '[]'::jsonb) from jsonb_array_elements(b.pays) with ordinality p where p.value -> 'bill' = x -> 'no')));
  end loop;
  return jsonb_build_object('pool', v_pool, 'bills', (select coalesce(jsonb_agg(q.value order by (q.value ->> 'no')::integer), '[]'::jsonb) from jsonb_array_elements(v_out) q));
end;
$fn$;

-- The bill that has this line on it ('room': any night), or null.
create or replace function public.stay_on_bill(b public.stay_bookings, p_key text)
returns integer language sql stable set search_path = public, pg_temp
as $fn$
  select min((x.value ->> 'no')::integer) from jsonb_array_elements(b.bills) x, jsonb_array_elements(x.value -> 'lines') l
   where l.value ->> 'key' = p_key or (p_key = 'room' and l.value ->> 'k' in ('room', 'bed', 'bf'));
$fn$;

create or replace function public.stay_bill(b public.stay_bookings)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_n     integer := b.to_d - b.from_d;
  v_lines jsonb;
  v_food  jsonb;
  v_room  numeric;
  v_eat   numeric;
  v_serv  jsonb;
  v_s     numeric;
  v_total numeric;
  v_paid  numeric := public.stay_paid_sum(b);
begin
  if b.status = 'cancelled' then
    return jsonb_build_object('lines', case when b.keep > 0 then jsonb_build_array(jsonb_build_object('k', 'keep', 'amt', b.keep)) else '[]'::jsonb end,
      'total', b.keep, 'paid', v_paid, 'due', 0, 'back', greatest(0, v_paid - b.keep), 'gst', 0, 'room', b.keep, 'food', 0, 'serv', 0);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('k', 'room', 'r', q.room, 'n', q.n, 'amt', q.amt) order by q.first_at, q.at), '[]'::jsonb) into v_lines
    from (select x.value ->> 0 as room, count(*) as n, sum((x.value ->> 2)::numeric) as amt, min(x.value ->> 1) as first_at, min(x.ordinality) as at
            from jsonb_array_elements(b.nights) with ordinality x group by 1) q;
  if b.beds > 0 and b.bed_price > 0 then v_lines := v_lines || jsonb_build_object('k', 'bed', 'q', b.beds, 'n', v_n, 'amt', b.beds * b.bed_price * v_n); end if;
  if b.bf_price is not null then v_lines := v_lines || jsonb_build_object('k', 'bf', 'q', b.guests, 'n', v_n, 'amt', b.guests * b.bf_price * v_n); end if;
  if b.pick_from is not null then v_lines := v_lines || jsonb_build_object('k', 'pick', 't', b.pick_from, 'amt', b.pick_price); end if;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('k', 'extra', 'id', x.value -> 'id', 't', x.value -> 't', 'amt', x.value -> 'amt', 'p', public.stay_extra_part(x.value)) order by x.ordinality), '[]'::jsonb)
    into v_lines from jsonb_array_elements(b.extras) with ordinality x;
  select coalesce(sum((x.value ->> 'amt')::numeric), 0) into v_room from jsonb_array_elements(v_lines) x;
  -- Spa, activities and what housekeeping did for money.
  select coalesce(jsonb_agg(x.value - 'p' - 'key' order by x.ordinality), '[]'::jsonb) into v_serv
    from jsonb_array_elements(public.stay_lines(b)) with ordinality x where x.value ->> 'k' in ('spa', 'act', 'house');
  select coalesce(sum((x.value ->> 'amt')::numeric), 0) into v_s from jsonb_array_elements(v_serv) x;
  v_lines := v_lines || v_serv;
  v_food := public.stay_food(b);
  select coalesce(sum((x.value ->> 'amt')::numeric), 0) into v_eat from jsonb_array_elements(v_food) x;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('k', 'food', 't', x.value -> 'items', 'r', x.value -> 'room', 'table', x.value -> 'table', 'cook', x.value -> 'cook', 'at', x.value -> 'at', 'wait', x.value -> 'wait', 'amt', x.value -> 'amt') order by x.ordinality), '[]'::jsonb)
    into v_lines from jsonb_array_elements(v_food) with ordinality x;
  v_total := v_room + v_s + v_eat;
  return jsonb_build_object('lines', v_lines, 'total', v_total, 'paid', v_paid, 'due', greatest(0, v_total - v_paid), 'back', greatest(0, v_paid - v_total),
    'gst', round(v_room - v_room / (1 + b.gst_rate / 100), 2) + coalesce((select sum((x.value ->> 'tax')::numeric) from jsonb_array_elements(v_serv) x), 0) + coalesce((select sum((x.value ->> 'gst')::numeric) from jsonb_array_elements(v_food) x), 0),
    'room', v_room, 'food', v_eat, 'serv', v_s);
end;
$fn$;

-- One finished bill as an order row, so Stats, Payments and Reviews count it.
create or replace function public.stay_order_row(b public.stay_bookings, p_items jsonb, p_total numeric, p_tax numeric, p_how text, p_ref text, p_note text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := gen_random_uuid();
begin
  -- In steps, because the order alerts read each change: a row that starts at
  -- zero is not announced as a new order.
  insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode, payment_method, notes, items, item_count,
                             subtotal, tax, shipping, packaging, cod_fee, total, status)
  values (v_id, b.store_slug, b.name, b.phone, public.stay_what(b) || ' ' || chr(183) || ' Hotel stay', '', 'cash', p_note, '[]'::jsonb,
          jsonb_array_length(p_items), 0, 0, 0, 0, 0, 0, 'new');
  update public.orders set status = 'delivered', items = p_items, subtotal = p_total - p_tax, tax = p_tax, total = p_total where id = v_id;
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when p_how = 'online' then 'razorpay' else 'seller' end,
                           payment_ref = case when p_how = 'online' then p_ref end where id = v_id and paid is not true;
  update public.orders set payment_method = case when p_how = 'site' then 'online' else p_how end where id = v_id;
  return v_id;
end;
$fn$;

-- One line of a bill as an item of an order row.
create or replace function public.stay_item(p_rules jsonb, l jsonb)
returns jsonb language sql stable set search_path = public, pg_temp
as $fn$
  select case l ->> 'k'
           when 'room'  then jsonb_build_object('productId', 'stay-' || coalesce(public.stay_type(p_rules, l ->> 'r') ->> 'id', 'room'), 'name', coalesce(public.stay_type(p_rules, l ->> 'r') ->> 'name', 'Room'),
                                                'variant', 'Room ' || (l ->> 'r') || ', ' || public.stay_many((l ->> 'n')::integer, 'night'))
           when 'bed'   then jsonb_build_object('name', public.stay_many((l ->> 'q')::integer, 'extra bed'))
           when 'bf'    then jsonb_build_object('name', 'Breakfast')
           when 'pick'  then jsonb_build_object('name', 'Pick up from ' || (l ->> 't'))
           when 'gst'   then jsonb_build_object('name', 'GST on food')
           when 'tip'   then jsonb_build_object('name', 'Tip')
           when 'round' then jsonb_build_object('name', 'Rounded')
           else jsonb_strip_nulls(jsonb_build_object('productId', l -> 'pid', 'name', l ->> 't')) end
         || case when l ->> 'k' = 'dish' and (l ->> 'n')::integer > 0 then jsonb_build_object('price', l -> 'each', 'qty', (l ->> 'n')::integer)
                 else jsonb_build_object('price', l -> 'amt', 'qty', 1) end;
$fn$;

create or replace function public.stay_order(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b       public.stay_bookings%rowtype;
  r       jsonb;
  v_items jsonb;
  v_total numeric;
  v_tax   numeric := 0;
  v_how   text;
  v_ref   text;
  v_id    uuid;
  x       jsonb;
  v_first uuid;
  v_done  jsonb := '[]'::jsonb;
begin
  select * into b from public.stay_bookings x where x.id = p_id for update;
  if b.status not in ('out', 'cancelled') or (b.order_id is not null and b.bills = '[]'::jsonb) then return; end if;
  if exists (select 1 from public.stores s where s.slug = b.store_slug and public.store_plan_paused(s.config)) then return; end if;
  select public.stay_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
  -- Bills of their own: one order row for each that is paid.
  if b.status = 'out' and b.bills <> '[]'::jsonb then
    for x in select q.value from jsonb_array_elements(public.stay_settle(b) -> 'bills') q loop
      if x -> 'order' is null and (x ->> 'due')::numeric = 0 and (x ->> 'total')::numeric > 0 then
        select jsonb_agg(public.stay_item(r, l.value) order by l.ordinality) into v_items from jsonb_array_elements(x -> 'lines') with ordinality l where l.value ->> 'k' not in ('gst', 'round') and (l.value ->> 'amt')::numeric <> 0;
        select p.value ->> 'how', p.value ->> 'ref' into v_how, v_ref from jsonb_array_elements(b.pays) p
         where (p.value ->> 'amt')::numeric > 0 and ((x ->> 'before')::numeric * 2 > (x ->> 'total')::numeric) = (p.value -> 'bill' is null) and coalesce(p.value -> 'bill', x -> 'no') = x -> 'no'
         order by (p.value ->> 'amt')::numeric desc limit 1;
        v_id := public.stay_order_row(b, coalesce(v_items, '[]'::jsonb), (x ->> 'total')::numeric, (x ->> 'tax')::numeric, coalesce(v_how, public.stay_how(b)), v_ref, 'Stay ' || b.no || ' ' || chr(183) || ' Bill ' || (x ->> 'no'));
        if v_first is null or x -> 'parts' ? 'room' then v_first := v_id; end if;
        v_done := v_done || jsonb_build_object('no', x -> 'no', 'order', v_id);
      end if;
    end loop;
    if v_done <> '[]'::jsonb then
      update public.stay_bookings set order_id = coalesce(order_id, v_first),
             bills = (select jsonb_agg(q.value || coalesce((select d.value - 'no' from jsonb_array_elements(v_done) d where d.value -> 'no' = q.value -> 'no'), '{}'::jsonb) order by q.ordinality)
                        from jsonb_array_elements(b.bills) with ordinality q) where id = p_id;
    end if;
    return;
  end if;
  if b.status = 'cancelled' then
    v_total := b.keep;
    v_items := jsonb_build_array(jsonb_build_object('name', 'Cancelled stay, advance kept', 'price', b.keep, 'qty', 1));
  else
    select jsonb_agg(q.item order by q.n) into v_items from (
      select x.ordinality as n, case x.value ->> 'k'
               when 'room' then jsonb_build_object('productId', 'stay-' || coalesce(public.stay_type(r, x.value ->> 'r') ->> 'id', 'room'), 'name', coalesce(public.stay_type(r, x.value ->> 'r') ->> 'name', 'Room'),
                                                   'variant', 'Room ' || (x.value ->> 'r') || ', ' || public.stay_many((x.value ->> 'n')::integer, 'night'))
               when 'bed'  then jsonb_build_object('name', public.stay_many((x.value ->> 'q')::integer, 'extra bed'))
               when 'bf'   then jsonb_build_object('name', 'Breakfast')
               when 'pick' then jsonb_build_object('name', 'Pick up from ' || (x.value ->> 't'))
               else jsonb_build_object('name', x.value ->> 't') end || jsonb_build_object('price', x.value -> 'amt', 'qty', 1) as item
        from jsonb_array_elements(public.stay_bill(b) -> 'lines') with ordinality x where x.value ->> 'k' <> 'food'
      union all
      select 1000 + f.ordinality * 100 + i.ordinality, i.value
        from jsonb_array_elements(b.food) with ordinality f, jsonb_array_elements(f.value -> 'lines') with ordinality i where f.value -> 'order' is null) q;
    v_total := (public.stay_bill(b) ->> 'room')::numeric;
    v_tax := round(v_total - v_total / (1 + b.gst_rate / 100), 2) + coalesce((select sum((l.value ->> 'tax')::numeric) from jsonb_array_elements(public.stay_bill(b) -> 'lines') l where l.value ->> 'k' in ('spa', 'act', 'house')), 0) + coalesce((select sum((f.value ->> 'gst')::numeric) from jsonb_array_elements(b.food) f where f.value -> 'order' is null), 0);
    v_total := v_total + (public.stay_bill(b) ->> 'serv')::numeric + coalesce((select sum((f.value ->> 'amt')::numeric) from jsonb_array_elements(b.food) f where f.value -> 'order' is null), 0);
  end if;
  if coalesce(v_total, 0) <= 0 then return; end if;
  v_how := public.stay_how(b);
  select x.value ->> 'ref' into v_ref from jsonb_array_elements(b.pays) x where x.value ->> 'how' = 'online' and x.value ->> 'ref' is not null limit 1;
  v_id := public.stay_order_row(b, v_items, v_total, v_tax, v_how, v_ref, 'Stay ' || b.no);
  update public.stay_bookings set order_id = v_id where id = p_id;
end;
$fn$;


-- -----------------------------------------------------------------------------
-- 6. Spa and activities: what is free, and booking it
-- -----------------------------------------------------------------------------
-- Who can give this treatment then: the name, '' when the place has written
-- nobody down (one treatment at a time), or null when nobody is free.
create or replace function public.stay_spa_who(p_slug text, p_spa jsonb, p_day date, p_start integer, p_mins integer, p_sex text, p_who text, p_late integer)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  with people as (
    select w.name, w.sex, w.created_at from public.dine_staff w where w.store_slug = p_slug and w.role = 'spa' and w.active
    union all
    select '', null, now() where not exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.role = 'spa' and w.active)
  )
  select q.name from people q
   where p_start >= (p_spa ->> 'from')::integer and p_start + p_mins <= (p_spa ->> 'to')::integer
     and not (p_start < (p_spa ->> 'l2')::integer and p_start + p_mins > (p_spa ->> 'l1')::integer)
     and (p_day > public.stay_today() or p_start > public.stay_min() - p_late)
     and (p_sex is null or q.sex = p_sex) and (p_who is null or q.name = p_who)
     and not exists (select 1 from public.stay_services s where s.store_slug = p_slug and s.kind = 'spa' and s.day = p_day and s.st <> 'no' and s.who = q.name
                        and s.start < p_start + p_mins and p_start < s.start + s.mins)
   order by (select count(*) from public.stay_services s where s.store_slug = p_slug and s.kind = 'spa' and s.day = p_day and s.st <> 'no' and s.who = q.name), q.created_at
   limit 1;
$fn$;

create or replace function public.stay_seats_left(p_slug text, p_item jsonb, p_day date, p_start integer)
returns integer language sql stable security definer set search_path = public, pg_temp
as $fn$
  select (p_item ->> 'seats')::integer - coalesce((select sum(s.n)::integer from public.stay_services s
           where s.store_slug = p_slug and s.kind = 'act' and s.item = p_item ->> 'id' and s.day = p_day and s.start = p_start and s.st <> 'no'), 0);
$fn$;

create or replace function public.stay_item_of(p_list jsonb, p_id text)
returns jsonb language sql immutable set search_path = public, pg_temp
as $fn$ select x.value from jsonb_array_elements(p_list -> 'items') x where x.value ->> 'id' = p_id limit 1; $fn$;

-- The times of one treatment or activity on one day, for the guest's page.
create or replace function public.stay_free(p_token uuid, p_kind text, p_item text, p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  b      public.stay_bookings%rowtype;
  m      jsonb;
  i      jsonb;
  v_stop text;
begin
  select * into b from public.stay_bookings x where x.token = p_token;
  if not found or b.status <> 'in' or p_day is null or p_day < public.stay_today() or p_day > b.to_d then return '[]'::jsonb; end if;
  m := public.stay_more(public.stay_cfg(b.store_slug));
  i := public.stay_item_of(m -> p_kind, p_item);
  if i is null or i -> 'on' = 'false'::jsonb then return '[]'::jsonb; end if;
  if p_kind = 'spa' then
    return (select coalesce(jsonb_agg(jsonb_build_object('s', g.s,
              'any', public.stay_spa_who(b.store_slug, m -> 'spa', p_day, g.s, (i ->> 'mins')::integer, null, null, 0) is not null,
              'f',   public.stay_spa_who(b.store_slug, m -> 'spa', p_day, g.s, (i ->> 'mins')::integer, 'f', null, 0) is not null,
              'm',   public.stay_spa_who(b.store_slug, m -> 'spa', p_day, g.s, (i ->> 'mins')::integer, 'm', null, 0) is not null) order by g.s), '[]'::jsonb)
              from generate_series((m -> 'spa' ->> 'from')::integer, (m -> 'spa' ->> 'to')::integer - (i ->> 'mins')::integer, 30) g(s)
             where not (g.s < (m -> 'spa' ->> 'l2')::integer and g.s + (i ->> 'mins')::integer > (m -> 'spa' ->> 'l1')::integer)
               and (p_day > public.stay_today() or g.s > public.stay_min()));
  end if;
  select x.why into v_stop from public.stay_stops x where x.store_slug = b.store_slug and x.item = p_item and x.day = p_day;
  return (select coalesce(jsonb_agg(jsonb_build_object('s', (t.value #>> '{}')::integer, 'left', public.stay_seats_left(b.store_slug, i, p_day, (t.value #>> '{}')::integer), 'stop', v_stop) order by t.ordinality), '[]'::jsonb)
            from jsonb_array_elements(i -> 'times') with ordinality t
           where p_day > public.stay_today() or (t.value #>> '{}')::integer > public.stay_min());
end;
$fn$;

-- Books it, for the guest (p_by 'Guest') or at the desk. Returns the words for the log.
create or replace function public.stay_service_add(p_slug text, p_booking uuid, p_kind text, p jsonb, p_by text)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b       public.stay_bookings%rowtype;
  m       jsonb := public.stay_more(public.stay_cfg(p_slug));
  i       jsonb;
  v_day   date := public.stay_date(p ->> 'day');
  v_start integer := public.stay_num(p, 's', 0, 1439, -1)::integer;
  v_n     integer := public.stay_num(p, 'n', 1, 60, 1)::integer;
  v_guest boolean := p_by = 'Guest';
  v_late  integer := case when p_by = 'Guest' then 0 else 60 end;      -- the desk may write down what has just begun
  v_who   text := '';
  v_name  text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_left  integer;
  v_stop  text;
begin
  if p_kind not in ('spa', 'act') then raise exception 'Unknown action.' using errcode = '22023'; end if;
  i := public.stay_item_of(m -> p_kind, p ->> 'item');
  if i is null or i -> 'on' = 'false'::jsonb then raise exception 'This is not offered now. Please choose something else.' using errcode = 'P0001'; end if;
  if p_booking is not null then
    select * into b from public.stay_bookings x where x.id = p_booking and x.store_slug = p_slug;
    if not found or b.status <> 'in' then raise exception 'This guest is not in a room now.' using errcode = 'P0001'; end if;
    v_name := b.name; v_phone := b.phone;
  else
    if char_length(v_name) not between 2 and 60 then raise exception 'Write the guest''s name.' using errcode = 'P0001'; end if;
    if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
  end if;
  if v_day is null or v_day < public.stay_today() or v_day > public.stay_today() + 60 or (v_guest and v_day > b.to_d) or v_start < 0 then
    raise exception 'Please choose the day and the time.' using errcode = 'P0001';
  end if;
  if v_guest and (select count(*) from public.stay_services s where s.booking_id = b.id and s.st = 'ok') >= 20 then
    raise exception 'You booked many things already. Please ask at the front desk.' using errcode = 'P0001';
  end if;
  if p_kind = 'spa' then
    v_n := 1;
    v_who := public.stay_spa_who(p_slug, m -> 'spa', v_day, v_start, (i ->> 'mins')::integer, case when p ->> 'sex' in ('f', 'm') then p ->> 'sex' end, nullif(p ->> 'who', ''), v_late);
    if v_who is null then raise exception 'This time was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken'; end if;
  else
    if not i -> 'times' @> to_jsonb(v_start) or (v_day = public.stay_today() and v_start <= public.stay_min() - v_late) then raise exception 'Please choose another time.' using errcode = 'P0001', detail = 'taken'; end if;
    select x.why into v_stop from public.stay_stops x where x.store_slug = p_slug and x.item = i ->> 'id' and x.day = v_day;
    if found then raise exception '% does not take place that day%.', i ->> 't', coalesce(' (' || lower(nullif(v_stop, '')) || ')', '') using errcode = 'P0001', detail = 'taken'; end if;
    v_left := public.stay_seats_left(p_slug, i, v_day, v_start);
    if v_left < v_n then
      raise exception '%', case when v_left <= 0 then 'This time is full. Please choose another one.' else 'Only ' || public.stay_many(v_left, 'seat') || case when v_left = 1 then ' is' else ' are' end || ' left at this time.' end
        using errcode = 'P0001', detail = 'taken';
    end if;
  end if;
  insert into public.stay_services (store_slug, booking_id, kind, item, t, name, phone, room, n, price, gst_rate, day, start, mins, who, by)
  values (p_slug, p_booking, p_kind, i ->> 'id', i ->> 't', v_name, v_phone, coalesce(b.rooms[1], ''), v_n, (i ->> 'price')::numeric, (m ->> 'gst')::numeric, v_day, v_start,
          case when p_kind = 'spa' then (i ->> 'mins')::integer else 0 end, v_who, left(p_by, 40));
  return (i ->> 't') || case when p_kind = 'act' then ', ' || case when v_n = 1 then '1 person' else v_n || ' people' end else '' end || ', '
         || case when v_day = public.stay_today() then 'today' else public.stay_day(v_day) end || ' ' || public.stay_tm(v_start);
end;
$fn$;

-- What a guest booked, for their page and the desk.
create or replace function public.stay_services_json(p_booking uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'k', s.kind, 'item', s.item, 't', s.t, 'n', s.n, 'price', s.price, 'd', s.day, 's', s.start, 'mins', s.mins, 'who', s.who, 'st', s.st, 'why', s.why,
           'past', s.day < public.stay_today() or (s.day = public.stay_today() and s.start <= public.stay_min())) order by s.day, s.start, s.created_at), '[]'::jsonb)
    from public.stay_services s where s.booking_id = p_booking;
$fn$;

-- -----------------------------------------------------------------------------
-- 7. What a booking looks like: to the guest, and to the hotel
-- -----------------------------------------------------------------------------
create or replace function public.stay_json(b public.stay_bookings, p_for text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('no', b.no, 'st', case when b.status = 'unpaid' and b.hold_until <= now() then 'cancelled' else b.status end,
      'by', case when b.status = 'unpaid' and b.hold_until <= now() then 'time' else b.cancelled_by end,
      'name', b.name, 'phone', b.phone, 'city', b.city, 'guests', b.guests, 'from', b.from_d, 'to', b.to_d, 'rooms', to_jsonb(b.rooms), 'nights', b.nights,
      'eta', b.eta, 'note', b.note, 'asks', b.asks, 'leaveAt', b.leave_at, 'leaveT', b.leave_t, 'saidAt', b.said_at, 'saidAmt', b.said_amt,
      'bill', public.stay_bill(b), 'bills', z.v -> 'bills', 'pool', z.v -> 'pool', 'left', case when b.status = 'in' then public.stay_left(b) else '[]'::jsonb end,
      'serv', case when b.status in ('in', 'out') then public.stay_services_json(b.id) else '[]'::jsonb end, 'saidBill', b.said_bill, 'gstRate', b.gst_rate, 'advDue', b.adv_due, 'hold', b.hold_until, 'later', b.later, 'stars', b.stars, 'why', b.why, 'rzWait', b.rz_order is not null,
      'bf', b.bf_price is not null, 'pick', b.pick_from, 'inAt', b.in_at, 'outAt', b.out_at, 'cancelAt', b.cancelled_at, 'at', b.created_at,
      'pays', (select coalesce(jsonb_agg(case when p_for = 'hotel' then x.value else x.value - 'ref' end order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.pays) with ordinality x))
    || case when p_for = 'hotel' then jsonb_build_object('id', b.id, 'token', b.token, 'src', b.src, 'others', b.others, 'kyc', b.kyc, 'rate', b.rate, 'log', b.log, 'beds', b.beds,
         'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end,
         'fresh', b.src = 'page' and b.seen_at is null and b.status in ('booked', 'in')) else '{}'::jsonb end
    from (select case when b.bills = '[]'::jsonb then jsonb_build_object('bills', '[]'::jsonb, 'pool', public.stay_paid_sum(b)) else public.stay_settle(b) end as v) z;
$fn$;

create or replace function public.stay_booking(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.stay_json(b, 'guest') || jsonb_build_object('today', public.stay_today(), 'shop', public.stay_shop_json(b.store_slug),
           'keep', public.stay_keep(b, public.stay_rules(s.config)), 'more', public.stay_more(s.config), 'min', public.stay_min(),
           'stops', case when b.status = 'in' then (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'd', x.day, 'why', x.why)), '[]'::jsonb) from public.stay_stops x where x.store_slug = b.store_slug and x.day between public.stay_today() and b.to_d) else '[]'::jsonb end,
           'gstin', (select d.gstin from public.dine_settings d where d.store_slug = b.store_slug),
           'canCancel', b.status = 'booked' or (b.status = 'unpaid' and b.hold_until > now()),
           'canReview', b.status = 'out' and b.order_id is not null and b.stars is null and b.phone <> '',
           'menu', case when b.status = 'in' and s.config -> 'stay' ->> 'kind' is distinct from 'lodge' then (select coalesce(jsonb_agg(jsonb_build_object('room', u.room, 'label', t.label, 'code', t.code) order by u.n), '[]'::jsonb)
                      from unnest(b.rooms) with ordinality u(room, n) join public.dine_tables t on t.id = public.stay_table(b.store_slug, u.room)) else '[]'::jsonb end,
           'wifi', case when b.status = 'in' then (select jsonb_build_object('name', d.wifi_name, 'pass', d.wifi_pass) from public.dine_settings d where d.store_slug = b.store_slug and d.wifi_name is not null) end)
    from public.stay_bookings b join public.stores s on s.slug = b.store_slug
   where b.token = p_token and coalesce(s.config ->> 'adminStatus', '') <> 'deleted';
$fn$;

create or replace function public.stay_change(p_token uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b       public.stay_bookings%rowtype;
  r       jsonb;
  v_who   text;
  v_what  text;
  v_title text;
  v_text  text;
  v_keep  numeric;
  v_paid  numeric;
  v_raw   text;
  v_stars integer;
  m       jsonb;
  i       jsonb;
  v_s     public.stay_services%rowtype;
begin
  select * into b from public.stay_bookings x where x.token = p_token;
  if not found then raise exception 'This booking link is not right.' using errcode = 'P0002'; end if;
  perform public.stay_lock(b.store_slug);
  perform public.stay_tidy(b.store_slug);
  select * into b from public.stay_bookings x where x.token = p_token for update;
  select public.stay_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
  v_who := split_part(b.name, ' ', 1);

  if p_action = 'cancel' then
    if b.status not in ('booked', 'unpaid') then raise exception 'This booking can no longer be cancelled here. Please call the hotel.' using errcode = 'P0001'; end if;
    v_keep := public.stay_keep(b, r);
    v_paid := public.stay_paid_sum(b);
    perform public.stay_cancel(b.id, 'guest', v_keep, p ->> 'why');
    v_what := v_who || ' cancelled' || case when v_paid - v_keep > 0 then '. Give back ' || public.push_inr(v_paid - v_keep) when v_keep > 0 then '. ' || public.push_inr(v_keep) || ' stays with you' else '' end;
  elsif p_action = 'eta' then
    if b.status <> 'booked' then raise exception 'This cannot be changed now.' using errcode = 'P0001'; end if;
    v_text := left(btrim(coalesce(p ->> 'eta', '')), 30);
    if v_text = '' then raise exception 'When will you come?' using errcode = 'P0001'; end if;
    update public.stay_bookings set eta = v_text where id = b.id;
    v_what := v_who || ' will come: ' || v_text;
  elsif p_action = 'ask' then
    if b.status <> 'in' then raise exception 'You can ask for this when you are in your room.' using errcode = 'P0001'; end if;
    m := public.stay_more(public.stay_cfg(b.store_slug));
    i := public.stay_item_of(jsonb_build_object('items', m -> 'house'), p ->> 'id');
    if p ->> 'id' is not null and i is null then raise exception 'This is not offered now. Please choose something else.' using errcode = 'P0001'; end if;
    v_text := coalesce(i ->> 't', left(btrim(regexp_replace(coalesce(p ->> 't', ''), '\s+', ' ', 'g')), 80));
    if char_length(v_text) < 2 then raise exception 'What do you need?' using errcode = 'P0001'; end if;
    if exists (select 1 from jsonb_array_elements(b.asks) x where x.value ->> 't' = v_text and x.value -> 'done' = 'null'::jsonb) then return public.stay_booking(p_token); end if;
    if (select count(*) from jsonb_array_elements(b.asks) x where x.value -> 'done' = 'null'::jsonb) >= 8 or jsonb_array_length(b.asks) >= 200 then
      raise exception 'You asked for many things already. Please call the front desk.' using errcode = 'P0001';
    end if;
    update public.stay_bookings set asks = b.asks || jsonb_build_object('k', (select coalesce(max((x.value ->> 'k')::integer), 0) + 1 from jsonb_array_elements(b.asks) x), 't', v_text, 'at', now(), 'done', null,
           'amt', coalesce((i ->> 'price')::numeric, 0), 'g', m -> 'gst') where id = b.id;
    v_what := public.stay_what(b) || ': ' || v_text || case when coalesce((i ->> 'price')::numeric, 0) > 0 then ', ' || public.push_inr((i ->> 'price')::numeric) else '' end;
  elsif p_action = 'unask' then
    select x.value into i from jsonb_array_elements(b.asks) x where x.value ->> 'k' = p ->> 'k' and x.value -> 'done' = 'null'::jsonb;
    if i is null then return public.stay_booking(p_token); end if;
    if coalesce(i -> 'go', 'null'::jsonb) <> 'null'::jsonb then raise exception 'Somebody is already doing this. Please call the front desk.' using errcode = 'P0001'; end if;
    if public.stay_on_bill(b, 'a' || (i ->> 'k')) is not null then raise exception 'This is already on your bill. Please call the front desk.' using errcode = 'P0001'; end if;
    update public.stay_bookings set asks = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.asks) with ordinality x
                                             where x.value ->> 'k' is distinct from p ->> 'k' or x.value -> 'done' <> 'null'::jsonb) where id = b.id;
    return public.stay_booking(p_token);
  elsif p_action in ('spa', 'act') then
    if b.status <> 'in' then raise exception 'You can book this when you are in your room.' using errcode = 'P0001'; end if;
    v_what := public.stay_what(b) || ': ' || public.stay_service_add(b.store_slug, b.id, p_action, p - 'who' - 'name' - 'phone', 'Guest');
  elsif p_action = 'unbook' then
    select * into v_s from public.stay_services x where x.booking_id = b.id and x.id::text = p ->> 'id' for update;
    if not found or v_s.st = 'no' then return public.stay_booking(p_token); end if;
    if b.status <> 'in' or v_s.st <> 'ok' or v_s.day < public.stay_today() or (v_s.day = public.stay_today() and v_s.start <= public.stay_min()) then
      raise exception 'This can no longer be cancelled here. Please call the front desk.' using errcode = 'P0001';
    end if;
    if public.stay_on_bill(b, 's' || v_s.id) is not null then raise exception 'This is already on your bill. Please call the front desk.' using errcode = 'P0001'; end if;
    update public.stay_services set st = 'no', why = 'You cancelled it', done_at = now() where id = v_s.id;
    v_what := public.stay_what(b) || ' cancelled: ' || v_s.t || ', ' || public.stay_day(v_s.day) || ' ' || public.stay_tm(v_s.start);
  elsif p_action = 'leave' then
    if b.status <> 'in' then raise exception 'This stay is already over.' using errcode = 'P0001'; end if;
    v_text := left(btrim(coalesce(p ->> 't', '')), 30);
    update public.stay_bookings set leave_at = now(), leave_t = nullif(v_text, '') where id = b.id;
    v_what := public.stay_what(b) || ' wants the bill' || case when v_text <> '' then ', leaving ' || v_text else '' end;
  elsif p_action = 'said' then
    v_paid := public.stay_num(p, 'amt', 1, 10000000, 0);
    if b.status not in ('booked', 'in', 'out') or v_paid < 1 or v_paid > (public.stay_bill(b) ->> 'due')::numeric then raise exception 'There is nothing to pay now.' using errcode = 'P0001'; end if;
    if b.said_at is not null then return public.stay_booking(p_token); end if;
    if p -> 'bill' is not null and not exists (select 1 from jsonb_array_elements(public.stay_settle(b) -> 'bills') x where x.value -> 'no' = p -> 'bill' and (x.value ->> 'due')::numeric = v_paid) then
      raise exception 'The bill has changed. Please look at it once more.' using errcode = 'P0001', detail = 'price';
    end if;
    update public.stay_bookings set said_at = now(), said_amt = v_paid, said_bill = (p ->> 'bill')::integer where id = b.id;
    v_what := v_who || ' says ' || public.push_inr(v_paid) || ' is paid by UPI';
  elsif p_action = 'review' then
    v_stars := public.stay_num(p, 'stars', 0, 5, 0)::integer;
    if v_stars < 1 then raise exception 'Please choose 1 to 5 stars.' using errcode = 'P0001'; end if;
    if b.status <> 'out' or b.order_id is null or b.stars is not null then raise exception 'This stay cannot be reviewed now.' using errcode = 'P0001'; end if;
    v_raw := encode(extensions.gen_random_bytes(24), 'hex');
    update public.review_invites set revoked_at = now() where order_id = b.order_id and revoked_at is null;
    insert into public.review_invites (token_hash, store_slug, order_id, customer_key, expires_at)
    values (encode(extensions.digest(v_raw, 'sha256'), 'hex'), b.store_slug, b.order_id,
            encode(extensions.digest(lower(b.store_slug) || ':' || b.phone, 'sha256'), 'hex'), now() + interval '1 day');
    perform public.submit_review(v_raw, 0, v_stars, left(coalesce(p ->> 'words', ''), 1000), v_who, false);
    update public.stay_bookings set stars = v_stars where id = b.id;
    v_what := v_who || ' gave ' || public.stay_many(v_stars, 'star');
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;

  update public.stay_bookings set cust_at = now(), cust_what = left(v_what, 120) where id = b.id;
  perform public.stay_log(b.id, 'Guest', v_what);
  perform public.stay_say(b.store_slug, v_what, case when p_action in ('ask', 'leave', 'spa', 'act', 'unbook') then b.name else public.stay_what(b) || ', ' || public.stay_day(b.from_d) end, 'stay-' || p_action || '-' || b.id);
  return public.stay_booking(p_token);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 8. The front desk
-- -----------------------------------------------------------------------------
create or replace function public.stay_do(p_id uuid, p_action text, p jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b        public.stay_bookings%rowtype;
  r        jsonb;
  v_today  date := public.stay_today();
  v_bill   jsonb;
  v_due    numeric;
  v_back   numeric;
  v_how    text := p ->> 'how';
  v_amt    numeric := public.stay_num(p, 'amt', -10000000, 10000000, 0);
  v_from   date;
  v_to     date;
  v_start  date;
  v_nights jsonb;
  v_text   text := left(btrim(regexp_replace(coalesce(p ->> 't', ''), '\s+', ' ', 'g')), 60);
  v_a      text := p ->> 'a';
  v_b      text := p ->> 'b';
  v_ta     uuid;
  v_tb     uuid;
  v_type   jsonb;
  v_food   jsonb;
  f        jsonb;
  v_num    integer;
  v_max    integer;
  v_base   integer;
  v_what   text;
  v_later  boolean := coalesce(p -> 'later' = 'true'::jsonb, false);
  v_who    text := coalesce(p ->> '_who', 'Hotel');
  v_set    jsonb;
  v_parts  text[];
  v_sum    numeric;
  v_tax    numeric;
  v_no     integer := case when jsonb_typeof(p -> 'n') = 'number' then public.stay_num(p, 'n', 0, 1000, 0)::integer end;
  v_seen   boolean;
begin
  select * into b from public.stay_bookings x where x.id = p_id for update;
  select public.stay_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
  if v_how is not null and v_how not in ('cash', 'upi', 'card', 'site') then raise exception 'Paid by: cash, UPI or card.' using errcode = '22023'; end if;

  if p_action = 'in' then
    perform public.stay_do(p_id, 'edit', p || '{"quiet": true}'::jsonb);
    perform public.stay_checkin(p_id, p);
    v_what := 'Checked in';
  elsif p_action = 'notin' then
    if b.status <> 'in' then raise exception 'This guest is not in a room.' using errcode = 'P0001'; end if;
    if jsonb_array_length(public.stay_food(b)) > 0 then raise exception 'There is already food on this bill. Use check out.' using errcode = 'P0001'; end if;
    if b.bills <> '[]'::jsonb or exists (select 1 from public.stay_services s where s.booking_id = b.id and s.st <> 'no') or exists (select 1 from jsonb_array_elements(b.asks) x where coalesce((x.value ->> 'amt')::numeric, 0) > 0) then
      raise exception 'There is already something on this bill. Use check out.' using errcode = 'P0001';
    end if;
    update public.stay_bookings set status = 'booked', in_at = null, leave_at = null, leave_t = null where id = b.id;
    v_what := 'Check-in taken back';

  elsif p_action = 'edit' then
    if b.status not in ('unpaid', 'booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if p ? 'name' and char_length(btrim(coalesce(p ->> 'name', ''))) not between 2 and 60 then raise exception 'Write the guest''s name.' using errcode = 'P0001'; end if;
    if coalesce(p ->> 'phone', '') <> '' and right(regexp_replace(p ->> 'phone', '\D', '', 'g'), 10) !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
    v_num := case when jsonb_typeof(p -> 'guests') = 'number' then public.stay_num(p, 'guests', 1, 60, b.guests)::integer else b.guests end;
    if (v_num <> b.guests or (jsonb_typeof(p -> 'bf') = 'boolean' and r -> 'bf' <> 'null'::jsonb and (p ->> 'bf')::boolean <> (b.bf_price is not null))) and public.stay_on_bill(b, 'room') is not null then
      raise exception 'The room is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'room') using errcode = 'P0001';
    end if;
    if v_num <> b.guests then
      select coalesce(sum((public.stay_type(r, x) ->> 'base')::integer), 0), coalesce(sum((public.stay_type(r, x) ->> 'max')::integer), 60) into v_base, v_max from unnest(b.rooms) x;
      if v_num > v_max then raise exception '% can stay in %.', public.stay_many(v_max, 'person'), lower(public.stay_what(b)) using errcode = 'P0001'; end if;
    end if;
    update public.stay_bookings set
        name   = case when p ? 'name' then btrim(regexp_replace(p ->> 'name', '\s+', ' ', 'g')) else name end,
        phone  = case when p ? 'phone' then right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10) else phone end,
        city   = case when p ? 'city' then left(btrim(coalesce(p ->> 'city', '')), 60) else city end,
        others = case when p ? 'others' then left(btrim(coalesce(p ->> 'others', '')), 300) else others end,
        eta    = case when p ? 'eta' then left(btrim(coalesce(p ->> 'eta', '')), 30) else eta end,
        note   = case when p ? 'note' then left(btrim(coalesce(p ->> 'note', '')), 300) else note end,
        kyc    = case when p ? 'kyc' then public.stay_kyc(p -> 'kyc') else kyc end,
        guests = v_num,
        beds   = case when v_num <> b.guests then greatest(0, v_num - v_base) else beds end,
        bf_price = case when jsonb_typeof(p -> 'bf') is distinct from 'boolean' or r -> 'bf' = 'null'::jsonb then bf_price when p -> 'bf' = 'true'::jsonb then coalesce(bf_price, (r ->> 'bf')::numeric) end
     where id = b.id;
    if p -> 'quiet' = 'true'::jsonb then return; end if;
    v_what := 'Details changed';

  elsif p_action = 'money' then
    if b.status = 'unpaid' then raise exception 'This booking is still being paid online.' using errcode = 'P0001'; end if;
    if v_how is null or v_amt = 0 then raise exception 'Write how much, and how it was paid.' using errcode = 'P0001'; end if;
    v_bill := public.stay_bill(b);
    if v_no is not null then
      -- Money for one bill.
      select x.value into f from jsonb_array_elements(public.stay_settle(b) -> 'bills') x where (x.value ->> 'no')::integer = v_no;
      if f is null or b.status not in ('in', 'out') then raise exception 'This bill was not found.' using errcode = 'P0002'; end if;
      v_due := (f ->> 'due')::numeric;
      if v_due = 0 then raise exception 'Bill % is already paid.', v_no using errcode = 'P0001'; end if;
      if sign(v_amt) <> sign(v_due) or abs(v_amt) > abs(v_due) then
        raise exception 'Bill %: % is left to %.', v_no, public.push_inr(abs(v_due)), case when v_due > 0 then 'pay' else 'give back' end using errcode = 'P0001', detail = 'price';
      end if;
    elsif v_amt < 0 and -v_amt > (v_bill ->> 'paid')::numeric then raise exception 'You received only % on this booking.', public.push_inr((v_bill ->> 'paid')::numeric) using errcode = 'P0001';
    end if;
    if v_amt > 0 and b.status in ('out', 'cancelled') and v_amt > (v_bill ->> 'due')::numeric then
      raise exception 'Only % is left to pay.', public.push_inr((v_bill ->> 'due')::numeric) using errcode = 'P0001';
    end if;
    v_seen := v_amt > 0 and (v_no is null or coalesce(b.said_bill, v_no) = v_no);
    update public.stay_bookings set pays = b.pays || (jsonb_build_object('how', v_how, 'amt', v_amt, 'at', now()) || case when v_no is null then '{}'::jsonb else jsonb_build_object('bill', v_no) end),
           said_at = case when v_seen then null else said_at end, said_amt = case when v_seen then null else said_amt end, said_bill = case when v_seen then null else said_bill end where id = b.id;
    v_what := case when v_amt > 0 then public.push_inr(v_amt) || ' received, ' else public.push_inr(-v_amt) || ' given back, ' end || case v_how when 'upi' then 'UPI' when 'site' then 'travel site' else v_how end || case when v_no is null then '' else ', bill ' || v_no end;
  elsif p_action = 'unmoney' then
    -- A wrong entry. Money that came through Razorpay is never wiped.
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    select x.value into f from jsonb_array_elements(b.pays) with ordinality x where x.ordinality = public.stay_num(p, 'i', 0, 200, -1) + 1;
    if f is null or f ->> 'how' = 'online' then raise exception 'This payment cannot be taken off.' using errcode = 'P0001'; end if;
    update public.stay_bookings set pays = b.pays - public.stay_num(p, 'i', 0, 200, -1)::integer where id = b.id;
    v_what := 'Took off a payment of ' || public.push_inr((f ->> 'amt')::numeric);
  elsif p_action = 'got' then
    if b.said_at is null then return; end if;
    -- For one bill, when that bill still waits for this much; else for the stay.
    if exists (select 1 from jsonb_array_elements(public.stay_settle(b) -> 'bills') x where (x.value ->> 'no')::integer = b.said_bill and (x.value ->> 'due')::numeric >= b.said_amt) then v_no := b.said_bill; else v_no := null; end if;
    update public.stay_bookings set pays = b.pays || (jsonb_build_object('how', 'upi', 'amt', b.said_amt, 'at', now()) || case when v_no is null then '{}'::jsonb else jsonb_build_object('bill', v_no) end), said_at = null, said_amt = null, said_bill = null where id = b.id;
    v_what := public.push_inr(b.said_amt) || ' received, UPI';
  elsif p_action = 'notgot' then
    update public.stay_bookings set said_at = null, said_amt = null, said_bill = null where id = b.id;
    v_what := 'UPI payment did not come';

  elsif p_action = 'charge' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if char_length(v_text) < 2 or v_amt = 0 or abs(v_amt) > 500000 then raise exception 'Write what it is and how much.' using errcode = 'P0001'; end if;
    if jsonb_array_length(b.extras) >= 40 then raise exception 'That is a lot on one bill.' using errcode = 'P0001'; end if;
    if v_amt < 0 and (public.stay_bill(b) ->> 'room')::numeric + v_amt < 0 then raise exception 'The discount is more than the bill.' using errcode = 'P0001'; end if;
    v_a := public.stay_extra_part(jsonb_build_object('p', p -> 'part', 't', v_text, 'amt', v_amt));
    if v_amt < 0 and v_a = 'room' and public.stay_on_bill(b, 'room') is not null then
      raise exception 'The room is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'room') using errcode = 'P0001';
    end if;
    update public.stay_bookings set extras = b.extras || jsonb_build_object('id', (select coalesce(max((x.value ->> 'id')::integer), 0) + 1 from jsonb_array_elements(b.extras) x), 't', v_text, 'amt', v_amt, 'p', v_a) where id = b.id;
    v_what := v_text || ', ' || case when v_amt < 0 then public.push_inr(-v_amt) || ' less' else public.push_inr(v_amt) end;
  elsif p_action = 'uncharge' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    select x.value ->> 't' into v_text from jsonb_array_elements(b.extras) x where x.value ->> 'id' = p ->> 'id';
    if v_text is null then return; end if;
    if public.stay_on_bill(b, 'x' || (p ->> 'id')) is not null then raise exception 'This is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'x' || (p ->> 'id')) using errcode = 'P0001'; end if;
    update public.stay_bookings set extras = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.extras) with ordinality x where x.value ->> 'id' <> p ->> 'id') where id = b.id;
    v_what := 'Took off: ' || v_text;

  elsif p_action = 'dates' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    v_from := case when b.status = 'in' then b.from_d else coalesce(public.stay_date(p ->> 'from'), b.from_d) end;
    v_to   := public.stay_date(p ->> 'to');
    if v_to is null or v_to <= v_from or v_to - v_from > 200 then raise exception 'Choose the day they come and the day they leave.' using errcode = 'P0001'; end if;
    if b.status = 'booked' and v_from <> b.from_d and v_from < v_today then raise exception 'That day is already over.' using errcode = 'P0001'; end if;
    if b.status = 'in' and v_to < v_today then raise exception 'That day is already over.' using errcode = 'P0001'; end if;
    if v_to < b.to_d and public.stay_on_bill(b, 'room') is not null then raise exception 'The room is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'room') using errcode = 'P0001'; end if;
    -- A guest who is here keeps the nights behind them, also in another room.
    v_start := case when b.status = 'in' then least(b.to_d, v_to) else v_from end;
    if v_start < v_to and exists (select 1 from public.stay_busy(b.store_slug, v_start, v_to, b.id) z where z.room = any (b.rooms)) then
      select string_agg(distinct z.room, ', ') into v_text from public.stay_busy(b.store_slug, v_start, v_to, b.id) z where z.room = any (b.rooms);
      raise exception 'Room % is taken on these days. Change the room first.', v_text using errcode = 'P0001', detail = 'taken';
    end if;
    select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) into v_nights from jsonb_array_elements(b.nights) with ordinality x
     where b.status = 'in' and (x.value ->> 1)::date < v_start;
    v_nights := v_nights || case when v_start < v_to then public.stay_nights_for(r, b.rooms, v_start, v_to, coalesce(nullif(public.stay_num(p, 'rate', 0, 500000, 0), 0), b.rate), b.nights) else '[]'::jsonb end;
    update public.stay_bookings set from_d = v_from, to_d = v_to, nights = v_nights, leave_at = case when v_to > v_today then null else leave_at end, leave_t = case when v_to > v_today then null else leave_t end where id = b.id;
    perform public.stay_hold(b.id);
    v_what := 'Dates: ' || public.stay_day(v_from) || ' to ' || public.stay_day(v_to);
  elsif p_action = 'move' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if public.stay_on_bill(b, 'room') is not null then raise exception 'The room is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'room') using errcode = 'P0001'; end if;
    v_type := public.stay_type(r, v_b);
    if not coalesce(v_a = any (b.rooms), false) or v_type is null or v_b = any (b.rooms) then raise exception 'Choose the new room.' using errcode = 'P0001'; end if;
    v_start := case when b.status = 'in' then greatest(v_today, b.from_d) else b.from_d end;
    if b.to_d > v_start and exists (select 1 from public.stay_busy(b.store_slug, v_start, b.to_d, b.id) z where z.room = v_b) then
      raise exception 'Room % is taken on these days.', v_b using errcode = 'P0001', detail = 'taken';
    end if;
    if b.status = 'in' then
      if exists (select 1 from public.stay_bookings x where x.store_slug = b.store_slug and x.status = 'in' and v_b = any (x.rooms)) then raise exception 'Room % still has a guest.', v_b using errcode = 'P0001'; end if;
      if exists (select 1 from public.stay_rooms x where x.store_slug = b.store_slug and x.room = v_b) then raise exception 'Room % is not ready. Mark it clean or open it first.', v_b using errcode = 'P0001'; end if;
      v_ta := public.stay_table(b.store_slug, v_a);
      v_tb := public.stay_table_make(b.store_slug, v_b);
      if exists (select 1 from public.dine_sessions x where x.table_id = v_tb and x.status = 'open') then raise exception 'Room % still has an old food bill. Settle it in Kitchen and tables first.', v_b using errcode = 'P0001'; end if;
      update public.dine_sessions set status = 'closed', closed_at = now() where table_id = v_tb and status = 'paid';
      update public.dine_sessions set table_id = v_tb where table_id = v_ta and status = 'open';     -- their food bill goes with them
      perform public.stay_dirty(b.store_slug, array[v_a]);
    end if;
    select coalesce(jsonb_agg(case when x.value ->> 0 = v_a and (x.value ->> 1)::date >= v_start
             then jsonb_build_array(v_b, x.value -> 1, case when p -> 'keep' = 'true'::jsonb then (x.value ->> 2)::numeric else public.stay_price(r, v_type, (x.value ->> 1)::date) end)
             else x.value end order by x.ordinality), '[]'::jsonb) into v_nights from jsonb_array_elements(b.nights) with ordinality x;
    update public.stay_bookings set rooms = array_replace(b.rooms, v_a, v_b), nights = v_nights where id = b.id;
    perform public.stay_hold(b.id);
    v_what := 'Room ' || v_a || ' changed to ' || v_b;

  elsif p_action = 'cancel' then
    if b.status not in ('booked', 'unpaid') then raise exception 'Only a booking that has not started can be cancelled. Use check out.' using errcode = 'P0001'; end if;
    v_amt := least(greatest(0, public.stay_paid_sum(b)), public.stay_num(p, 'keep', 0, 10000000, 0));
    v_back := greatest(0, public.stay_paid_sum(b) - v_amt);
    if v_back > 0 and v_how is not null then update public.stay_bookings set pays = b.pays || jsonb_build_object('how', v_how, 'amt', -v_back, 'at', now()) where id = b.id; end if;
    perform public.stay_cancel(b.id, 'hotel', v_amt, p ->> 'why');
    v_what := 'Cancelled by the hotel' || case when v_back > 0 and v_how is not null then ', ' || public.push_inr(v_back) || ' given back' else '' end;

  elsif p_action in ('out', 'bill') then
    if b.status <> 'in' then raise exception 'This guest is not in a room.' using errcode = 'P0001'; end if;
    if p ->> 'bill' = 'stayed' and b.to_d > v_today and public.stay_on_bill(b, 'room') is null then
      -- Leaving early and paying only for the nights they slept here (at least one).
      v_to := greatest(v_today, b.from_d + 1);
      update public.stay_bookings set to_d = v_to, nights = (select jsonb_agg(x.value order by x.ordinality) from jsonb_array_elements(b.nights) with ordinality x where (x.value ->> 1)::date < v_to)
       where id = b.id returning * into b;
      perform public.stay_hold(b.id);
    end if;
    v_food := public.stay_food(b);
    v_parts := array(select distinct x.value from jsonb_array_elements_text(case when jsonb_typeof(p -> 'parts') = 'array' then p -> 'parts' else '[]'::jsonb end) x where x.value in ('room', 'food', 'serv', 'bar'));
    if (p_action = 'out' or v_parts && array['food', 'bar']) and exists (select 1 from jsonb_array_elements(v_food) x where (x.value ->> 'wait')::integer > 0) then
      raise exception 'A food order from this room is waiting for your OK. Accept or cancel it in Kitchen and tables first.' using errcode = 'P0001', detail = 'food';
    end if;
    if p_action = 'bill' then
      -- What the desk ticked, as far as it is not on a bill yet.
      if cardinality(v_parts) = 0 then raise exception 'Choose what goes on this bill.' using errcode = 'P0001'; end if;
      select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb), coalesce(sum((x.value ->> 'amt')::numeric), 0), coalesce(sum((x.value ->> 'tax')::numeric), 0) into v_nights, v_sum, v_tax
        from jsonb_array_elements(public.stay_left(b)) with ordinality x where x.value ->> 'p' = any (v_parts);
      if not exists (select 1 from jsonb_array_elements(v_nights) x where (x.value ->> 'amt')::numeric <> 0) then raise exception 'There is nothing left for this bill.' using errcode = 'P0001', detail = 'price'; end if;
      if jsonb_typeof(p -> 'amt') = 'number' and (p ->> 'amt')::numeric <> v_sum then
        raise exception 'The bill has changed to %. Please look at it once more.', public.push_inr(v_sum) using errcode = 'P0001', detail = 'price';
      end if;
      if jsonb_array_length(b.bills) >= 12 then raise exception 'That is a lot of bills for one stay.' using errcode = 'P0001'; end if;
      v_a := upper(regexp_replace(coalesce(p ->> 'gst', ''), '\s', '', 'g'));
      if v_a <> '' and v_a !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$' then raise exception 'A GST number has 15 letters and digits. Please check it.' using errcode = 'P0001', detail = 'gst'; end if;
      -- Only the parts that have something on it.
      select array_agg(q.p order by array_position(array['room', 'food', 'serv', 'bar'], q.p)) into v_parts from (select distinct x.value ->> 'p' as p from jsonb_array_elements(v_nights) x) q;
      update public.stay_bookings set bill_n = b.bill_n + 1, bills = b.bills || jsonb_build_object('no', b.bill_n + 1, 'parts', to_jsonb(v_parts),
             'name', coalesce(nullif(left(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), 80), ''), b.name), 'gst', v_a, 'at', now(), 'by', v_who, 'lines', v_nights, 'total', v_sum, 'tax', v_tax) where id = b.id;
      update public.stay_bookings set seen_at = now() where id = b.id;
      perform public.stay_log(b.id, v_who, 'Bill ' || (b.bill_n + 1) || ', ' || public.push_inr(v_sum));
      return;
    end if;
    if b.bills <> '[]'::jsonb then
      -- With bills of their own: everything has to be on one, and every bill settled.
      if exists (select 1 from jsonb_array_elements(public.stay_left(b)) x where (x.value ->> 'amt')::numeric <> 0) then
        raise exception 'Something is not on a bill yet. Generate one more bill first.' using errcode = 'P0001', detail = 'left';
      end if;
      select x.value into f from jsonb_array_elements(public.stay_settle(b) -> 'bills') x where (x.value ->> 'due')::numeric <> 0 order by (x.value ->> 'no')::integer limit 1;
      if f is not null and not v_later then
        raise exception 'Bill %: % is still to %. Tap how, or choose "Pays later".', f ->> 'no', public.push_inr(abs((f ->> 'due')::numeric)), case when (f ->> 'due')::numeric > 0 then 'pay' else 'give back' end using errcode = 'P0001', detail = 'due';
      end if;
    end if;
    v_bill := public.stay_bill(b);
    v_due  := (v_bill ->> 'due')::numeric;
    v_back := (v_bill ->> 'back')::numeric;
    v_later := v_later and v_due > 0;
    if v_due > 0 and not v_later then
      if v_how is null or v_how = 'site' then raise exception 'How did they pay the last %?', public.push_inr(v_due) using errcode = 'P0001', detail = 'due'; end if;
      if jsonb_typeof(p -> 'amt') = 'number' and v_amt <> v_due then
        raise exception 'The bill has changed to %. Please look at it once more.', public.push_inr(v_due) using errcode = 'P0001', detail = 'price';
      end if;
      b.pays := b.pays || jsonb_build_object('how', v_how, 'amt', v_due, 'at', now());
    elsif v_back > 0 and v_how is not null then
      b.pays := b.pays || jsonb_build_object('how', v_how, 'amt', -v_back, 'at', now());
    end if;
    -- The food bills of the room: paid with this one, or part of what is paid later.
    for v_num in 0 .. jsonb_array_length(v_food) - 1 loop
      f := v_food -> v_num;
      if b.bills <> '[]'::jsonb and (f ->> 'amt')::numeric > 0 then
        -- It is on a bill of its own: no second order row. A table was free long ago.
        update public.dine_sessions set status = 'closed', closed_at = now(), paid_at = coalesce(paid_at, now()), paid_by = coalesce(paid_by, 'room') where id = (f ->> 'sid')::uuid and status <> 'closed';
      elsif (f ->> 'amt')::numeric <= 0 then
        update public.dine_sessions set status = 'cancelled', closed_at = now() where id = (f ->> 'sid')::uuid;
      elsif v_later then
        update public.dine_sessions set status = 'closed', closed_at = now() where id = (f ->> 'sid')::uuid and status <> 'closed';
      else
        f := f || jsonb_build_object('order', public.stay_food_paid((f ->> 'sid')::uuid, case public.stay_how(b) when 'site' then 'upi' else public.stay_how(b) end));
      end if;
      v_food := jsonb_set(v_food, array[v_num::text], f);
    end loop;
    select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) into v_food from jsonb_array_elements(v_food) with ordinality x where (x.value ->> 'amt')::numeric > 0;
    update public.stay_bookings set status = 'out', out_at = now(), pays = b.pays, food = v_food, later = v_later, leave_at = null, leave_t = null,
           said_at = null, said_amt = null, said_bill = null where id = b.id;
    delete from public.stay_nights where booking_id = b.id and night >= v_today;      -- the room can be given again tonight
    perform public.stay_dirty(b.store_slug, b.rooms);
    v_what := 'Checked out' || case when v_later then ', ' || public.push_inr(v_due) || ' to be paid later' when v_due > 0 then ', ' || public.push_inr(v_due) || ' received' else '' end;

  elsif p_action = 'unbill' then
    if b.status <> 'in' then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if not exists (select 1 from jsonb_array_elements(b.bills) x where (x.value ->> 'no')::integer = v_no) then return; end if;
    if exists (select 1 from jsonb_array_elements(b.pays) x where (x.value ->> 'bill')::integer = v_no and x.value ->> 'how' <> 'online') then
      raise exception 'Money is already taken on bill %. Take it off first, in Payments.', v_no using errcode = 'P0001';
    end if;
    -- What was paid online for it stays, and counts on the next bill.
    update public.stay_bookings set bills = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.bills) with ordinality x where (x.value ->> 'no')::integer <> v_no),
           pays = (select coalesce(jsonb_agg(case when (x.value ->> 'bill')::integer = v_no then x.value - 'bill' else x.value end order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.pays) with ordinality x),
           said_bill = case when said_bill = v_no then null else said_bill end where id = b.id;
    v_what := 'Bill ' || v_no || ' deleted';

  elsif p_action = 'askdone' then
    update public.stay_bookings set asks = (select coalesce(jsonb_agg(case when x.value ->> 'k' = p ->> 'k' and x.value -> 'done' = 'null'::jsonb then x.value || jsonb_build_object('done', now(), 'who', coalesce(nullif(x.value ->> 'who', ''), case when v_who in ('Hotel', 'Owner') then '' else v_who end)) else x.value end order by x.ordinality), '[]'::jsonb)
                                              from jsonb_array_elements(b.asks) with ordinality x) where id = b.id;
    select 'Done: ' || (x.value ->> 't') into v_what from jsonb_array_elements(b.asks) x where x.value ->> 'k' = p ->> 'k';
  elsif p_action = 'seen' then
    update public.stay_bookings set seen_at = now() where id = b.id;
    return;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;

  -- Everything is paid now: the stay is written into the orders.
  select * into b from public.stay_bookings x where x.id = p_id;
  if b.status = 'out' and (b.order_id is null or b.bills <> '[]'::jsonb) then
    if (public.stay_bill(b) ->> 'due')::numeric <= 0 then update public.stay_bookings set later = false where id = b.id; end if;
    if b.bills <> '[]'::jsonb or (public.stay_bill(b) ->> 'due')::numeric <= 0 then perform public.stay_order(b.id); end if;
  end if;
  update public.stay_bookings set seen_at = now() where id = b.id;
  perform public.stay_log(b.id, v_who, coalesce(v_what, p_action));
end;
$fn$;

create or replace function public.stay_board(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.stay_can(p_slug, p_hashed_pin, 'desk') is null then return public.dine_refused(); end if;
  perform public.stay_tidy(p_slug);
  -- A repair that is over opens the room by itself.
  delete from public.stay_rooms where store_slug = p_slug and state = 'shut' and till <= public.stay_today();
  return public.stay_board_json(p_slug);
end;
$fn$;

create or replace function public.stay_alerts(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.stay_can(p_slug, p_hashed_pin, 'desk') is null then return public.dine_refused(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'no', b.no, 'name', b.name, 'what', public.stay_what(b), 'from', b.from_d,
            'kind', case when b.src = 'page' and b.seen_at is null then 'new' else 'news' end,
            'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end, 'at', greatest(b.created_at, b.cust_at)) order by greatest(b.created_at, b.cust_at) desc), '[]'::jsonb)
            from public.stay_bookings b
           where b.store_slug = p_slug and b.status <> 'unpaid' and greatest(b.created_at, b.cust_at) > now() - interval '4 days' and b.cancelled_by is distinct from 'time'
             and ((b.src = 'page' and b.seen_at is null) or (b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at))));
end;
$fn$;

create or replace function public.stay_set(p_slug text, p_hashed_pin text, p_id uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.stay_can(p_slug, p_hashed_pin, 'desk');
begin
  if v_who is null then return public.dine_refused(); end if;
  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);
  if not exists (select 1 from public.stay_bookings x where x.id = p_id and x.store_slug = p_slug) then
    raise exception 'This booking was not found.' using errcode = 'P0002';
  end if;
  perform public.stay_do(p_id, p_action, coalesce(p, '{}'::jsonb) || jsonb_build_object('_who', case v_who ->> 'role' when 'owner' then 'Hotel' else v_who ->> 'name' end));
  return public.stay_board_json(p_slug);
end;
$fn$;

create or replace function public.stay_add(p_slug text, p_hashed_pin text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg    jsonb;
  r        jsonb;
  v_today  date := public.stay_today();
  v_from   date := public.stay_date(p ->> 'from');
  v_to     date := public.stay_date(p ->> 'to');
  v_name   text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone  text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_guests integer := public.stay_num(p, 'guests', 1, 60, 1)::integer;
  v_rate   numeric := nullif(public.stay_num(p, 'rate', 0, 500000, 0), 0);
  v_rooms  text[];
  v_base   integer;
  v_max    integer;
  v_busy   text;
  v_id     uuid;
begin
  if public.stay_can(p_slug, p_hashed_pin, 'desk') is null then return public.dine_refused(); end if;
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.stay_rules(v_cfg);
  if not (r ->> 'on')::boolean then raise exception 'Turn room bookings on first, in Hotel set-up.' using errcode = 'P0001'; end if;
  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);
  if char_length(v_name) not between 2 and 60 then raise exception 'Write the guest''s name.' using errcode = 'P0001'; end if;
  if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
  if v_from is null or v_to is null or v_to <= v_from or v_to - v_from > 200 then raise exception 'Choose the day they come and the day they leave.' using errcode = 'P0001'; end if;
  if v_from < v_today - 60 or (v_from < v_today and p -> 'in' is distinct from 'true'::jsonb) or v_to < v_today then raise exception 'That day is already over.' using errcode = 'P0001'; end if;
  select array_agg(distinct x.value) into v_rooms from jsonb_array_elements_text(case when jsonb_typeof(p -> 'rooms') = 'array' then p -> 'rooms' else '[]'::jsonb end) x;
  if v_rooms is null or cardinality(v_rooms) > 30 then raise exception 'Choose a room.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(v_rooms) x where public.stay_type(r, x) is null) then raise exception 'This room is not in your list.' using errcode = 'P0001'; end if;
  select string_agg(distinct z.room, ', ') into v_busy from public.stay_busy(p_slug, v_from, v_to, null) z where z.room = any (v_rooms);
  if v_busy is not null then raise exception 'Room % is taken on these days.', v_busy using errcode = 'P0001', detail = 'taken'; end if;
  select sum((public.stay_type(r, x) ->> 'base')::integer), sum((public.stay_type(r, x) ->> 'max')::integer) into v_base, v_max from unnest(v_rooms) x;
  if v_guests > v_max then raise exception '% can stay in this. Add a room.', public.stay_many(v_max, 'person') using errcode = 'P0001'; end if;

  insert into public.stay_bookings (store_slug, no, status, src, name, phone, city, others, guests, from_d, to_d, rooms, nights, rate, beds, bed_price, bf_price, pick_from, pick_price, gst_rate, eta, note, kyc, seen_at)
  values (p_slug, (select coalesce(max(x.no), 1000) + 1 from public.stay_bookings x where x.store_slug = p_slug), 'booked',
          case when p ->> 'src' in ('phone', 'walkin', 'mmt', 'goibibo', 'agoda', 'booking', 'other') then p ->> 'src' else 'phone' end,
          v_name, v_phone, left(btrim(coalesce(p ->> 'city', '')), 60), left(btrim(coalesce(p ->> 'others', '')), 300), v_guests, v_from, v_to, v_rooms,
          public.stay_nights_for(r, v_rooms, v_from, v_to, v_rate, null), v_rate, case when v_rate is null then greatest(0, v_guests - v_base) else 0 end, (r ->> 'bed')::numeric,
          case when r -> 'bf' <> 'null'::jsonb and ((r ->> 'bf')::numeric = 0 or p -> 'bf' = 'true'::jsonb) then (r ->> 'bf')::numeric end,
          case when p -> 'pick' = 'true'::jsonb then r -> 'pick' ->> 'from' end, case when p -> 'pick' = 'true'::jsonb then coalesce((r -> 'pick' ->> 'price')::numeric, 0) else 0 end,
          (r ->> 'gst')::numeric, left(btrim(coalesce(p ->> 'eta', '')), 30), left(btrim(coalesce(p ->> 'note', '')), 300), public.stay_kyc(p -> 'kyc'), now())
  returning id into v_id;
  perform public.stay_hold(v_id);
  if jsonb_typeof(p -> 'pay') = 'object' and public.stay_num(p -> 'pay', 'amt', 0, 10000000, 0) > 0 then
    update public.stay_bookings set pays = jsonb_build_array(jsonb_build_object('how', case when p -> 'pay' ->> 'how' in ('cash', 'upi', 'card', 'site') then p -> 'pay' ->> 'how' else 'cash' end,
           'amt', public.stay_num(p -> 'pay', 'amt', 0, 10000000, 0), 'at', now())) where id = v_id;
  end if;
  perform public.stay_log(v_id, 'Hotel', 'Added by the hotel');
  if p -> 'in' = 'true'::jsonb then
    perform public.stay_checkin(v_id, p);
    perform public.stay_log(v_id, 'Hotel', 'Checked in');
  end if;
  return public.stay_board_json(p_slug) || jsonb_build_object('added', v_id);
end;
$fn$;

create or replace function public.stay_room(p_slug text, p_hashed_pin text, p_room text, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_till date := public.stay_date(p ->> 'till');
  b      record;
  v_who  jsonb := public.stay_can(p_slug, p_hashed_pin, 'desk');
begin
  if v_who is null then return public.dine_refused(); end if;
  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);
  if p_action = 'clean' then
    perform public.stay_cleaned(p_slug, p_room, '');
  elsif p_action = 'open' then
    delete from public.stay_rooms where store_slug = p_slug and room = p_room;
  elsif p_action = 'dirty' then
    perform public.stay_dirty(p_slug, array[left(p_room, 12)]);
  elsif p_action = 'shut' then
    if v_till is not null and v_till <= public.stay_today() then raise exception 'Choose a day after today.' using errcode = 'P0001'; end if;
    select x.name, x.from_d, x.status into b from public.stay_nights n join public.stay_bookings x on x.id = n.booking_id
     where n.store_slug = p_slug and n.room = p_room and n.night >= public.stay_today() and (v_till is null or n.night < v_till) order by n.night limit 1;
    if found then
      raise exception 'Room % is booked for % (%). Change their room first.', p_room, b.name, public.stay_day(b.from_d) using errcode = 'P0001';
    end if;
    if exists (select 1 from public.stay_bookings x where x.store_slug = p_slug and x.status = 'in' and p_room = any (x.rooms)) then raise exception 'Room % has a guest.', p_room using errcode = 'P0001'; end if;
    insert into public.stay_rooms (store_slug, room, state, why, till) values (p_slug, left(p_room, 12), 'shut', left(btrim(coalesce(p ->> 'why', '')), 60), v_till)
    on conflict (store_slug, room) do update set state = 'shut', why = excluded.why, till = excluded.till, at = now();
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  return public.stay_board_json(p_slug);
end;
$fn$;

create or replace function public.stay_register(p_slug text, p_hashed_pin text, p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.stay_can(p_slug, p_hashed_pin, 'desk') is null then return public.dine_refused(); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Choose up to one year.' using errcode = 'P0001'; end if;
  return (select coalesce(jsonb_agg(public.stay_json(b, 'hotel') - 'log' order by b.in_at), '[]'::jsonb) from (
            select * from public.stay_bookings x where x.store_slug = p_slug and x.in_at is not null
               and (x.in_at at time zone 'Asia/Kolkata')::date between p_from and p_to order by x.in_at limit 5000) b);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 9. The team: housekeeping, spa, activities. One call shows, one call does.
-- -----------------------------------------------------------------------------
create or replace function public.stay_team_json(p_slug text, p_who jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb := public.stay_cfg(p_slug);
  m       jsonb := public.stay_more(v_cfg);
  v_role  text := p_who ->> 'role';
  v_all   boolean := p_who ->> 'role' in ('owner', 'desk');
  v_today date := public.stay_today();
  -- The hotel's day begins at 5 in the morning.
  v_since timestamptz := (public.stay_today()::timestamp + interval '5 hours') at time zone 'Asia/Kolkata';
  v       jsonb;
begin
  v := jsonb_build_object('now', now(), 'today', v_today, 'min', public.stay_min(), 'who', p_who - 'id', 'kind', m -> 'kind', 'rules', m,
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('name', w.name, 'role', w.role, 'sex', w.sex) order by w.created_at), '[]'::jsonb)
                from public.dine_staff w where w.store_slug = p_slug and w.active and w.role in ('house', 'spa', 'act') and (v_all or w.role = v_role)),
    'guests', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'rooms', to_jsonb(b.rooms), 'name', case when v_all then b.name else split_part(b.name, ' ', 1) end, 'guests', b.guests, 'to', b.to_d) order by b.rooms[1]), '[]'::jsonb)
                 from public.stay_bookings b where b.store_slug = p_slug and b.status = 'in'));
  if v_all or v_role = 'house' then
    v := v || jsonb_build_object('house', jsonb_build_object(
      'rooms', (select coalesce(jsonb_agg(jsonb_build_object('room', r.room, 'at', r.at, 'who', r.who, 'go', r.go_at,
                  'next', (select jsonb_build_object('name', split_part(x.name, ' ', 1), 'from', x.from_d, 'eta', x.eta) from public.stay_bookings x
                            where x.store_slug = p_slug and x.status = 'booked' and r.room = any (x.rooms) and x.to_d > v_today order by x.from_d limit 1)) order by r.at), '[]'::jsonb)
                  from public.stay_rooms r where r.store_slug = p_slug and r.state = 'dirty'),
      'asks', (select coalesce(jsonb_agg(a.value || jsonb_build_object('b', b.id, 'room', array_to_string(b.rooms, ', '), 'name', case when v_all then b.name else split_part(b.name, ' ', 1) end) order by a.value ->> 'at'), '[]'::jsonb)
                 from public.stay_bookings b, jsonb_array_elements(b.asks) a
                where b.store_slug = p_slug and b.asks <> '[]'::jsonb and (b.status = 'in' or b.out_at >= v_since)
                  and ((a.value -> 'done' = 'null'::jsonb and b.status = 'in') or (a.value ->> 'done')::timestamptz >= v_since)),
      'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'room', j.room, 't', j.t, 'who', j.who, 'at', j.at, 'go', j.go_at, 'done', j.done_at) order by j.at), '[]'::jsonb)
                 from public.stay_jobs j where j.store_slug = p_slug and (j.done_at is null or j.done_at >= v_since))));
  end if;
  if v_all or v_role in ('spa', 'act') then
    v := v || jsonb_build_object(
      'serv', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'k', s.kind, 'item', s.item, 't', s.t, 'name', case when v_all then s.name else split_part(s.name, ' ', 1) end, 'phone', case when v_all then s.phone else '' end,
                  'room', s.room, 'b', s.booking_id, 'n', s.n, 'price', s.price, 'd', s.day, 's', s.start, 'mins', s.mins, 'who', s.who, 'st', s.st, 'why', s.why, 'by', s.by, 'how', s.how) order by s.day, s.start, s.created_at), '[]'::jsonb)
                 from public.stay_services s where s.store_slug = p_slug and s.day between v_today and v_today + 30 and (s.st <> 'no' or s.day = v_today) and (v_all or s.kind = v_role)),
      'stops', (select coalesce(jsonb_agg(jsonb_build_object('item', x.item, 'd', x.day, 'why', x.why)), '[]'::jsonb) from public.stay_stops x where x.store_slug = p_slug and x.day >= v_today));
  end if;
  if v_role = 'owner' then
    -- What each part of the place earns today.
    v := v || jsonb_build_object('earn', jsonb_build_object(
      'room', (select coalesce(sum((n.value ->> 2)::numeric), 0) from public.stay_bookings b, jsonb_array_elements(b.nights) n where b.store_slug = p_slug and b.status = 'in' and n.value ->> 1 = v_today::text),
      'food', (select coalesce(sum((i.value ->> 'price')::numeric * (i.value ->> 'qty')::integer) filter (where i.value -> 'bar' is distinct from 'true'::jsonb), 0)
                 from public.dine_rounds r, jsonb_array_elements(r.items) i where r.store_slug = p_slug and r.created_at >= v_since and r.status in ('new', 'cooking', 'ready', 'served')),
      'bar',  (select coalesce(sum((i.value ->> 'price')::numeric * (i.value ->> 'qty')::integer) filter (where i.value -> 'bar' = 'true'::jsonb), 0)
                 from public.dine_rounds r, jsonb_array_elements(r.items) i where r.store_slug = p_slug and r.created_at >= v_since and r.status in ('new', 'cooking', 'ready', 'served')),
      'spa',  (select coalesce(sum(s.price * s.n), 0) from public.stay_services s where s.store_slug = p_slug and s.kind = 'spa' and s.day = v_today and s.st <> 'no'),
      'act',  (select coalesce(sum(s.price * s.n), 0) from public.stay_services s where s.store_slug = p_slug and s.kind = 'act' and s.day = v_today and s.st <> 'no'),
      'house', (select coalesce(sum((a.value ->> 'amt')::numeric), 0) from public.stay_bookings b, jsonb_array_elements(b.asks) a
                 where b.store_slug = p_slug and b.asks <> '[]'::jsonb and (a.value ->> 'at')::timestamptz >= v_since and coalesce((a.value ->> 'amt')::numeric, 0) > 0)));
  end if;
  return v;
end;
$fn$;

create or replace function public.stay_team(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.stay_can(p_slug, p_hashed_pin, 'team');
begin
  if v_who is null then return public.dine_refused(); end if;
  return public.stay_team_json(p_slug, v_who);
end;
$fn$;

-- Housekeeping: give, start, back, done, no, add. what: clean | ask | job.
create or replace function public.stay_house_do(p_slug text, p_who jsonb, p_action text, p jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_what text := p ->> 'what';
  v_room text := left(coalesce(p ->> 'room', ''), 12);
  v_name text := left(btrim(coalesce(p ->> 'who', '')), 20);
  v_me   text := case when p_who ->> 'role' = 'house' then p_who ->> 'name' else '' end;
  v_t    text := left(btrim(regexp_replace(coalesce(p ->> 't', ''), '\s+', ' ', 'g')), 80);
  b      public.stay_bookings%rowtype;
  a      jsonb;
  i      jsonb;
  m      jsonb;
begin
  if p_action = 'add' then
    m := public.stay_more(public.stay_cfg(p_slug));
    i := public.stay_item_of(jsonb_build_object('items', m -> 'house'), p ->> 'item');
    if i is not null then v_t := i ->> 't'; end if;
    if char_length(v_t) < 2 then raise exception 'Write what has to be done.' using errcode = 'P0001'; end if;
    select * into b from public.stay_bookings x where x.store_slug = p_slug and x.status = 'in' and v_room = any (x.rooms) for update;
    if found then
      -- A guest is in this room: it is theirs, and on their bill when it costs something.
      if jsonb_array_length(b.asks) >= 200 then raise exception 'That is a lot for one stay.' using errcode = 'P0001'; end if;
      update public.stay_bookings set asks = b.asks || jsonb_build_object('k', (select coalesce(max((x.value ->> 'k')::integer), 0) + 1 from jsonb_array_elements(b.asks) x), 't', v_t, 'at', now(), 'done', null,
             'by', p_who ->> 'name', 'who', v_name, 'amt', coalesce((i ->> 'price')::numeric, 0), 'g', m -> 'gst') where id = b.id;
      perform public.stay_log(b.id, p_who ->> 'name', v_t || case when coalesce((i ->> 'price')::numeric, 0) > 0 then ', ' || public.push_inr((i ->> 'price')::numeric) else '' end);
    else
      if (select count(*) from public.stay_jobs j where j.store_slug = p_slug and j.done_at is null) >= 200 then raise exception 'There is a lot to do already.' using errcode = 'P0001'; end if;
      insert into public.stay_jobs (store_slug, room, t, who) values (p_slug, v_room, v_t, v_name);
    end if;
    return;
  end if;

  if v_what = 'clean' then
    perform 1 from public.stay_rooms r where r.store_slug = p_slug and r.room = v_room and r.state = 'dirty' for update;
    if not found then return; end if;       -- somebody else was faster
    if p_action = 'give' then update public.stay_rooms set who = v_name where store_slug = p_slug and room = v_room;
    elsif p_action = 'start' then update public.stay_rooms set who = coalesce(nullif(who, ''), v_me), go_at = now() where store_slug = p_slug and room = v_room;
    elsif p_action = 'back' then update public.stay_rooms set go_at = null where store_slug = p_slug and room = v_room;
    elsif p_action = 'done' then perform public.stay_cleaned(p_slug, v_room, v_me);
    else raise exception 'Unknown action.' using errcode = '22023'; end if;
  elsif v_what = 'job' then
    if coalesce(p ->> 'id', '') !~ '^[0-9a-f-]{36}$' then return; end if;
    if p_action = 'no' then delete from public.stay_jobs where id = (p ->> 'id')::uuid and store_slug = p_slug and done_at is null; return; end if;
    if p_action not in ('give', 'start', 'back', 'done') then raise exception 'Unknown action.' using errcode = '22023'; end if;
    update public.stay_jobs set who = case when p_action = 'give' then v_name when p_action in ('start', 'done') then coalesce(nullif(who, ''), v_me) else who end,
           go_at = case p_action when 'start' then now() when 'back' then null else go_at end, done_at = case when p_action = 'done' then now() else done_at end
     where id = (p ->> 'id')::uuid and store_slug = p_slug and done_at is null;
  elsif v_what = 'ask' then
    if coalesce(p ->> 'b', '') !~ '^[0-9a-f-]{36}$' then return; end if;
    select * into b from public.stay_bookings x where x.id = (p ->> 'b')::uuid and x.store_slug = p_slug and x.status = 'in' for update;
    if not found then return; end if;
    select x.value into a from jsonb_array_elements(b.asks) x where x.value ->> 'k' = p ->> 'k' and x.value -> 'done' = 'null'::jsonb;
    if a is null then return; end if;
    if p_action = 'no' then
      if public.stay_on_bill(b, 'a' || (a ->> 'k')) is not null then raise exception 'This is already on bill %. Delete that bill first.', public.stay_on_bill(b, 'a' || (a ->> 'k')) using errcode = 'P0001'; end if;
      update public.stay_bookings set asks = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.asks) with ordinality x where x.value ->> 'k' <> a ->> 'k') where id = b.id;
      perform public.stay_log(b.id, p_who ->> 'name', 'Not done: ' || (a ->> 't'));
      return;
    end if;
    a := a || case p_action when 'give'  then jsonb_build_object('who', v_name)
                            when 'start' then jsonb_build_object('go', now(), 'who', coalesce(nullif(a ->> 'who', ''), v_me))
                            when 'back'  then jsonb_build_object('go', null)
                            when 'done'  then jsonb_build_object('done', now(), 'who', coalesce(nullif(a ->> 'who', ''), v_me)) end;
    if a is null then raise exception 'Unknown action.' using errcode = '22023'; end if;
    update public.stay_bookings set asks = (select jsonb_agg(case when x.value ->> 'k' = a ->> 'k' then a else x.value end order by x.ordinality) from jsonb_array_elements(b.asks) with ordinality x) where id = b.id;
    if p_action = 'done' then perform public.stay_log(b.id, p_who ->> 'name', 'Done: ' || (a ->> 't')); end if;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
end;
$fn$;

create or replace function public.stay_team_do(p_slug text, p_hashed_pin text, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_part  text := split_part(coalesce(p_action, ''), '.', 1);       -- house | spa | act
  v_act   text := split_part(coalesce(p_action, ''), '.', 2);
  v_who   jsonb;
  v_id    uuid;
  s       public.stay_services%rowtype;
  b       public.stay_bookings%rowtype;
  v_what  text;
  v_day   date := public.stay_date(p ->> 'day');
  v_order uuid := gen_random_uuid();
begin
  if v_part not in ('house', 'spa', 'act') then raise exception 'Unknown action.' using errcode = '22023'; end if;
  v_who := public.stay_can(p_slug, p_hashed_pin, v_part);
  if v_who is null then return public.dine_refused(); end if;
  p := coalesce(p, '{}'::jsonb);
  perform public.stay_lock(p_slug);
  if coalesce(p ->> 'id', '') ~ '^[0-9a-f-]{36}$' then v_id := (p ->> 'id')::uuid; end if;

  if v_part = 'house' then
    perform public.stay_house_do(p_slug, v_who, v_act, p);
  elsif v_act = 'book' then
    v_id := case when coalesce(p ->> 'b', '') ~ '^[0-9a-f-]{36}$' then (p ->> 'b')::uuid end;
    v_what := public.stay_service_add(p_slug, v_id, v_part, p, v_who ->> 'name');
    if v_id is not null then perform public.stay_log(v_id, v_who ->> 'name', 'Booked: ' || v_what); end if;
  elsif v_part = 'act' and v_act = 'stop' then
    if v_day is null or v_day < public.stay_today() then raise exception 'Choose the day.' using errcode = 'P0001'; end if;
    insert into public.stay_stops (store_slug, item, day, why) values (p_slug, left(coalesce(p ->> 'item', ''), 40), v_day, left(btrim(coalesce(p ->> 'why', '')), 60))
    on conflict (store_slug, item, day) do update set why = excluded.why;
    -- Everybody who waits for it: taken off their bill, and told on their page.
    for s in select * from public.stay_services x where x.store_slug = p_slug and x.kind = 'act' and x.item = p ->> 'item' and x.day = v_day and x.st = 'ok' loop
      update public.stay_services set st = 'no', why = coalesce(nullif(left(btrim(coalesce(p ->> 'why', '')), 60), ''), 'Stopped'), done_at = now() where id = s.id;
      if s.booking_id is not null then perform public.stay_log(s.booking_id, v_who ->> 'name', s.t || ' is off that day' || coalesce(', ' || nullif(btrim(p ->> 'why'), ''), '')); end if;
    end loop;
  elsif v_part = 'act' and v_act = 'open' then
    delete from public.stay_stops where store_slug = p_slug and item = p ->> 'item' and day = v_day;
  else
    select * into s from public.stay_services x where x.id = v_id and x.store_slug = p_slug and x.kind = v_part for update;
    if not found then raise exception 'This was not found.' using errcode = 'P0002'; end if;
    if s.booking_id is not null then select * into b from public.stay_bookings x where x.id = s.booking_id for update; end if;
    if v_act = 'done' then
      if s.st = 'no' then raise exception 'This was cancelled.' using errcode = 'P0001'; end if;
      update public.stay_services set st = 'done', done_at = now() where id = s.id;
    elsif v_act = 'undone' then
      if s.st <> 'done' or s.order_id is not null then return public.stay_team_json(p_slug, v_who); end if;
      update public.stay_services set st = 'ok', done_at = null where id = s.id;
    elsif v_act = 'no' then
      if s.st = 'no' then return public.stay_team_json(p_slug, v_who); end if;
      if s.order_id is not null then raise exception 'This is already paid.' using errcode = 'P0001'; end if;
      if b.id is not null and b.status <> 'in' then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
      if b.id is not null and public.stay_on_bill(b, 's' || s.id) is not null then raise exception 'This is already on bill %. Delete that bill first.', public.stay_on_bill(b, 's' || s.id) using errcode = 'P0001'; end if;
      update public.stay_services set st = 'no', why = nullif(left(btrim(coalesce(p ->> 'why', '')), 60), ''), done_at = now() where id = s.id;
      if b.id is not null then perform public.stay_log(b.id, v_who ->> 'name', 'Cancelled: ' || s.t || ', ' || public.stay_day(s.day) || ' ' || public.stay_tm(s.start)); end if;
    elsif v_act = 'paid' then
      -- Somebody who does not stay here pays at the counter: an order row of its own.
      if s.booking_id is not null or s.st = 'no' or s.order_id is not null or s.price <= 0 then return public.stay_team_json(p_slug, v_who); end if;
      if coalesce(p ->> 'how', '') not in ('cash', 'upi', 'card') then raise exception 'Paid by: cash, UPI or card.' using errcode = '22023'; end if;
      if not public.store_plan_paused(public.stay_cfg(p_slug)) then
        insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode, payment_method, notes, items, item_count, subtotal, tax, shipping, packaging, cod_fee, total, status)
        values (v_order, p_slug, s.name, s.phone, case s.kind when 'spa' then 'Spa' else 'Activities' end || ' ' || chr(183) || ' Hotel stay', '', 'cash', s.t, '[]'::jsonb, s.n, 0, 0, 0, 0, 0, 0, 'new');
        update public.orders set status = 'delivered', items = jsonb_build_array(jsonb_build_object('productId', 'stay-' || s.item, 'name', s.t, 'price', s.price, 'qty', s.n)),
               tax = round(s.price * s.n - s.price * s.n / (1 + s.gst_rate / 100), 2), subtotal = s.price * s.n - round(s.price * s.n - s.price * s.n / (1 + s.gst_rate / 100), 2), total = s.price * s.n where id = v_order;
        update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = 'seller' where id = v_order and paid is not true;
        update public.orders set payment_method = p ->> 'how' where id = v_order;
      end if;
      update public.stay_services set st = 'done', done_at = coalesce(done_at, now()), how = p ->> 'how', order_id = v_order where id = s.id;
    else
      raise exception 'Unknown action.' using errcode = '22023';
    end if;
  end if;
  return public.stay_team_json(p_slug, v_who);
end;
$fn$;

-- A room is clean again: off the list, and into what was done today.
create or replace function public.stay_cleaned(p_slug text, p_room text, p_who text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare r record;
begin
  delete from public.stay_rooms where store_slug = p_slug and room = p_room and state = 'dirty' returning * into r;
  if r.room is not null then
    insert into public.stay_jobs (store_slug, room, t, who, at, go_at, done_at) values (p_slug, p_room, 'Room cleaned', coalesce(nullif(r.who, ''), p_who, ''), r.at, r.go_at, now());
  end if;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 10. A table's bill on a room
-- -----------------------------------------------------------------------------
-- The guests who stay here, for the waiter to choose from.
create or replace function public.stay_guests(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.stay_can(p_slug, p_hashed_pin, 'waiter') is null then return public.dine_refused(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'rooms', to_jsonb(b.rooms), 'name', split_part(b.name, ' ', 1)) order by b.rooms[1]), '[]'::jsonb)
            from public.stay_bookings b where b.store_slug = p_slug and b.status = 'in');
end;
$fn$;

-- p_booking: the stay; null takes the bill back from the room.
create or replace function public.stay_table_bill(p_slug text, p_hashed_pin text, p_session_id uuid, p_booking uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.stay_can(p_slug, p_hashed_pin, 'waiter');
  s     record;
  b     public.stay_bookings%rowtype;
begin
  if v_who is null then return public.dine_refused(); end if;
  perform public.stay_lock(p_slug);
  select x.*, t.label, t.kind into s from public.dine_sessions x join public.dine_tables t on t.id = x.table_id where x.id = p_session_id and x.store_slug = p_slug for update of x;
  if not found then raise exception 'table bill not found' using errcode = 'P0002'; end if;
  if p_booking is null then
    if s.stay_id is null then return public.dine_view(p_slug, v_who); end if;
    select * into b from public.stay_bookings x where x.id = s.stay_id for update;
    if b.status <> 'in' then raise exception 'This guest has checked out.' using errcode = 'P0001'; end if;
    if exists (select 1 from jsonb_array_elements(b.bills) x, jsonb_array_elements(x.value -> 'lines') l where l.value ->> 'key' like 'f:' || s.id || ':%') then
      raise exception 'It is already on a bill of room %. Delete that bill first.', b.rooms[1] using errcode = 'P0001';
    end if;
    if s.status <> 'paid' or exists (select 1 from public.dine_sessions x where x.table_id = s.table_id and x.id <> s.id and x.status in ('open', 'paid')) then
      raise exception 'Other guests sit at this table now.' using errcode = 'P0001';
    end if;
    update public.dine_sessions set status = 'open', stay_id = null, paid_at = null, paid_by = null where id = s.id;
    perform public.stay_log(b.id, v_who ->> 'name', 'Table ' || s.label || ' taken off this bill');
    return public.dine_view(p_slug, v_who);
  end if;
  if s.status not in ('open', 'left') then raise exception 'This table is already cleared.' using errcode = 'P0001'; end if;
  if s.kind = 'room' then raise exception 'Food of a room is on its bill already.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.dine_rounds r where r.session_id = s.id and r.status = 'held') then
    raise exception 'An order at this table is waiting for your OK. Accept or cancel it first.' using errcode = 'P0001';
  end if;
  if (public.dine_totals(s.id) ->> 'subtotal')::numeric <= 0 then raise exception 'Nothing to bill yet.' using errcode = 'P0001'; end if;
  select * into b from public.stay_bookings x where x.id = p_booking and x.store_slug = p_slug for update;
  if not found or b.status <> 'in' then raise exception 'This guest is not in a room now.' using errcode = 'P0001'; end if;
  -- For the table it is settled: the kitchen goes on cooking, the bill cannot change.
  update public.dine_sessions set stay_id = b.id, paid_by = 'room', paid_at = now(), status = case s.status when 'left' then 'closed' else 'paid' end,
         closed_at = case s.status when 'left' then now() else closed_at end where id = s.id;
  if s.status = 'open' then update public.dine_tables set bill_asked_at = null, waiter_called_at = null, waiter_coming_at = null where id = s.table_id; end if;
  perform public.stay_log(b.id, v_who ->> 'name', 'Table ' || s.label || ', ' || public.push_inr((public.dine_totals(s.id) ->> 'total')::numeric) || ', put on this bill');
  perform public.dine_note(p_slug, v_who ->> 'name', 'Put on the bill of room ' || b.rooms[1], 'Table ' || s.label, null, (public.dine_totals(s.id) ->> 'total')::numeric);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 11. Paying online: only the edge function "booking-pay" (service role)
-- -----------------------------------------------------------------------------
create or replace function public.stay_pay_info(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  b      public.stay_bookings%rowtype;
  v_kind text;
  v_amt  numeric := 0;
begin
  select * into b from public.stay_bookings x where x.token = p_token;
  if not found then return null; end if;
  if b.status = 'unpaid' and b.hold_until > now() then
    v_kind := 'advance'; v_amt := b.adv_due;
  elsif b.status in ('booked', 'in', 'out') then
    -- With bills: what is open on them. Else everything that is open.
    if b.bills <> '[]'::jsonb then select coalesce(sum(greatest(0, (x.value ->> 'due')::numeric)), 0) into v_amt from jsonb_array_elements(public.stay_settle(b) -> 'bills') x; end if;
    if v_amt <= 0 then v_amt := (public.stay_bill(b) ->> 'due')::numeric; end if;
    if v_amt > 0 then v_kind := 'bill'; end if;
  end if;
  return jsonb_build_object('id', b.id, 'slug', b.store_slug, 'no', b.no, 'kind', v_kind, 'amount', v_amt, 'rz_order', b.rz_order, 'rz_kind', b.rz_kind);
end;
$fn$;

create or replace function public.stay_paid_online(p_id uuid, p_kind text, p_amount numeric, p_ref text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b       public.stay_bookings%rowtype;
  v_what  text;
  v_title text;
  x       jsonb;
  v_rest  numeric := p_amount;
  v_new   jsonb := '[]'::jsonb;
begin
  select * into b from public.stay_bookings x where x.id = p_id;
  if not found or coalesce(p_ref, '') = '' or coalesce(p_amount, 0) <= 0 then return jsonb_build_object('ok', false); end if;
  perform public.stay_lock(b.store_slug);
  select * into b from public.stay_bookings x where x.id = p_id for update;
  if exists (select 1 from jsonb_array_elements(b.pays) x where x.value ->> 'ref' = p_ref) then return jsonb_build_object('ok', true, 'again', true); end if;
  -- With bills: on each of them what is open, in their order; the rest counts for the stay.
  if b.bills <> '[]'::jsonb then
    for x in select q.value from jsonb_array_elements(public.stay_settle(b) -> 'bills') q where (q.value ->> 'due')::numeric > 0 loop
      exit when v_rest <= 0;
      v_new := v_new || jsonb_build_object('how', 'online', 'amt', least(v_rest, (x ->> 'due')::numeric), 'at', now(), 'ref', p_ref, 'bill', x -> 'no');
      v_rest := v_rest - least(v_rest, (x ->> 'due')::numeric);
    end loop;
  end if;
  if v_rest > 0 then v_new := v_new || jsonb_build_object('how', 'online', 'amt', v_rest, 'at', now(), 'ref', p_ref); end if;
  update public.stay_bookings set pays = b.pays || v_new, rz_order = null, rz_kind = null where id = b.id returning * into b;
  v_title := split_part(b.name, ' ', 1) || ' paid ' || public.push_inr(p_amount);
  v_what := public.push_inr(p_amount) || ' paid online';

  if b.status = 'unpaid' or (b.status = 'cancelled' and b.cancelled_by = 'time') then
    -- The room was kept while they paid. When that time ran out and somebody else
    -- took it, the hotel has to know: give another room, or the money back.
    perform public.stay_tidy(b.store_slug);
    if exists (select 1 from public.stay_busy(b.store_slug, b.from_d, b.to_d, b.id) z where z.room = any (b.rooms)) then
      update public.stay_bookings set status = 'cancelled', cancelled_by = 'time', cancelled_at = coalesce(cancelled_at, now()), hold_until = null, why = 'Paid too late, the room was taken',
             cust_at = now(), cust_what = 'Paid ' || public.push_inr(p_amount) || ' too late, the room was taken. Give it back, or call them.' where id = b.id;
      v_title := 'Paid too late: ' || split_part(b.name, ' ', 1);
      v_what := v_what || ', but the room was taken meanwhile';
    else
      update public.stay_bookings set status = 'booked', hold_until = null, cancelled_by = null, cancelled_at = null, why = null where id = b.id;
      perform public.stay_hold(b.id);
      v_title := 'New booking ' || chr(183) || ' ' || public.stay_day(b.from_d);
    end if;
  else
    update public.stay_bookings set cust_at = now(), cust_what = left(v_title || ' online' || case when (public.stay_bill(b) ->> 'back')::numeric > 0 then ', more than the bill. Please give back ' || public.push_inr((public.stay_bill(b) ->> 'back')::numeric) else '' end, 120) where id = b.id;
    if b.status = 'out' and (b.bills <> '[]'::jsonb or (public.stay_bill(b) ->> 'due')::numeric <= 0) then
      if (public.stay_bill(b) ->> 'due')::numeric <= 0 then update public.stay_bookings set later = false where id = b.id; end if;
      perform public.stay_order(b.id);
    end if;
  end if;
  perform public.stay_log(b.id, 'Guest', v_what);
  perform public.stay_say(b.store_slug, v_title, split_part(b.name, ' ', 1) || ', ' || public.stay_what(b) || ', ' || public.stay_many(b.to_d - b.from_d, 'night') || ', ' || public.push_inr(p_amount) || ' paid', 'stay-' || b.id || '-' || right(p_ref, 6));
  return jsonb_build_object('ok', true);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 12. Who may call what
-- -----------------------------------------------------------------------------
do $grants$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'stay\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.name in ('stay_shop', 'stay_book', 'stay_booking', 'stay_change', 'stay_board', 'stay_alerts', 'stay_set', 'stay_add', 'stay_room', 'stay_register', 'stay_cards',
                  'stay_free', 'stay_staff', 'stay_team', 'stay_team_do', 'stay_guests', 'stay_table_bill') then
      execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    elsif f.name in ('stay_pay_info', 'stay_pay_started', 'stay_paid_online') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end
$grants$;

commit;
