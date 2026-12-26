-- =============================================================================
--  Bookings for service businesses, part 2: "they ask for a price"  --  FORWARD
--  2026-12-26. Run ONCE in the Supabase SQL editor, then service-quotes-verify.sql.
--  Safe to run again. Undo: service-quotes-ROLLBACK.sql.
--
--  Needs service-bookings-forward.sql (part 1), which is live. Part 1 must not be
--  run again after this file.
--
--   1. A third way to start: config.booking.mode = 'quote' (decorators, caterers,
--      photographers). The customer asks for a price for a date, the shop answers
--      with a list of items, the customer says yes and the date is locked. One
--      team does one event a day (svc_left).
--   2. The same questions work in the other two ways, for a service without a
--      fixed price.
--   3. The customer's page is /quote/<token>: the price, yes, ask for a change.
--      A yes becomes a normal booking, so the work, extra work, bill, payment
--      and review stay as they are.
--   4. A discount on a booking, an advance paid directly to the shop, photos (of
--      the problem, before, after), and two ready lists: items for a price and
--      extra work with prices. The lists stay private: customers see only names.
--
--  The replaced functions are the live ones with only these changes in them; the
--  preflight below stops if a live one is different.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
declare
  f     record;
  v_md5 text;
begin
  for f in
    select * from (values
      ('public.svc_rules(jsonb)',                                                        '40ec5e1343d0dcf244b0f3a78615536d', 'f94b92e959661017d7776ea452127413'),
      ('public.svc_grid(text,jsonb,text[],integer,uuid,date,integer,uuid)',              'ba38983f565a63730c9a3ab77abcfd3c', '29998f065ffb5b3b0b02182f84db0f16'),
      ('public.svc_json(svc_bookings,text)',                                             '3f724b8a0eadd093b8453f3808994a98', 'f10d392987b5981ce7eb7aa31965b6e0'),
      ('public.svc_what(svc_bookings)',                                                  'f638a1b0255a3ff9d897be8571a1f98a', '4164f5406c07006c4c4a8e5011985479'),
      ('public.svc_bill(uuid,text,text)',                                                'cc741d18ce46df905b3488142cc8bb6a', '7c35e8f25c54181a10cea2a73884ad4c'),
      ('public.svc_shop(text)',                                                          '134907376cc66dda84a562088f7a8af4', 'e095f092f6fcb39cb1f35799bcbf51ae'),
      ('public.svc_book(text,jsonb)',                                                    '6fae8e1d5044058cfbedcca73afb6c52', 'f5390e7b4dc3954395f5ab51239d926a'),
      ('public.svc_booking(uuid)',                                                       '59208fedb16a9ba57f44d83fa1310a0e', '8901c44a7cc80119bc1cf61defd74566'),
      ('public.svc_change(uuid,text,jsonb)',                                             '4d6d244f5a8b6f2939062fcf9abc503e', 'ce0ec8083e0cf017263ad9211d7e8b2e'),
      ('public.svc_do(uuid,text,jsonb,text,uuid)',                                       '8680c5d9f89e67707f8c2247a2880f09', '8281b9c2271e6e8f18cb6f61778e5a2e'),
      ('public.svc_board_json(text)',                                                    '8e45739f1a844ee693aa41ebd5b06cd4', '9d320cd388a8a6768270b52fe3d33890'),
      ('public.svc_alerts(text,text)',                                                   '1cf0555e58cd82bf4e4a94c1d0430983', '97b3971ca8fd7f3dd9ff7f3d68c43f76'),
      ('public.svc_due(text,text)',                                                      '9d242ab0ab5f00be3c7992ee1cd372cf', 'ac3b0c129cef791512e87dac0fcb79e9'),
      ('public.svc_work(text)',                                                          'a01cd3c469193a88532f84530b472ef0', '16c5795baf68672dfa32edd678f85ba1'),
      ('public.svc_pay_info(uuid)',                                                      '8b8380ec00cdc665729ef618d7f9d1d9', 'edc412cb9638539c56ec53171989532d'),
      ('public.svc_paid_online(uuid,text,numeric,text)',                                 'eeb4e145275d5c249711f5a26ecd160f', '15a4267980b547c65e84c495a797cff3'),
      ('public.svc_work_set(text,uuid,text,jsonb)',                                      '26858f969a1c525324cd063cd99e8af2', 'c87aefee6d6239fa9d469c998a945f8a'),
      ('public.svc_team_save(text,text,text,jsonb)',                                     'fadfc3a33e26746e9de4968624c5c0ea', '86544a90f939721c247963770f45dd25')
    ) v(sig, old_md5, new_md5)
  loop
    select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure(f.sig);
    if v_md5 is null or v_md5 not in (f.old_md5, f.new_md5) then
      raise exception 'preflight: % is not the reviewed version (md5 %) -- nothing changed', f.sig, v_md5;
    end if;
  end loop;
  if to_regclass('storage.buckets') is null then
    raise exception 'preflight: storage is missing -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
alter table public.svc_bookings add column if not exists title       text        not null default '';   -- a booking made from a price: the service asked for
alter table public.svc_bookings add column if not exists disc        numeric     not null default 0;
alter table public.svc_bookings add column if not exists photos      jsonb       not null default '[]'::jsonb;  -- [{u, by, k, at}]
alter table public.svc_bookings add column if not exists quote_id    uuid;
alter table public.svc_bookings add column if not exists adv_how     text;
alter table public.svc_bookings add column if not exists adv_said_at timestamptz;
alter table public.svc_bookings drop constraint if exists svc_bookings_mode;
alter table public.svc_bookings add  constraint svc_bookings_mode check (mode in ('visit', 'shop', 'quote'));
alter table public.svc_bookings drop constraint if exists svc_bookings_disc;
alter table public.svc_bookings add  constraint svc_bookings_disc check (disc >= 0);

create table if not exists public.svc_quotes (
  id           uuid        primary key default gen_random_uuid(),
  store_slug   text        not null references public.stores(slug) on delete cascade,
  no           integer     not null,
  token        uuid        not null default gen_random_uuid(),
  status       text        not null default 'ask',
  src          text        not null default 'page',
  name         text        not null,
  phone        text        not null default '',
  area         text        not null default '',
  service_id   text,
  service      text        not null,
  day          date,
  m            integer,                               -- the start, minutes after midnight (not for whole days)
  mins         integer,
  guests       integer,
  wants        jsonb       not null default '[]'::jsonb,
  budget       text        not null default '',
  note         text        not null default '',
  photos       jsonb       not null default '[]'::jsonb,
  items        jsonb       not null default '[]'::jsonb,  -- [{name, price}]
  disc         numeric     not null default 0,
  adv          numeric     not null default 0,
  valid_until  timestamptz,
  sent_at      timestamptz,
  seen_at      timestamptz,                           -- the customer opened the price
  nudged_at    timestamptz,
  wa_at        timestamptz,                           -- the price went out by itself on WhatsApp
  change       text,                                  -- what the customer wants changed
  why          text,
  booking_id   uuid        references public.svc_bookings(id) on delete set null,
  yes_at       timestamptz,
  cust_at      timestamptz,
  cust_what    text,
  shop_seen_at timestamptz,
  ip_h         text,
  created_at   timestamptz not null default now(),
  constraint svc_quotes_status check (status in ('ask', 'sent', 'yes', 'no')),
  constraint svc_quotes_src    check (src in ('page', 'owner')),
  constraint svc_quotes_money  check (disc >= 0 and adv >= 0),
  constraint svc_quotes_mins   check (mins is null or mins between 15 and 4800),
  constraint svc_quotes_no_uq  unique (store_slug, no)
);
create unique index if not exists svc_quotes_token_uq on public.svc_quotes (token);
create index if not exists svc_quotes_slug_idx on public.svc_quotes (store_slug, created_at desc);
create index if not exists svc_quotes_phone_idx on public.svc_quotes (store_slug, phone);

-- The shop's ready lists. Not in the shop's public settings: they hold prices.
create table if not exists public.svc_lists (
  store_slug text        primary key references public.stores(slug) on delete cascade,
  picks      jsonb       not null default '[]'::jsonb,   -- [{name, price, ask}]  ask: customers may choose it
  extras     jsonb       not null default '[]'::jsonb,   -- [{name, price}]
  updated_at timestamptz not null default now()
);

alter table public.svc_quotes enable row level security;
alter table public.svc_lists  enable row level security;
revoke all on public.svc_quotes, public.svc_lists from public, anon, authenticated;

-- Photos of a job. Only the edge function "booking-photo" writes here, after it
-- checked the link. A file is read by its long random name; no policy lists them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-photos', 'booking-photos', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Small helpers
-- -----------------------------------------------------------------------------
-- What the job costs after the discount.
create or replace function public.svc_sum(b public.svc_bookings)
returns numeric language sql immutable set search_path = public, pg_temp
as $fn$ select greatest(0, public.svc_total(b.lines, b.extras) - b.disc); $fn$;

-- "Sandeep More" -> "Sandeep", but "Ganesh's team" stays whole.
create or replace function public.svc_first(p text)
returns text language sql immutable set search_path = public, pg_temp
as $fn$ select case when btrim(p) ~* '\yteam$' then btrim(p) else split_part(btrim(p), ' ', 1) end; $fn$;

create or replace function public.svc_quote_sum(q public.svc_quotes)
returns numeric language sql immutable set search_path = public, pg_temp
as $fn$ select greatest(0, coalesce((select sum((x.value ->> 'price')::numeric) from jsonb_array_elements(q.items) x), 0) - q.disc); $fn$;

-- A list of {name, price} from a browser, cleaned. ask is kept when p_ask.
create or replace function public.svc_items(p jsonb, p_max integer, p_ask boolean)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  x       jsonb;
  v_name  text;
  v_price numeric;
  v_out   jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p) > p_max then raise exception 'Up to % lines, please.', p_max using errcode = 'P0001'; end if;
  for x in select e.value from jsonb_array_elements(p) e loop
    v_name  := btrim(regexp_replace(coalesce(x ->> 'name', ''), '\s+', ' ', 'g'));
    v_price := case when jsonb_typeof(x -> 'price') = 'number' then round((x ->> 'price')::numeric, 2) end;
    if char_length(v_name) not between 2 and 80 then raise exception 'Every line needs a name.' using errcode = 'P0001'; end if;
    if v_price is null or v_price < 0 or v_price > 5000000 then raise exception 'Write a price for %.', v_name using errcode = 'P0001'; end if;
    v_out := v_out || (jsonb_build_object('name', v_name, 'price', v_price) || case when p_ask then jsonb_build_object('ask', x -> 'ask' is distinct from 'false'::jsonb) else '{}'::jsonb end);
  end loop;
  return v_out;
end;
$fn$;

-- An alert on the owner's phone that opens one tab of the dashboard.
create or replace function public.svc_tell(p_slug text, p_tab text, p_title text, p_body text, p_tag text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.push_enqueue(p_slug, 'owner', null, 'order', p_title, p_body, '/' || p_slug || '/manage?tab=' || p_tab, p_tag, '{}'::jsonb);
exception when others then
  raise warning 'svc_tell: %', sqlerrm;      -- an alert must never stop a request
end;
$fn$;

create or replace function public.svc_rules(p_cfg jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  b       jsonb := case when jsonb_typeof(p_cfg -> 'booking') = 'object' then p_cfg -> 'booking' else '{}'::jsonb end;
  v_open  integer := public.svc_int(b, 'open', 0, 1410, 600);
  v_close integer := public.svc_int(b, 'close', 30, 1440, 1200);
  v_off   jsonb;
  v_mode  text := case when p_cfg ->> 'businessType' = 'service' and b ->> 'mode' in ('visit', 'shop', 'quote') then b ->> 'mode' end;
begin
  if v_close <= v_open then v_open := 600; v_close := 1200; end if;
  select coalesce(jsonb_agg(distinct (x.value)::text::integer), '[]'::jsonb) into v_off
    from jsonb_array_elements(case when jsonb_typeof(b -> 'off') = 'array' then b -> 'off' else '[]'::jsonb end) x
   where x.value::text ~ '^[0-6]$';
  return jsonb_build_object(
    'mode', v_mode, 'open', v_open, 'close', v_close, 'off', v_off,
    'gap', case when v_mode = 'quote' then 0 else public.svc_int(b, 'gap', 0, 120, case when v_mode = 'visit' then 30 else 0 end) end,
    'adv', public.svc_int(b, 'adv', 0, 5000, 0),
    'auto', coalesce(b -> 'auto' = 'true'::jsonb, false),
    'change', public.svc_int(b, 'change', 0, 72, 3),
    'ahead', case when v_mode = 'quote' then public.svc_int(b, 'ahead', 30, 365, 180) else public.svc_int(b, 'ahead', 1, 60, 30) end,
    'valid', public.svc_int(b, 'valid', 1, 60, 7),
    'event', coalesce(v_mode = 'quote' and b ->> 'kind' is distinct from 'work', false));
end;
$fn$;

create or replace function public.svc_grid(p_slug text, p_rules jsonb, p_ids text[], p_mins integer, p_worker uuid, p_from date, p_days integer, p_skip uuid)
returns table (d date, m integer, free bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  with r as (
    select (p_rules ->> 'open')::integer as open, (p_rules ->> 'close')::integer as close, (p_rules ->> 'gap')::integer as gap,
           case when p_rules ->> 'mode' = 'visit' then 60 else 30 end as lead, (now() at time zone 'Asia/Kolkata')::date as today
  ), slots as (
    select x.d, g.m, (x.d + make_interval(mins => g.m)) at time zone 'Asia/Kolkata' as t
      from r, lateral (select p_from + i as d from generate_series(0, p_days - 1) i) x,
           lateral generate_series(r.open, r.close - 15, 30) g(m)
     where p_rules ->> 'mode' <> 'quote' and not (p_rules -> 'off') @> to_jsonb(extract(dow from x.d)::integer)
       and x.d between r.today and r.today + (p_rules ->> 'ahead')::integer
       and (g.m + p_mins <= r.close or g.m = r.open)
       and (x.d + make_interval(mins => g.m)) at time zone 'Asia/Kolkata' >= now() + make_interval(mins => r.lead)
  ), team as (
    select w.id, w.off_dates from public.svc_team w
     where w.store_slug = p_slug and w.active and (p_worker is null or w.id = p_worker)
       and (w.skills is null or not exists (select 1 from unnest(p_ids) i where not w.skills ? i))
  ), busy as materialized (
    select * from r, lateral public.svc_busy(p_slug, p_from::timestamptz, (p_from + p_days)::timestamptz, r.gap, p_skip)
  )
  select s.d, s.m, count(t.id) filter (where not s.d = any (t.off_dates)
           and not exists (select 1 from busy b where b.worker_id = t.id and b.a < s.t + make_interval(mins => p_mins) and b.z > s.t))
    from slots s left join team t on true
   group by s.d, s.m;
$fn$;

-- How many teams are free on each day. A team does one event a day: any booking
-- or break on a day takes it. 0 on closed days, today and past days, and after
-- the last day that can be booked.
create or replace function public.svc_left(p_slug text, p_rules jsonb, p_from date, p_days integer, p_ids text[], p_skip uuid)
returns table (d date, n integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  with days as (
    select p_from + i as d, (now() at time zone 'Asia/Kolkata')::date as today from generate_series(0, p_days - 1) i
  ), team as (
    select w.id, w.off_dates from public.svc_team w
     where w.store_slug = p_slug and w.active and (w.skills is null or not exists (select 1 from unnest(p_ids) i where not w.skills ? i))
  ), taken as materialized (
    select distinct b.worker_id, g.g::date as d
      from public.svc_bookings b,
           lateral generate_series((b.start_at at time zone 'Asia/Kolkata')::date::timestamp, ((b.start_at + make_interval(mins => b.mins - 1)) at time zone 'Asia/Kolkata')::date::timestamp, interval '1 day') g
     where b.store_slug = p_slug and b.id is distinct from p_skip
       and b.start_at > (p_from - 5)::timestamptz and b.start_at < (p_from + p_days + 1)::timestamptz
       and (b.status in ('new', 'confirmed', 'going', 'working') or (b.status = 'unpaid' and b.hold_until > now()))
    union
    select k.worker_id, (k.start_at at time zone 'Asia/Kolkata')::date
      from public.svc_breaks k where k.store_slug = p_slug and k.start_at > (p_from - 1)::timestamptz and k.start_at < (p_from + p_days + 1)::timestamptz
  ), loose as (
    select t.d, count(*) as n from taken t where t.worker_id is null group by t.d
  )
  select y.d, case when y.d <= y.today or y.d > y.today + (p_rules ->> 'ahead')::integer or (p_rules -> 'off') @> to_jsonb(extract(dow from y.d)::integer) then 0
                   else greatest(0, (select count(*) from team t where not y.d = any (t.off_dates) and not exists (select 1 from taken k where k.worker_id = t.id and k.d = y.d))
                                    - coalesce((select l.n from loose l where l.d = y.d), 0)) end::integer
    from days y;
$fn$;

-- For the customer's calendar: {from, left: [teams free, day by day]}.
create or replace function public.svc_days(p_slug text, p_from date default null, p_days integer default 70, p_service text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  r       jsonb;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from  date := greatest(coalesce(p_from, v_today), v_today);
  v_days  integer := greatest(1, least(coalesce(p_days, 70), 400));
begin
  select public.svc_rules(s.config) into r from public.stores s where s.slug = p_slug;
  if r is null or r ->> 'mode' is null then return null; end if;
  return jsonb_build_object('from', v_from, 'left', (
    select coalesce(jsonb_agg(l.n order by l.d), '[]'::jsonb)
      from public.svc_left(p_slug, r, v_from, v_days, case when p_service is null then '{}'::text[] else array[p_service] end, null) l));
end;
$fn$;

create or replace function public.svc_json(b public.svc_bookings, p_for text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
      'no', b.no, 'st', case when b.status = 'unpaid' and b.hold_until <= now() then 'expired' else b.status end,
      'mode', b.mode, 'name', b.name, 'addr', b.address, 'note', b.note,
      'lines', b.lines, 'start', b.start_at, 'mins', b.mins, 'total', public.svc_sum(b), 'disc', b.disc, 'title', b.title, 'photos', b.photos,
      'extras', case when p_for = 'customer' then (select coalesce(jsonb_agg(x.value), '[]'::jsonb) from jsonb_array_elements(b.extras) x where x.value -> 'ok' is distinct from 'false'::jsonb) else b.extras end,
      'advDue', case when b.adv_paid > 0 or b.status in ('done', 'cancelled') then 0 else b.adv_due end, 'advPaid', b.adv_paid, 'advHow', b.adv_how, 'advSaid', b.adv_said_at, 'advBack', b.adv_back_at,
      'toPay', case when b.paid_at is not null or b.status = 'cancelled' then 0 else greatest(0, public.svc_sum(b) - b.adv_paid) end,
      'paidAt', b.paid_at, 'how', b.paid_how, 'said', b.said_at, 'saidHow', b.said_how, 'doneAt', b.done_at, 'stars', b.stars,
      'why', b.why, 'by', b.cancelled_by, 'hold', b.hold_until, 'asked', b.asked_worker,
      'worker', (select jsonb_build_object('id', w.id, 'name', w.name, 'job', w.job) from public.svc_team w where w.id = b.worker_id))
    || case when p_for = 'customer' then jsonb_build_object('phone', b.phone, 'rzWait', b.rz_order is not null)
            when p_for = 'worker' then jsonb_build_object('id', b.id, 'phone', b.phone)
            else jsonb_build_object('id', b.id, 'phone', b.phone, 'token', b.token, 'src', b.src, 'log', b.log, 'at', b.created_at,
                   'quote', b.quote_id, 'cashWith', b.cash_with, 'cashGot', b.cash_got_at, 'rzWait', b.rz_order is not null,
                   'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end) end;
$fn$;

create or replace function public.svc_what(b public.svc_bookings)
returns text language sql immutable set search_path = public, pg_temp
as $fn$
  select case when b.title <> '' then b.title else coalesce(b.lines -> 0 ->> 'name', 'Booking') || case when jsonb_array_length(b.lines) > 1 then ' +' || (jsonb_array_length(b.lines) - 1) || ' more' else '' end end;
$fn$;

create or replace function public.svc_bill(p_id uuid, p_how text, p_ref text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b       public.svc_bookings%rowtype;
  v_items jsonb;
  v_total numeric;
  v_full  numeric;
  v_id    uuid := gen_random_uuid();
begin
  select * into b from public.svc_bookings x where x.id = p_id for update;
  if b.order_id is not null then return; end if;
  v_full  := public.svc_total(b.lines, b.extras);
  v_total := public.svc_sum(b);
  if v_total <= 0 or b.src = 'old' then return; end if;
  -- A shop whose plan ended long ago takes no new order rows; the job itself is
  -- still marked paid.
  if exists (select 1 from public.stores s where s.slug = b.store_slug and public.store_plan_paused(s.config)) then return; end if;
  select jsonb_agg(jsonb_build_object('name', q.name, 'price', q.price, 'qty', 1) || case when q.id is null then '{}'::jsonb else jsonb_build_object('productId', q.id) end order by q.n)
    into v_items
    from (select x.value ->> 'name' as name, (x.value ->> 'price')::numeric as price, x.value ->> 'id' as id, x.ordinality as n
            from jsonb_array_elements(b.lines) with ordinality x
          union all
          select x.value ->> 'name', (x.value ->> 'price')::numeric, null, 100 + x.ordinality
            from jsonb_array_elements(b.extras) with ordinality x where x.value -> 'ok' = 'true'::jsonb) q;
  -- In steps, because the order alerts read each change: a row that starts at
  -- zero is not announced as a new order, and an online payment is announced
  -- once as "Payment received".
  insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode, payment_method, notes, items, item_count,
                             subtotal, tax, shipping, packaging, cod_fee, total, status)
  values (v_id, b.store_slug, b.name, b.phone, case when b.mode = 'visit' then left(b.address, 400) else 'At the shop' end, '', 'cash',
          'Booking ' || b.no, '[]'::jsonb, jsonb_array_length(v_items), 0, 0, 0, 0, 0, 0, 'new');
  update public.orders set status = 'delivered', items = v_items, subtotal = v_full, total = v_total where id = v_id;
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when p_how = 'online' then 'razorpay' else 'seller' end,
                           payment_ref = p_ref where id = v_id and paid is not true;
  update public.orders set payment_method = p_how where id = v_id;
  update public.svc_bookings set order_id = v_id where id = p_id;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. A price: how it looks to the customer and to the shop
-- -----------------------------------------------------------------------------
-- st: ask, sent, late (the price is too old), paying, yes, off (the booking was
-- cancelled later), no. The customer never sees a price that is being written.
create or replace function public.svc_quote_json(q public.svc_quotes, p_for text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('no', q.no, 'name', q.name, 'area', q.area, 'service', q.service, 'serviceId', q.service_id, 'd', q.day, 'm', q.m, 'mins', q.mins,
           'guests', q.guests, 'wants', q.wants, 'budget', q.budget, 'note', q.note, 'photos', q.photos, 'change', q.change, 'phone', q.phone,
           'st', case when q.status = 'yes' and b.status = 'cancelled' then 'off'
                      when q.status = 'sent' and b.status = 'unpaid' and b.hold_until > now() then 'paying'
                      when q.status = 'sent' and q.valid_until < now() then 'late' else q.status end,
           'booking', case when b.id is not null and (b.status <> 'unpaid' or b.hold_until > now()) then b.token end, 'hold', case when b.status = 'unpaid' and b.hold_until > now() then b.hold_until end, 'at', q.created_at, 'sentAt', q.sent_at, 'validUntil', q.valid_until)
      || case when p_for = 'shop' or q.status <> 'ask' then jsonb_build_object('items', q.items, 'disc', q.disc, 'adv', q.adv, 'total', public.svc_quote_sum(q)) else '{}'::jsonb end
      || case when p_for = 'shop' then jsonb_build_object('id', q.id, 'token', q.token, 'src', q.src, 'why', q.why, 'seenAt', q.seen_at, 'nudgedAt', q.nudged_at, 'waAt', q.wa_at, 'bookingId', b.id,
                'news', case when q.cust_at is not null and (q.shop_seen_at is null or q.shop_seen_at < q.cust_at) then q.cust_what end) else '{}'::jsonb end
    from (select 1) one left join public.svc_bookings b on b.id = q.booking_id;
$fn$;

-- The customer asks. p: service (id), d, guests, wants [names], budget, name,
-- phone, area, note.
create or replace function public.svc_ask(p_slug text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb;
  r       jsonb;
  s       jsonb;
  v_name  text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_area  text := btrim(regexp_replace(coalesce(p ->> 'area', ''), '\s+', ' ', 'g'));
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_day   date;
  v_wants jsonb;
  v_ip    text;
  q       public.svc_quotes%rowtype;
begin
  select x.config into v_cfg from public.stores x where x.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if v_cfg is null or r ->> 'mode' is null or coalesce(v_cfg ->> 'adminStatus', '') in ('paused', 'deleted') or public.store_plan_paused(v_cfg) then
    raise exception 'This shop is not taking requests right now.' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Please write your name.' using errcode = 'P0001'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Please write a 10-digit mobile number.' using errcode = 'P0001'; end if;
  if r ->> 'mode' <> 'shop' and char_length(v_area) not between 3 and 200 then
    raise exception '%', case when r ->> 'mode' = 'quote' then 'Please write the place: the hall, or home and area.' else 'Please write your area.' end using errcode = 'P0001';
  end if;
  select e.value into s from jsonb_array_elements(case when jsonb_typeof(v_cfg -> 'products') = 'array' then v_cfg -> 'products' else '[]'::jsonb end) e
   where e.value ->> 'id' = p ->> 'service' limit 1;
  if s is null or s -> 'inStock' = 'false'::jsonb then raise exception 'This service is not offered now. Please choose again.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'd', '') is not null then
    v_day := (public.svc_at(p ->> 'd', 0) at time zone 'Asia/Kolkata')::date;
    if v_day < v_today or v_day > v_today + 400 then raise exception 'Please choose another date.' using errcode = 'P0001'; end if;
  elsif r ->> 'mode' = 'quote' then
    raise exception 'Please choose a date.' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(left(x.value, 80)), '[]'::jsonb) into v_wants
    from (select e.value from jsonb_array_elements_text(case when jsonb_typeof(p -> 'wants') = 'array' then p -> 'wants' else '[]'::jsonb end) e limit 20) x;
  begin
    v_ip := md5('svc' || nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''));
  exception when others then v_ip := null;
  end;

  perform public.svc_lock(p_slug);
  select * into q from public.svc_quotes x
   where x.store_slug = p_slug and x.phone = v_phone and x.service_id = p ->> 'service' and x.day is not distinct from v_day and x.status = 'ask'
     and x.created_at > now() - interval '10 minutes' limit 1;
  if found then return public.svc_quote_json(q, 'customer') || jsonb_build_object('token', q.token); end if;
  if (select count(*) from public.svc_quotes x where x.store_slug = p_slug and x.phone = v_phone and x.status = 'ask') >= 3 then
    raise exception 'The shop already has 3 requests from you. Please wait for the price, or call them.' using errcode = 'P0001';
  end if;
  if v_ip is not null and (select count(*) from public.svc_quotes x where x.ip_h = v_ip and x.created_at > now() - interval '1 hour') >= 6 then
    raise exception 'Too many requests from here. Please try again in an hour, or call the shop.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.svc_quotes x where x.store_slug = p_slug and x.src = 'page' and x.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'The shop has many requests right now. Please call them.' using errcode = 'P0001';
  end if;
  if r ->> 'mode' = 'quote' and coalesce((select l.n from public.svc_left(p_slug, r, v_day, 1, array[p ->> 'service'], null) l), 0) <= 0 then
    raise exception 'That date was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
  end if;
  insert into public.svc_quotes (store_slug, no, name, phone, area, service_id, service, day, guests, wants, budget, note, ip_h, m, mins)
  values (p_slug, (select coalesce(max(x.no), 0) + 1 from public.svc_quotes x where x.store_slug = p_slug), v_name, v_phone, v_area,
          p ->> 'service', left(coalesce(s ->> 'name', 'Service'), 80), v_day,
          case when jsonb_typeof(p -> 'guests') = 'number' then public.svc_int(p, 'guests', 1, 100000, 0) end,
          v_wants, left(btrim(coalesce(p ->> 'budget', '')), 40), left(btrim(coalesce(p ->> 'note', '')), 500), v_ip,
          case when r ->> 'mode' <> 'quote' then (r ->> 'open')::integer end, case when r ->> 'mode' <> 'quote' then public.svc_int(s, 'mins', 15, 600, 120) end)
  returning * into q;
  perform public.svc_tell(p_slug, 'quotes', split_part(v_name, ' ', 1) || ' asked for a price',
    q.service || case when v_day is null then '' else ', ' || trim(to_char(v_day, 'Dy')) || ' ' || to_char(v_day, 'FMDD Mon') end, 'svc-q-' || q.id);
  return public.svc_quote_json(q, 'customer') || jsonb_build_object('token', q.token);
end;
$fn$;

-- The customer opens the page of their request. p_peek: the shop's page only
-- asks how far it is, which does not count as having read the price.
create or replace function public.svc_quote(p_token uuid, p_peek boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  q     public.svc_quotes%rowtype;
  v_cfg jsonb;
begin
  select * into q from public.svc_quotes x where x.token = p_token;
  if not found then return null; end if;
  select s.config into v_cfg from public.stores s where s.slug = q.store_slug;
  if coalesce(v_cfg ->> 'adminStatus', '') = 'deleted' then return null; end if;
  if q.status = 'sent' and q.seen_at is null and not coalesce(p_peek, false) then
    update public.svc_quotes set seen_at = now() where id = q.id returning * into q;
  end if;
  return public.svc_quote_json(q, 'customer') || jsonb_build_object('shop', public.svc_shop_json(q.store_slug));
end;
$fn$;

-- A yes: the price becomes a booking that keeps the date. When the customer has
-- an advance to pay online, the date is kept for 30 minutes and locked by the
-- payment (svc_paid_online). Called under svc_lock, with q read for update.
create or replace function public.svc_quote_book(p_id uuid, p_by text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  q        public.svc_quotes%rowtype;
  b        public.svc_bookings%rowtype;
  v_cfg    jsonb;
  r        jsonb;
  v_ids    text[];
  v_start  timestamptz;
  v_mins   integer;
  v_worker uuid;
  v_lines  jsonb;
  v_hold   boolean;
begin
  select * into q from public.svc_quotes x where x.id = p_id for update;
  select s.config into v_cfg from public.stores s where s.slug = q.store_slug;
  r := public.svc_rules(v_cfg);
  if r ->> 'mode' is null then raise exception 'This shop is not taking bookings right now.' using errcode = 'P0001'; end if;
  if q.day is null then raise exception 'Choose the date first.' using errcode = 'P0001'; end if;
  if public.svc_quote_sum(q) <= 0 then raise exception 'Write the price first.' using errcode = 'P0001'; end if;
  if q.booking_id is not null then
    select * into b from public.svc_bookings x where x.id = q.booking_id for update;
    if found and b.status not in ('unpaid', 'cancelled') then return b.id; end if;
  end if;
  if r ->> 'mode' = 'quote' then
    v_start := public.svc_at(q.day::text, (r ->> 'open')::integer);
    v_mins  := least((r ->> 'close')::integer - (r ->> 'open')::integer, 1440);
  else
    v_start := public.svc_at(q.day::text, coalesce(q.m, (r ->> 'open')::integer));
    v_mins  := coalesce(q.mins, 120);
  end if;
  if q.day < (now() at time zone 'Asia/Kolkata')::date or (p_by = 'customer' and v_start < now()) then
    raise exception '%', case when p_by = 'customer' then 'This date is over. Please ask for a new date.' else 'This date is over. Choose a new date first.' end using errcode = 'P0001';
  end if;
  v_ids := case when q.service_id is null then '{}'::text[] else array[q.service_id] end;
  v_worker := public.svc_pick(q.store_slug, v_ids, v_start, v_mins, case when p_by = 'customer' then (r ->> 'gap')::integer else 0 end, null, b.id);
  if v_worker is null then
    raise exception '%', case when p_by = 'customer' then 'Sorry, this date was just taken. Please ask for a change of date.' else 'Nobody is free on this date. Choose another date first.' end using errcode = 'P0001', detail = 'taken';
  end if;
  -- The first line carries the service, for reviews and the next reminder.
  select jsonb_agg((x.value - 'ask') || jsonb_build_object('pk', 'f', 'mins', case when x.ordinality = 1 then v_mins else 0 end)
                   || case when x.ordinality = 1 and q.service_id is not null then jsonb_build_object('id', q.service_id) else '{}'::jsonb end order by x.ordinality)
    into v_lines from jsonb_array_elements(q.items) with ordinality x;
  v_hold := p_by = 'customer' and q.adv > 0 and exists (select 1 from public.store_payment_accounts a where a.store_slug = q.store_slug and a.status = 'connected');
  if b.status = 'unpaid' then
    update public.svc_bookings set lines = v_lines, disc = q.disc, adv_due = q.adv, start_at = v_start, mins = v_mins, worker_id = v_worker, mode = r ->> 'mode',
           status = case when v_hold then 'unpaid' else 'confirmed' end, hold_until = case when v_hold then greatest(hold_until, now() + interval '30 minutes') end,
           confirmed_at = case when v_hold then null else now() end where id = b.id returning * into b;
  else
    insert into public.svc_bookings (store_slug, no, mode, status, hold_until, src, name, phone, address, note, title, lines, disc, start_at, mins, worker_id, adv_due, quote_id, photos, confirmed_at, seen_at)
    values (q.store_slug, (select coalesce(max(x.no), 100) + 1 from public.svc_bookings x where x.store_slug = q.store_slug), r ->> 'mode',
            case when v_hold then 'unpaid' else 'confirmed' end, case when v_hold then now() + interval '30 minutes' end,
            case when p_by = 'customer' then 'page' else 'owner' end, q.name, q.phone, q.area, left(q.note, 300), q.service, v_lines, q.disc, v_start, v_mins, v_worker, q.adv, q.id, q.photos,
            case when not v_hold then now() end, case when p_by <> 'customer' then now() end)
    returning * into b;
  end if;
  perform public.svc_log(b.id, case when p_by = 'customer' then 'Customer' else 'Shop' end, 'Said yes to the price of ' || public.push_inr(public.svc_quote_sum(q)));
  update public.svc_quotes set booking_id = b.id, status = case when v_hold then status else 'yes' end, yes_at = case when v_hold then yes_at else now() end where id = q.id;
  return b.id;
end;
$fn$;

-- The customer: yes, or change (what should be different).
create or replace function public.svc_quote_answer(p_token uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  q      public.svc_quotes%rowtype;
  v_who  text;
  v_what text;
  v_id   uuid;
  v_text text := btrim(regexp_replace(coalesce(p ->> 'text', ''), '\s+', ' ', 'g'));
begin
  select * into q from public.svc_quotes x where x.token = p_token;
  if not found then raise exception 'This link is not right.' using errcode = 'P0002'; end if;
  perform public.svc_lock(q.store_slug);
  select * into q from public.svc_quotes x where x.token = p_token for update;
  v_who := split_part(q.name, ' ', 1);
  if p_action = 'yes' then
    if q.status = 'yes' then return public.svc_quote(p_token); end if;
    if q.status <> 'sent' then raise exception 'The shop is making a new price. Please wait a little.' using errcode = 'P0001'; end if;
    if q.valid_until < now() then raise exception 'This price is too old. Please ask for it again.' using errcode = 'P0001'; end if;
    -- What the customer read must be what they say yes to.
    if jsonb_typeof(p -> 'total') = 'number' and (p ->> 'total')::numeric <> public.svc_quote_sum(q) then
      raise exception 'The price has changed. Please read it again.' using errcode = 'P0001', detail = 'changed';
    end if;
    v_id := public.svc_quote_book(q.id, 'customer');
    if exists (select 1 from public.svc_bookings b where b.id = v_id and b.status = 'unpaid') then return public.svc_quote(p_token); end if;
    v_what := v_who || ' said yes to ' || public.push_inr(public.svc_quote_sum(q));
  elsif p_action = 'change' then
    if q.status not in ('sent', 'ask') then raise exception 'This price can no longer be changed here. Please call the shop.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.svc_bookings b where b.id = q.booking_id and b.status = 'unpaid' and b.hold_until > now()) then
      update public.svc_bookings set hold_until = now() where id = q.booking_id;      -- the date is free again
    end if;
    if char_length(v_text) not between 3 and 300 then raise exception 'Please write what should be different.' using errcode = 'P0001'; end if;
    update public.svc_quotes set status = 'ask', change = v_text where id = q.id;
    v_what := v_who || ' asked for a change';
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  update public.svc_quotes set cust_at = now(), cust_what = v_what where id = q.id;
  perform public.svc_tell(q.store_slug, case when p_action = 'yes' then 'bookings' else 'quotes' end, v_what,
    q.service || case when q.day is null then '' else ', ' || trim(to_char(q.day, 'Dy')) || ' ' || to_char(q.day, 'FMDD Mon') end, 'svc-q-' || p_action || '-' || q.id);
  return public.svc_quote(p_token);
end;
$fn$;

create or replace function public.svc_shop(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb;
  r       jsonb;
  v_short integer;
  v_next  record;
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if v_cfg is null or r ->> 'mode' is null then return null; end if;
  select coalesce(min(public.svc_int(p.value, 'mins', 15, 600, 60)), 60) into v_short
    from jsonb_array_elements(case when jsonb_typeof(v_cfg -> 'products') = 'array' then v_cfg -> 'products' else '[]'::jsonb end) p
   where public.svc_pk(p.value) <> 'q' and p.value -> 'inStock' is distinct from 'false'::jsonb;
  select g.d, g.m into v_next
    from public.svc_grid(p_slug, r, '{}', v_short, null, (now() at time zone 'Asia/Kolkata')::date, 14, null) g
   where g.free > 0 order by g.d, g.m limit 1;
  return jsonb_build_object('rules', r,
    'days', case when r ->> 'mode' = 'quote' then public.svc_days(p_slug, null, 70, null) end,
    'wants', (select coalesce(jsonb_agg(x.value ->> 'name' order by x.ordinality), '[]'::jsonb) from public.svc_lists l, jsonb_array_elements(l.picks) with ordinality x
               where l.store_slug = p_slug and x.value -> 'ask' is distinct from 'false'::jsonb),
    'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected'),
    'next', case when v_next.d is null then null else jsonb_build_object('d', v_next.d, 'm', v_next.m) end,
    'team', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'job', w.job, 'skills', w.skills) order by w.created_at, w.id), '[]'::jsonb)
               from public.svc_team w where w.store_slug = p_slug and w.active));
end;
$fn$;

create or replace function public.svc_book(p_slug text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg    jsonb;
  r        jsonb;
  v_lines  jsonb;
  v_mins   integer;
  v_start  timestamptz;
  v_name   text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone  text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_addr   text := btrim(coalesce(p ->> 'addr', ''));
  v_ask    uuid;
  v_worker uuid;
  v_adv    numeric := 0;
  v_ip     text;
  b        public.svc_bookings%rowtype;
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if v_cfg is null or r ->> 'mode' is null or coalesce(v_cfg ->> 'adminStatus', '') in ('paused', 'deleted') or public.store_plan_paused(v_cfg) then
    raise exception 'This shop is not taking bookings right now.' using errcode = 'P0001';
  end if;
  if r ->> 'mode' = 'quote' then raise exception 'Please ask for a price first.' using errcode = 'P0001'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Please write your name.' using errcode = 'P0001'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Please write a 10-digit mobile number.' using errcode = 'P0001'; end if;
  if r ->> 'mode' = 'visit' and char_length(v_addr) not between 8 and 300 then
    raise exception 'Please write your full address: house, building and area.' using errcode = 'P0001';
  end if;
  if coalesce(p ->> 'worker', '') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then v_ask := (p ->> 'worker')::uuid; end if;
  v_lines := public.svc_lines(v_cfg, p -> 'ids');
  v_mins  := public.svc_mins(v_lines);
  v_start := public.svc_at(p ->> 'd', case when jsonb_typeof(p -> 'm') = 'number' then (p ->> 'm')::numeric::integer end);
  begin
    v_ip := md5('svc' || nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''));
  exception when others then v_ip := null;
  end;

  perform public.svc_lock(p_slug);
  -- The same tap twice gives the same booking.
  select * into b from public.svc_bookings x
   where x.store_slug = p_slug and x.phone = v_phone and x.start_at = v_start and x.lines = v_lines and x.status in ('unpaid', 'new', 'confirmed')
     and x.created_at > now() - interval '10 minutes' and (x.status <> 'unpaid' or x.hold_until > now()) limit 1;
  if found then return public.svc_json(b, 'customer') || jsonb_build_object('token', b.token); end if;
  if (select count(*) from public.svc_bookings x where x.store_slug = p_slug and x.phone = v_phone and x.start_at > now() and x.status in ('new', 'confirmed')) >= 3 then
    raise exception 'You already have 3 bookings here. Please call the shop for more.' using errcode = 'P0001';
  end if;
  if v_ip is not null and (select count(*) from public.svc_bookings x where x.ip_h = v_ip and x.created_at > now() - interval '1 hour') >= 6 then
    raise exception 'Too many bookings from here. Please try again in an hour, or call the shop.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.svc_bookings x where x.store_slug = p_slug and x.src = 'page' and x.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'The shop has many bookings right now. Please call them.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.svc_grid(p_slug, r, public.svc_ids(v_lines), v_mins, v_ask, (p ->> 'd')::date, 1, null) g
                  where g.m = (p ->> 'm')::numeric::integer and g.free > 0) then
    raise exception 'That time was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
  end if;
  v_worker := public.svc_pick(p_slug, public.svc_ids(v_lines), v_start, v_mins, (r ->> 'gap')::integer, v_ask, null);
  if v_worker is null then
    raise exception 'That time was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
  end if;
  -- An advance only when the shop can take it online.
  if (r ->> 'adv')::numeric > 0 and exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected') then
    v_adv := least((r ->> 'adv')::numeric, public.svc_total(v_lines, '[]'::jsonb));
  end if;
  insert into public.svc_bookings (store_slug, no, mode, status, hold_until, name, phone, address, note, lines, start_at, mins, worker_id, asked_worker, adv_due, ip_h, confirmed_at)
  values (p_slug, (select coalesce(max(x.no), 100) + 1 from public.svc_bookings x where x.store_slug = p_slug), r ->> 'mode',
          case when v_adv > 0 then 'unpaid' when (r ->> 'auto')::boolean then 'confirmed' else 'new' end,
          case when v_adv > 0 then now() + interval '15 minutes' end,
          v_name, v_phone, case when r ->> 'mode' = 'visit' then v_addr else '' end, left(btrim(coalesce(p ->> 'note', '')), 300), v_lines, v_start, v_mins,
          v_worker, v_ask is not null, v_adv, v_ip, case when v_adv = 0 and (r ->> 'auto')::boolean then now() end)
  returning * into b;
  perform public.svc_log(b.id, 'Customer', 'Booked on your page');
  if v_adv = 0 then
    perform public.svc_say(p_slug, 'New booking ' || chr(183) || ' ' || public.svc_when(v_start), split_part(v_name, ' ', 1) || ', ' || public.svc_what(b), 'svc-' || b.id);
  end if;
  return public.svc_json(b, 'customer') || jsonb_build_object('token', b.token);
end;
$fn$;

create or replace function public.svc_booking(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.svc_json(b, 'customer') || jsonb_build_object('shop', public.svc_shop_json(b.store_slug),
           'canChange', b.status in ('new', 'confirmed') and now() < b.start_at - make_interval(hours => (public.svc_rules(s.config) ->> 'change')::integer),
           'canMove', b.mode <> 'quote',
           'canPhoto', b.status in ('new', 'confirmed', 'going', 'working') and (select count(*) from jsonb_array_elements(b.photos) x where x.value ->> 'by' = 'customer') < 4,
           'quote', (select q.token from public.svc_quotes q where q.id = b.quote_id),
           'canReview', b.order_id is not null and b.stars is null and b.phone <> '')
    from public.svc_bookings b join public.stores s on s.slug = b.store_slug
   where b.token = p_token and coalesce(s.config ->> 'adminStatus', '') <> 'deleted';
$fn$;

create or replace function public.svc_change(p_token uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b        public.svc_bookings%rowtype;
  r        jsonb;
  v_who    text;
  v_start  timestamptz;
  v_worker uuid;
  v_x      jsonb;
  v_raw    text;
  v_stars  integer;
  v_what   text;
begin
  select * into b from public.svc_bookings x where x.token = p_token;
  if not found then raise exception 'This booking link is not right.' using errcode = 'P0002'; end if;
  perform public.svc_lock(b.store_slug);
  select * into b from public.svc_bookings x where x.token = p_token for update;
  select public.svc_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
  v_who := split_part(b.name, ' ', 1);

  if p_action in ('move', 'cancel') then
    if b.status not in ('new', 'confirmed') then raise exception 'This booking can no longer be changed here. Please call the shop.' using errcode = 'P0001'; end if;
    if now() >= b.start_at - make_interval(hours => (r ->> 'change')::integer) then
      raise exception 'It is too close to your time to change it here. Please call the shop.' using errcode = 'P0001';
    end if;
  end if;

  if p_action = 'cancel' then
    update public.svc_bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'customer', why = nullif(left(btrim(coalesce(p ->> 'why', '')), 120), '') where id = b.id;
    v_what := v_who || ' cancelled';
  elsif p_action = 'move' then
    if r ->> 'mode' is null or b.mode = 'quote' then raise exception 'Please call the shop to change your time.' using errcode = 'P0001'; end if;
    v_start := public.svc_at(p ->> 'd', case when jsonb_typeof(p -> 'm') = 'number' then (p ->> 'm')::numeric::integer end);
    if v_start = b.start_at then return public.svc_booking(p_token); end if;
    if not exists (select 1 from public.svc_grid(b.store_slug, r, public.svc_ids(b.lines), b.mins, case when b.asked_worker then b.worker_id end, (p ->> 'd')::date, 1, b.id) g
                    where g.m = (p ->> 'm')::numeric::integer and g.free > 0) then
      raise exception 'That time was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
    end if;
    v_worker := coalesce(public.svc_pick(b.store_slug, public.svc_ids(b.lines), v_start, b.mins, (r ->> 'gap')::integer, b.worker_id, b.id),
                         case when not b.asked_worker then public.svc_pick(b.store_slug, public.svc_ids(b.lines), v_start, b.mins, (r ->> 'gap')::integer, null, b.id) end);
    if v_worker is null then raise exception 'That time was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken'; end if;
    update public.svc_bookings set start_at = v_start, worker_id = v_worker where id = b.id;
    v_what := v_who || ' moved to ' || public.svc_when(v_start);
  elsif p_action = 'extra' then
    if b.status not in ('confirmed', 'going', 'working') then raise exception 'This work is already finished.' using errcode = 'P0001'; end if;
    select x.value into v_x from jsonb_array_elements(b.extras) x where x.value ->> 'k' = p ->> 'k' and x.value -> 'ok' = 'null'::jsonb;
    if v_x is null then raise exception 'This was already answered.' using errcode = 'P0001'; end if;
    update public.svc_bookings set extras = (
        select jsonb_agg(case when x.value ->> 'k' = p ->> 'k' then x.value || jsonb_build_object('ok', p -> 'yes' = 'true'::jsonb) else x.value end order by x.ordinality)
          from jsonb_array_elements(b.extras) with ordinality x) where id = b.id;
    v_what := v_who || case when p -> 'yes' = 'true'::jsonb then ' said yes to ' else ' said no to ' end || (v_x ->> 'name');
  elsif p_action = 'said' then
    if b.status <> 'done' or b.paid_at is not null then raise exception 'There is nothing to pay now.' using errcode = 'P0001'; end if;
    if b.said_at is not null then return public.svc_booking(p_token); end if;
    update public.svc_bookings set said_at = now(), said_how = case when p ->> 'how' = 'upi' then 'upi' else 'cash' end where id = b.id;
    v_what := v_who || ' says it is paid ' || case when p ->> 'how' = 'upi' then 'by UPI' else 'in cash' end;
  elsif p_action = 'saidadv' then
    if b.status not in ('new', 'confirmed', 'going', 'working') or b.adv_due <= 0 or b.adv_paid > 0 then raise exception 'There is no advance to pay now.' using errcode = 'P0001'; end if;
    if b.adv_said_at is not null then return public.svc_booking(p_token); end if;
    update public.svc_bookings set adv_said_at = now() where id = b.id;
    v_what := v_who || ' says the advance of ' || public.push_inr(b.adv_due) || ' is paid';
  elsif p_action = 'review' then
    v_stars := public.svc_int(p, 'stars', 0, 5, 0);
    if v_stars < 1 then raise exception 'Please choose 1 to 5 stars.' using errcode = 'P0001'; end if;
    if b.order_id is null or b.stars is not null then raise exception 'This booking cannot be reviewed now.' using errcode = 'P0001'; end if;
    -- The same verified review as every PocketLink order: a link of its own,
    -- used at once.
    v_raw := encode(extensions.gen_random_bytes(24), 'hex');
    update public.review_invites set revoked_at = now() where order_id = b.order_id and revoked_at is null;
    insert into public.review_invites (token_hash, store_slug, order_id, customer_key, expires_at)
    values (encode(extensions.digest(v_raw, 'sha256'), 'hex'), b.store_slug, b.order_id,
            encode(extensions.digest(lower(b.store_slug) || ':' || b.phone, 'sha256'), 'hex'), now() + interval '1 day');
    perform public.submit_review(v_raw, 0, v_stars, left(coalesce(p ->> 'words', ''), 1000), v_who, false);
    update public.svc_bookings set stars = v_stars where id = b.id;
    v_what := v_who || ' gave ' || v_stars || case when v_stars = 1 then ' star' else ' stars' end;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;

  update public.svc_bookings set cust_at = now(), cust_what = left(v_what, 120) where id = b.id;
  perform public.svc_log(b.id, 'Customer', v_what);
  perform public.svc_say(b.store_slug, v_what, public.svc_what(b) || ', ' || public.svc_when(coalesce(v_start, b.start_at)), 'svc-' || p_action || '-' || b.id);
  return public.svc_booking(p_token);
end;
$fn$;

create or replace function public.svc_do(p_id uuid, p_action text, p jsonb, p_who text, p_worker uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b        public.svc_bookings%rowtype;
  v_owner  boolean := p_worker is null;
  v_live   boolean;
  v_to     uuid;
  v_start  timestamptz;
  v_name   text;
  v_price  numeric;
  v_how    text;
  v_what   text;
begin
  select * into b from public.svc_bookings x where x.id = p_id for update;
  if not found or (not v_owner and b.worker_id is distinct from p_worker) then
    raise exception 'This booking was not found. It may have been given to somebody else.' using errcode = 'P0002';
  end if;
  if not v_owner and p_action not in ('going', 'start', 'extra', 'drop', 'finish', 'paid') then
    raise exception 'Only the shop can do this.' using errcode = '22023';
  end if;
  v_live := b.status in ('new', 'confirmed', 'going', 'working');
  if coalesce(p ->> 'worker', '') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select w.id, w.name into v_to, v_name from public.svc_team w where w.id = (p ->> 'worker')::uuid and w.store_slug = b.store_slug and w.active;
    if v_to is null then raise exception 'This person is not in your team now.' using errcode = 'P0001'; end if;
  end if;

  if p_action in ('confirm', 'move') then
    if p_action = 'confirm' and b.status <> 'new' then raise exception 'This booking is already confirmed or closed.' using errcode = 'P0001'; end if;
    if p_action = 'move' and b.status not in ('new', 'confirmed') then raise exception 'Only a booking that has not started can be moved.' using errcode = 'P0001'; end if;
    v_to := coalesce(v_to, b.worker_id);
    v_start := case when p ? 'd' then public.svc_at(p ->> 'd', case when jsonb_typeof(p -> 'm') = 'number' then (p ->> 'm')::numeric::integer end) else b.start_at end;
    if p_action = 'move' and v_start < now() - interval '1 hour' then raise exception 'That time is already over.' using errcode = 'P0001'; end if;
    -- An event may go to any team that is free on the new date.
    if b.mode = 'quote' and not p ? 'worker' and public.svc_pick(b.store_slug, public.svc_ids(b.lines), v_start, b.mins, 0, v_to, b.id) is null then v_to := null; end if;
    -- The shop may put jobs closer than its gap, never on top of each other.
    if public.svc_pick(b.store_slug, public.svc_ids(b.lines), v_start, b.mins, 0, v_to, b.id) is null then
      select w.name into v_name from public.svc_team w where w.id = v_to;
      raise exception '% is not free at that time. Choose another person or time.', coalesce(v_name, 'Nobody') using errcode = 'P0001';
    end if;
    if v_to is null then v_to := public.svc_pick(b.store_slug, public.svc_ids(b.lines), v_start, b.mins, 0, null, b.id); end if;
    update public.svc_bookings set worker_id = v_to, start_at = v_start,
           status = case when p_action = 'confirm' then 'confirmed' else status end,
           confirmed_at = case when p_action = 'confirm' then now() else confirmed_at end where id = b.id;
    select w.name into v_name from public.svc_team w where w.id = v_to;
    v_what := case when p_action = 'confirm' then 'Confirmed, ' || v_name
                   when v_start <> b.start_at then 'Moved to ' || public.svc_when(v_start) || ', ' || v_name else 'Given to ' || v_name end;
  elsif p_action = 'going' then
    if b.status <> 'confirmed' or b.mode <> 'visit' then raise exception 'This booking is not waiting to start.' using errcode = 'P0001'; end if;
    update public.svc_bookings set status = 'going', going_at = now() where id = b.id;
    v_what := 'On the way';
  elsif p_action = 'start' then
    if b.status not in ('confirmed', 'going') then raise exception 'This booking is not waiting to start.' using errcode = 'P0001'; end if;
    update public.svc_bookings set status = 'working', started_at = now() where id = b.id;
    v_what := 'Work started';
  elsif p_action = 'extra' then
    if b.status not in ('confirmed', 'going', 'working') then raise exception 'Extra work can be added only while the job is on.' using errcode = 'P0001'; end if;
    v_name := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
    v_price := case when jsonb_typeof(p -> 'price') = 'number' then round((p ->> 'price')::numeric, 2) end;
    if char_length(v_name) not between 2 and 60 or v_price is null or v_price < 1 or v_price > 500000 then
      raise exception 'Write the extra work and its price.' using errcode = 'P0001';
    end if;
    if jsonb_array_length(b.extras) >= 15 then raise exception 'That is a lot of extra work. Please make a new booking.' using errcode = 'P0001'; end if;
    update public.svc_bookings set extras = b.extras || jsonb_build_object('k', (select coalesce(max((x.value ->> 'k')::integer), 0) + 1 from jsonb_array_elements(b.extras) x), 'name', v_name, 'price', v_price, 'ok', null) where id = b.id;
    v_what := 'Asked for a yes: ' || v_name || ', ' || public.push_inr(v_price);
  elsif p_action in ('drop', 'agree') then
    if not v_live or not exists (select 1 from jsonb_array_elements(b.extras) x where x.value ->> 'k' = p ->> 'k' and (p_action = 'drop' or x.value -> 'ok' = 'null'::jsonb)) then
      raise exception 'This extra work is already answered or gone.' using errcode = 'P0001';
    end if;
    -- A worker takes back only what the customer has not said yes to.
    if not v_owner and exists (select 1 from jsonb_array_elements(b.extras) x where x.value ->> 'k' = p ->> 'k' and x.value -> 'ok' = 'true'::jsonb) then
      raise exception 'The customer said yes to this. Only the shop can take it off.' using errcode = 'P0001';
    end if;
    select x.value ->> 'name' into v_name from jsonb_array_elements(b.extras) x where x.value ->> 'k' = p ->> 'k';
    update public.svc_bookings set extras = coalesce((
        select jsonb_agg(case when x.value ->> 'k' = p ->> 'k' then x.value || '{"ok": true}'::jsonb else x.value end order by x.ordinality)
          from jsonb_array_elements(b.extras) with ordinality x where p_action = 'agree' or x.value ->> 'k' <> p ->> 'k'), '[]'::jsonb) where id = b.id;
    v_what := case when p_action = 'agree' then 'Customer said yes on the phone: ' else 'Took off: ' end || v_name;
  elsif p_action = 'finish' then
    if b.status not in ('confirmed', 'going', 'working') then raise exception 'This job is not on now.' using errcode = 'P0001'; end if;
    if exists (select 1 from jsonb_array_elements(b.extras) x where x.value -> 'ok' = 'null'::jsonb) then
      raise exception 'The customer has not answered the extra work yet.' using errcode = 'P0001';
    end if;
    update public.svc_bookings set status = 'done', done_at = now(), started_at = coalesce(started_at, now()) where id = b.id;
    v_what := 'Work finished';
    if public.svc_sum(b) - b.adv_paid <= 0 then
      update public.svc_bookings set paid_at = now(), paid_how = case when b.adv_paid > 0 then coalesce(b.adv_how, 'online') else 'cash' end, cash_got_at = now() where id = b.id;
      if b.adv_paid > 0 then perform public.svc_bill(b.id, coalesce(b.adv_how, 'online'), b.adv_ref); end if;
    end if;
  elsif p_action = 'paid' then
    v_how := p ->> 'how';
    if v_how is null or v_how not in ('cash', 'upi', 'card') then raise exception 'Paid by: cash, UPI or card.' using errcode = '22023'; end if;
    if b.status <> 'done' or b.paid_at is not null then raise exception 'Finish the work first, or it is already paid.' using errcode = 'P0001'; end if;
    update public.svc_bookings set paid_at = now(), paid_how = v_how, cash_with = case when v_how = 'cash' then p_worker end,
           cash_got_at = case when v_how = 'cash' and p_worker is null then now() end where id = b.id;
    perform public.svc_bill(b.id, v_how, null);
    v_what := public.push_inr(public.svc_sum(b) - b.adv_paid) || ' received, ' || case v_how when 'upi' then 'UPI' else v_how end;
  elsif p_action = 'disc' then
    -- Money off the whole job. It can never go below what is already paid.
    if not v_live and not (b.status = 'done' and b.paid_at is null) then raise exception 'This booking is already closed.' using errcode = 'P0001'; end if;
    v_price := case when jsonb_typeof(p -> 'disc') = 'number' then round((p ->> 'disc')::numeric, 2) end;
    if v_price is null or v_price < 0 or v_price > public.svc_total(b.lines, b.extras) - greatest(b.adv_paid, case when b.adv_paid > 0 then 0 else b.adv_due end) then
      raise exception 'The discount is more than what is left to pay.' using errcode = 'P0001';
    end if;
    if b.status = 'done' and b.rz_order is not null and v_price < b.disc then raise exception 'The customer is paying this bill now. It can only go down.' using errcode = 'P0001'; end if;
    update public.svc_bookings set disc = v_price where id = b.id;
    v_what := case when v_price > 0 then 'Discount ' || public.push_inr(v_price) else 'Discount taken off' end;
    b.disc := v_price;
    if b.status = 'done' and public.svc_sum(b) - b.adv_paid <= 0 then
      update public.svc_bookings set paid_at = now(), paid_how = case when b.adv_paid > 0 then coalesce(b.adv_how, 'online') else 'cash' end, cash_got_at = now() where id = b.id;
      if b.adv_paid > 0 then perform public.svc_bill(b.id, coalesce(b.adv_how, 'online'), b.adv_ref); end if;
    end if;
  elsif p_action = 'advgot' then
    -- The advance reached the shop directly: its own UPI, or cash.
    v_how := p ->> 'how';
    if v_how is null or v_how not in ('cash', 'upi', 'card') then raise exception 'Paid by: cash, UPI or card.' using errcode = '22023'; end if;
    if b.status not in ('unpaid', 'new', 'confirmed', 'going', 'working') or b.adv_due <= 0 or b.adv_paid > 0 then raise exception 'There is no advance waiting here.' using errcode = 'P0001'; end if;
    if b.status = 'unpaid' and b.hold_until <= now()
       and public.svc_pick(b.store_slug, public.svc_ids(b.lines), b.start_at, b.mins, 0, b.worker_id, b.id) is null then
      raise exception 'That time was taken meanwhile. Make a new booking.' using errcode = 'P0001';
    end if;
    update public.svc_bookings set adv_paid = b.adv_due, adv_how = v_how, hold_until = null,
           confirmed_at = case when b.status = 'unpaid' then now() else confirmed_at end, status = case when b.status = 'unpaid' then 'confirmed' else status end where id = b.id;
    update public.svc_quotes set status = 'yes', yes_at = coalesce(yes_at, now()) where id = b.quote_id and status = 'sent';
    v_what := 'Advance ' || public.push_inr(b.adv_due) || ' received, ' || case v_how when 'upi' then 'UPI' else v_how end;
  elsif p_action = 'cashgot' then
    if b.cash_with is null or b.cash_got_at is not null then raise exception 'This cash is already with you.' using errcode = 'P0001'; end if;
    update public.svc_bookings set cash_got_at = now() where id = b.id;
    v_what := 'Cash handed over';
  elsif p_action = 'cancel' then
    if not v_live and b.status <> 'unpaid' then raise exception 'This booking is already closed.' using errcode = 'P0001'; end if;
    update public.svc_bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'shop', why = nullif(left(btrim(coalesce(p ->> 'why', '')), 120), '') where id = b.id;
    v_what := 'Cancelled by the shop';
  elsif p_action = 'advback' then
    if b.status <> 'cancelled' or b.adv_paid <= 0 or b.adv_back_at is not null then raise exception 'There is no advance to give back.' using errcode = 'P0001'; end if;
    update public.svc_bookings set adv_back_at = now() where id = b.id;
    v_what := 'Advance given back';
  elsif p_action = 'seen' then
    update public.svc_bookings set seen_at = now() where id = b.id;
    return;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  update public.svc_bookings set seen_at = case when v_owner then now() else seen_at end where id = b.id;
  perform public.svc_log(b.id, p_who, v_what);
  if not v_owner and p_action in ('finish', 'paid', 'extra') then
    perform public.svc_say(b.store_slug, p_who || ': ' || v_what, split_part(b.name, ' ', 1) || ', ' || public.svc_what(b), 'svc-w-' || p_action || '-' || b.id);
  end if;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 4. The owner
-- -----------------------------------------------------------------------------
create or replace function public.svc_board_json(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('now', now(),
    'bookings', (select coalesce(jsonb_agg(public.svc_json(b, 'shop') order by b.start_at), '[]'::jsonb) from (
        select * from public.svc_bookings x where x.store_slug = p_slug and x.src <> 'old'
           and (x.status <> 'unpaid' or x.hold_until > now() or x.rz_order is not null and x.created_at > now() - interval '2 days')
           and (x.start_at > now() - interval '45 days' or x.status in ('new', 'confirmed', 'going', 'working')
                or (x.status = 'done' and (x.paid_at is null or (x.cash_with is not null and x.cash_got_at is null)))
                or (x.status = 'cancelled' and x.adv_paid > 0 and x.adv_back_at is null))
         order by x.start_at desc limit 2000) b),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'job', w.job, 'phone', w.phone, 'skills', w.skills, 'key', w.link_key, 'seen', w.seen_at,
                'off', (select coalesce(jsonb_agg(o order by o), '[]'::jsonb) from unnest(w.off_dates) o where o >= (now() at time zone 'Asia/Kolkata')::date)) order by w.created_at, w.id), '[]'::jsonb)
               from public.svc_team w where w.store_slug = p_slug and w.active),
    'breaks', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'worker', k.worker_id, 'start', k.start_at, 'mins', k.mins, 'note', k.note) order by k.start_at), '[]'::jsonb)
                 from public.svc_breaks k where k.store_slug = p_slug and k.start_at > now() - interval '7 days'),
    'quotes', (select coalesce(jsonb_agg(public.svc_quote_json(q, 'shop') order by q.created_at desc), '[]'::jsonb) from (
        select * from public.svc_quotes x where x.store_slug = p_slug and (x.status in ('ask', 'sent') or x.created_at > now() - interval '120 days')
         order by x.created_at desc limit 500) q),
    'picks', coalesce((select l.picks from public.svc_lists l where l.store_slug = p_slug), '[]'::jsonb),
    'extras', coalesce((select l.extras from public.svc_lists l where l.store_slug = p_slug), '[]'::jsonb),
    'leads', exists (select 1 from public.orders o where o.store_slug = p_slug));
$fn$;

create or replace function public.svc_alerts(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  return (select coalesce(jsonb_agg(z.o order by z.at desc), '[]'::jsonb) from (
          select jsonb_build_object('id', b.id, 'no', b.no, 'name', b.name, 'what', public.svc_what(b), 'start', b.start_at,
            'kind', case when b.status = 'new' then 'new' else 'news' end,
            'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end, 'at', greatest(b.created_at, b.cust_at)) as o, greatest(b.created_at, b.cust_at) as at
            from public.svc_bookings b
           where b.store_slug = p_slug and b.start_at > now() - interval '45 days'
             and (b.status = 'new' or (b.cust_at > now() - interval '3 days' and (b.seen_at is null or b.seen_at < b.cust_at)))
          union all
          select jsonb_build_object('id', q.id, 'no', q.no, 'name', q.name, 'what', q.service, 'start', q.day, 'kind', case when q.status = 'ask' then 'ask' else 'answer' end,
                   'news', case when q.shop_seen_at is null or q.shop_seen_at < q.cust_at then q.cust_what end, 'at', greatest(q.created_at, q.cust_at)), greatest(q.created_at, q.cust_at)
            from public.svc_quotes q
           where q.store_slug = p_slug and q.src = 'page' and q.created_at > now() - interval '120 days'
             and (q.status = 'ask' or (q.cust_at > now() - interval '3 days' and (q.shop_seen_at is null or q.shop_seen_at < q.cust_at)))) z);
end;
$fn$;

-- new, save, send (save and send), nudge, yes (the customer said it on the
-- phone), no (lost), open (make it again), seen. Returns the board; "opened" is
-- the price, "added" the booking a yes made.
create or replace function public.svc_quote_set(p_slug text, p_hashed_pin text, p_id uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  q       public.svc_quotes%rowtype;
  v_cfg   jsonb;
  r       jsonb;
  s       jsonb;
  v_book  uuid;
  v_phone text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  select x.config into v_cfg from public.stores x where x.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if r ->> 'mode' is null then raise exception 'Turn bookings on first, in Settings.' using errcode = 'P0001'; end if;
  perform public.svc_lock(p_slug);
  if p_action = 'new' then
    insert into public.svc_quotes (store_slug, no, src, name, service, m, mins, shop_seen_at)
    values (p_slug, (select coalesce(max(x.no), 0) + 1 from public.svc_quotes x where x.store_slug = p_slug), 'owner', 'New customer', 'Work',
            case when r ->> 'mode' <> 'quote' then (r ->> 'open')::integer end, case when r ->> 'mode' <> 'quote' then 120 end, now())
    returning * into q;
  else
    select * into q from public.svc_quotes x where x.id = p_id and x.store_slug = p_slug for update;
    if not found then raise exception 'This price was not found.' using errcode = 'P0002'; end if;
  end if;

  if p_action in ('new', 'save', 'send') then
    if q.status not in ('ask', 'sent') then raise exception 'This one is closed. Open it again first.' using errcode = 'P0001'; end if;
    if p ? 'name' then
      q.name := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
      if char_length(q.name) not between 2 and 60 then raise exception 'Write the customer''s name.' using errcode = 'P0001'; end if;
    end if;
    if p ? 'phone' then
      v_phone := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
      if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
      q.phone := v_phone;
    end if;
    if p ? 'area' then q.area := left(btrim(regexp_replace(coalesce(p ->> 'area', ''), '\s+', ' ', 'g')), 200); end if;
    if p ? 'service' then
      select e.value into s from jsonb_array_elements(case when jsonb_typeof(v_cfg -> 'products') = 'array' then v_cfg -> 'products' else '[]'::jsonb end) e where e.value ->> 'id' = p ->> 'serviceId' limit 1;
      q.service_id := case when s is not null then p ->> 'serviceId' end;
      q.service := left(coalesce(s ->> 'name', btrim(p ->> 'service')), 80);
      if char_length(coalesce(q.service, '')) < 2 then raise exception 'What is the work?' using errcode = 'P0001'; end if;
    end if;
    if p ? 'd' then q.day := case when nullif(p ->> 'd', '') is not null then (public.svc_at(p ->> 'd', 0) at time zone 'Asia/Kolkata')::date end; end if;
    if p ? 'm' and r ->> 'mode' <> 'quote' then q.m := public.svc_int(p, 'm', 0, 1410, (r ->> 'open')::integer); end if;
    if p ? 'mins' and r ->> 'mode' <> 'quote' then q.mins := public.svc_int(p, 'mins', 15, 4800, 120); end if;
    if p ? 'guests' then q.guests := case when jsonb_typeof(p -> 'guests') = 'number' then public.svc_int(p, 'guests', 1, 100000, 1) end; end if;
    if p ? 'items' then q.items := public.svc_items(p -> 'items', 40, false); end if;
    if p ? 'disc' then q.disc := greatest(0, case when jsonb_typeof(p -> 'disc') = 'number' then round((p ->> 'disc')::numeric, 2) else 0 end); end if;
    if p ? 'adv' then q.adv := greatest(0, case when jsonb_typeof(p -> 'adv') = 'number' then round((p ->> 'adv')::numeric, 2) else 0 end); end if;
    if p_action = 'send' then
      if public.svc_quote_sum(q) <= 0 then raise exception 'Add what is included, with prices.' using errcode = 'P0001'; end if;
      if q.adv > public.svc_quote_sum(q) then raise exception 'The advance is more than the total.' using errcode = 'P0001'; end if;
      if q.day is null then raise exception 'Choose the date first.' using errcode = 'P0001'; end if;
      if r ->> 'mode' = 'quote' and coalesce((select l.n from public.svc_left(p_slug, r, q.day, 1, case when q.service_id is null then '{}'::text[] else array[q.service_id] end, q.booking_id) l), 0) <= 0 then
        raise exception 'No team is free on this date. Choose another date first.' using errcode = 'P0001';
      end if;
      q.status := 'sent'; q.sent_at := now(); q.valid_until := now() + make_interval(days => (r ->> 'valid')::integer);
      q.seen_at := null; q.nudged_at := null; q.wa_at := null; q.change := null;
    end if;
    update public.svc_quotes x set name = q.name, phone = q.phone, area = q.area, service = q.service, service_id = q.service_id, day = q.day, m = q.m, mins = q.mins, guests = q.guests,
           items = q.items, disc = q.disc, adv = q.adv, status = q.status, sent_at = q.sent_at, valid_until = q.valid_until, seen_at = q.seen_at, nudged_at = q.nudged_at, wa_at = q.wa_at, change = q.change
     where x.id = q.id;
  elsif p_action = 'nudge' then
    if q.status <> 'sent' then raise exception 'Send the price first.' using errcode = 'P0001'; end if;
    -- A reminder also gives the customer a few more days.
    update public.svc_quotes set nudged_at = now(), valid_until = greatest(valid_until, now() + interval '3 days') where id = q.id;
  elsif p_action = 'yes' then
    if q.status not in ('ask', 'sent') then raise exception 'This one is already closed.' using errcode = 'P0001'; end if;
    if q.adv > public.svc_quote_sum(q) then raise exception 'The advance is more than the total.' using errcode = 'P0001'; end if;
    v_book := public.svc_quote_book(q.id, 'shop');
  elsif p_action = 'no' then
    if q.status not in ('ask', 'sent') then raise exception 'This one is already closed.' using errcode = 'P0001'; end if;
    update public.svc_bookings set hold_until = now() where id = q.booking_id and status = 'unpaid' and hold_until > now();
    update public.svc_quotes set status = 'no', why = nullif(left(btrim(coalesce(p ->> 'why', '')), 120), '') where id = q.id;
  elsif p_action = 'open' then
    if q.status not in ('sent', 'no') then raise exception 'This one is already accepted.' using errcode = 'P0001'; end if;
    update public.svc_bookings set hold_until = now() where id = q.booking_id and status = 'unpaid' and hold_until > now();
    update public.svc_quotes set status = 'ask', why = null where id = q.id;
  elsif p_action <> 'seen' then
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  update public.svc_quotes set shop_seen_at = now() where id = q.id;
  return public.svc_board_json(p_slug) || jsonb_build_object('opened', q.id) || case when v_book is null then '{}'::jsonb else jsonb_build_object('added', v_book) end;
end;
$fn$;

-- The two ready lists: {picks: [...]} and / or {extras: [...]}.
create or replace function public.svc_lists_save(p_slug text, p_hashed_pin text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  insert into public.svc_lists (store_slug, picks, extras)
  values (p_slug, public.svc_items(p -> 'picks', 40, true), public.svc_items(p -> 'extras', 40, false))
  on conflict (store_slug) do update
     set picks  = case when p ? 'picks'  then excluded.picks  else svc_lists.picks  end,
         extras = case when p ? 'extras' then excluded.extras else svc_lists.extras end, updated_at = now();
  return public.svc_board_json(p_slug);
end;
$fn$;

-- An event the shop writes in its calendar: name, phone, title, price, addr, d,
-- service (optional), adv (optional, waiting to be received).
create or replace function public.svc_add_event(p_slug text, p_hashed_pin text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        jsonb;
  v_name   text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone  text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_title  text := left(btrim(regexp_replace(coalesce(p ->> 'title', ''), '\s+', ' ', 'g')), 80);
  v_price  numeric := case when jsonb_typeof(p -> 'price') = 'number' then round((p ->> 'price')::numeric, 2) end;
  v_adv    numeric := case when jsonb_typeof(p -> 'adv') = 'number' then greatest(0, round((p ->> 'adv')::numeric, 2)) else 0 end;
  v_id     text := nullif(p ->> 'service', '');
  v_start  timestamptz;
  v_mins   integer;
  v_worker uuid;
  b        public.svc_bookings%rowtype;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  select public.svc_rules(s.config) into r from public.stores s where s.slug = p_slug;
  if r ->> 'mode' is distinct from 'quote' then raise exception 'Choose "They ask for a price" in Settings first.' using errcode = 'P0001'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Write the customer''s name.' using errcode = 'P0001'; end if;
  if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
  if char_length(v_title) < 2 then raise exception 'What is the work?' using errcode = 'P0001'; end if;
  if v_price is null or v_price < 0 or v_price > 5000000 then raise exception 'Write the price.' using errcode = 'P0001'; end if;
  if v_adv > v_price then raise exception 'The advance is more than the price.' using errcode = 'P0001'; end if;
  perform public.svc_lock(p_slug);
  v_start := public.svc_at(p ->> 'd', (r ->> 'open')::integer);
  if (v_start at time zone 'Asia/Kolkata')::date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'That date is already over.' using errcode = 'P0001'; end if;
  v_mins := least((r ->> 'close')::integer - (r ->> 'open')::integer, 1440);
  v_worker := public.svc_pick(p_slug, case when v_id is null then '{}'::text[] else array[v_id] end, v_start, v_mins, 0, null, null);
  if v_worker is null then raise exception 'No team is free on this date. Choose another date.' using errcode = 'P0001'; end if;
  insert into public.svc_bookings (store_slug, no, mode, status, src, name, phone, address, note, title, lines, start_at, mins, worker_id, adv_due, confirmed_at, seen_at)
  values (p_slug, (select coalesce(max(x.no), 100) + 1 from public.svc_bookings x where x.store_slug = p_slug), 'quote', 'confirmed', 'owner', v_name, v_phone,
          left(btrim(coalesce(p ->> 'addr', '')), 300), left(btrim(coalesce(p ->> 'note', '')), 300), v_title,
          jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', v_id, 'name', v_title, 'price', v_price, 'pk', 'f', 'mins', v_mins))),
          v_start, v_mins, v_worker, v_adv, now(), now())
  returning * into b;
  perform public.svc_log(b.id, 'Shop', 'Added by the shop');
  return public.svc_board_json(p_slug) || jsonb_build_object('added', b.id);
end;
$fn$;

-- Whose next service is due, one row per customer and service. Not when it is
-- booked again, or reminded in the last 30 days.
create or replace function public.svc_due_rows(p_slug text, p_ahead interval)
returns table (phone text, who text, id text, name text, months integer, done_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
    with again as (
      select p.value ->> 'id' as id, left(p.value ->> 'name', 80) as name, public.svc_int(p.value, 'again', 0, 36, 0) as months
        from public.stores s, jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p
       where s.slug = p_slug and public.svc_int(p.value, 'again', 0, 36, 0) > 0
    ), last as (
      select distinct on (b.phone, a.id) b.phone, b.name as who, a.id, a.name, a.months, b.done_at
        from public.svc_bookings b, jsonb_array_elements(b.lines) l join again a on a.id = l.value ->> 'id'
       where b.store_slug = p_slug and b.status = 'done' and b.phone <> '' and b.done_at > now() - interval '3 years'
       order by b.phone, a.id, b.done_at desc
    )
    select l.* from last l
     where l.done_at + make_interval(months => l.months) <= now() + p_ahead
       and not exists (select 1 from public.svc_bookings n where n.store_slug = p_slug and n.phone = l.phone and n.status in ('new', 'confirmed', 'going', 'working')
                          and exists (select 1 from jsonb_array_elements(n.lines) x where x.value ->> 'id' = l.id))
       and not exists (select 1 from public.svc_reminders m where m.store_slug = p_slug and m.phone = l.phone and m.service_id = l.id and m.sent_at > now() - interval '30 days');
$fn$;

create or replace function public.svc_due(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'months', q.months, 'people', q.people) order by q.n desc, q.name), '[]'::jsonb)
      from (select d.id, d.name, d.months, count(*) as n,
                   jsonb_agg(jsonb_build_object('name', d.who, 'phone', d.phone, 'last', d.done_at) order by d.done_at) as people
              from public.svc_due_rows(p_slug, interval '7 days') d group by d.id, d.name, d.months) q);
end;
$fn$;

create or replace function public.svc_work(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  w public.svc_team%rowtype;
begin
  select * into w from public.svc_team x where x.link_key = p_key and x.active;
  if not found then return null; end if;
  if w.seen_at is null or w.seen_at < now() - interval '1 minute' then update public.svc_team set seen_at = now() where id = w.id; end if;
  return jsonb_build_object('name', w.name, 'now', now(), 'shop', public.svc_shop_json(w.store_slug),
    'cash', (select coalesce(sum(public.svc_sum(b) - b.adv_paid), 0) from public.svc_bookings b where b.cash_with = w.id and b.cash_got_at is null),
    'extras', coalesce((select l.extras from public.svc_lists l where l.store_slug = w.store_slug), '[]'::jsonb),
    'jobs', (select coalesce(jsonb_agg(public.svc_json(b, 'worker') order by b.start_at), '[]'::jsonb) from public.svc_bookings b
              where b.worker_id = w.id and b.status in ('confirmed', 'going', 'working', 'done')
                and (b.status in ('going', 'working')
                     or (b.start_at at time zone 'Asia/Kolkata')::date between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date + case when b.mode = 'quote' then 30 else 7 end
                     or (b.start_at > now() - interval '3 days' and (b.status = 'confirmed' or (b.status = 'done' and b.paid_at is null))))));
end;
$fn$;

create or replace function public.svc_work_set(p_key text, p_id uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  w public.svc_team%rowtype;
begin
  select * into w from public.svc_team x where x.link_key = p_key and x.active;
  if not found then raise exception 'This work link is not right any more. Ask the shop for a new one.' using errcode = 'P0002'; end if;
  perform public.svc_lock(w.store_slug);
  perform public.svc_do(p_id, p_action, coalesce(p, '{}'::jsonb), public.svc_first(w.name), w.id);
  return public.svc_work(p_key);
end;
$fn$;

create or replace function public.svc_team_save(p_slug text, p_hashed_pin text, p_action text, p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  w       public.svc_team%rowtype;
  v_name  text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  v_skill jsonb;
  v_day   date;
  v_n     integer;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  perform public.svc_lock(p_slug);
  if p_action <> 'add' then
    select * into w from public.svc_team x where x.id = (p ->> 'id')::uuid and x.store_slug = p_slug and x.active for update;
    if not found then raise exception 'This person is not in your team now.' using errcode = 'P0002'; end if;
  end if;
  if p_action in ('add', 'set') then
    if char_length(v_name) not between 1 and 40 then raise exception 'Write a name (up to 40 letters).' using errcode = 'P0001'; end if;
    if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
    if jsonb_typeof(p -> 'skills') = 'array' and jsonb_array_length(p -> 'skills') > 0 then
      select jsonb_agg(distinct left(x.value, 80)) into v_skill from jsonb_array_elements_text(p -> 'skills') x;
    end if;
  end if;
  if p_action = 'add' then
    if (select count(*) from public.svc_team x where x.store_slug = p_slug and x.active) >= 30 then
      raise exception 'Up to 30 people. Please talk to PocketLink for more.' using errcode = 'P0001';
    end if;
    insert into public.svc_team (store_slug, name, job, phone, skills) values (p_slug, v_name, left(btrim(coalesce(p ->> 'job', '')), 40), v_phone, v_skill);
  elsif p_action = 'set' then
    update public.svc_team set name = v_name, job = left(btrim(coalesce(p ->> 'job', '')), 40), phone = v_phone, skills = v_skill where id = w.id;
  elsif p_action = 'off' then
    v_day := (public.svc_at(p ->> 'd', 0) at time zone 'Asia/Kolkata')::date;
    if v_day = any (w.off_dates) then
      update public.svc_team set off_dates = array_remove(off_dates, v_day) where id = w.id;
    else
      select count(*) into v_n from public.svc_bookings b where b.worker_id = w.id and b.status in ('new', 'confirmed', 'going', 'working')
         and (b.start_at at time zone 'Asia/Kolkata')::date = v_day;
      if v_n > 0 then raise exception '% has % that day. Move % first.', public.svc_first(w.name), case v_n when 1 then '1 job' else v_n || ' jobs' end, case v_n when 1 then 'it' else 'them' end using errcode = 'P0001'; end if;
      update public.svc_team set off_dates = array_append(array(select o from unnest(off_dates) o where o >= (now() at time zone 'Asia/Kolkata')::date), v_day) where id = w.id;
    end if;
  elsif p_action = 'remove' then
    if (select count(*) from public.svc_team x where x.store_slug = p_slug and x.active) <= 1 then
      raise exception 'Keep at least one person: bookings need somebody to do the work.' using errcode = 'P0001';
    end if;
    select count(*) into v_n from public.svc_bookings b where b.worker_id = w.id and b.status in ('new', 'confirmed', 'going', 'working');
    if v_n > 0 then raise exception '% still has %. Give % to somebody else first.', public.svc_first(w.name), case v_n when 1 then '1 job' else v_n || ' jobs' end, case v_n when 1 then 'it' else 'them' end using errcode = 'P0001'; end if;
    update public.svc_team set active = false, link_key = replace(gen_random_uuid()::text, '-', '') where id = w.id;
  elsif p_action = 'newlink' then
    update public.svc_team set link_key = replace(gen_random_uuid()::text, '-', ''), seen_at = null where id = w.id;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  return public.svc_board_json(p_slug);
end;
$fn$;

create or replace function public.svc_pay_info(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  b      public.svc_bookings%rowtype;
  v_kind text;
  v_amt  numeric := 0;
begin
  select * into b from public.svc_bookings x where x.token = p_token;
  if not found then return null; end if;
  if b.adv_paid <= 0 and ((b.status = 'unpaid' and b.hold_until > now()) or (b.adv_due > 0 and b.status in ('new', 'confirmed', 'going', 'working'))) then
    v_kind := 'advance'; v_amt := b.adv_due;
  elsif b.status = 'done' and b.paid_at is null then
    v_kind := 'bill'; v_amt := public.svc_sum(b) - b.adv_paid;
  end if;
  return jsonb_build_object('id', b.id, 'slug', b.store_slug, 'no', b.no, 'kind', v_kind, 'amount', v_amt, 'rz_order', b.rz_order, 'rz_kind', b.rz_kind);
end;
$fn$;

create or replace function public.svc_paid_online(p_id uuid, p_kind text, p_amount numeric, p_ref text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b        public.svc_bookings%rowtype;
  r        jsonb;
  v_worker uuid;
  v_what   text;
begin
  select * into b from public.svc_bookings x where x.id = p_id;
  if not found or coalesce(p_ref, '') = '' then return jsonb_build_object('ok', false); end if;
  perform public.svc_lock(b.store_slug);
  select * into b from public.svc_bookings x where x.id = p_id for update;
  if b.adv_ref = p_ref or b.paid_ref = p_ref then return jsonb_build_object('ok', true, 'again', true); end if;
  select public.svc_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
  if p_kind = 'advance' then
    if b.adv_paid > 0 then
      -- The shop had already marked it as received: it has to know.
      update public.svc_bookings set rz_order = null, rz_kind = null, cust_at = now(), cust_what = 'Also paid the advance of ' || public.push_inr(p_amount) || ' online. Please give it back: ' || left(p_ref, 40) where id = b.id;
      perform public.svc_log(b.id, 'Customer', 'Also paid the advance online: ' || left(p_ref, 40));
      return jsonb_build_object('ok', true, 'twice', true);
    end if;
    -- A price can change while the payment is open; what was really paid counts.
    if p_amount <> b.adv_due and b.quote_id is null then return jsonb_build_object('ok', false, 'why', 'amount'); end if;
    update public.svc_bookings set adv_paid = p_amount, adv_ref = p_ref, adv_how = 'online', rz_order = null, rz_kind = null, hold_until = null where id = b.id;
    if b.status = 'unpaid' then
      -- The time was kept while they paid; if it ran out and somebody took it,
      -- the shop sees it as new and picks a time with the customer.
      v_worker := public.svc_pick(b.store_slug, public.svc_ids(b.lines), b.start_at, b.mins, (r ->> 'gap')::integer, b.worker_id, b.id);
      if v_worker is null and not b.asked_worker then v_worker := public.svc_pick(b.store_slug, public.svc_ids(b.lines), b.start_at, b.mins, (r ->> 'gap')::integer, null, b.id); end if;
      -- A price the shop gave needs no second yes from the shop.
      update public.svc_bookings set status = case when v_worker is not null and (b.quote_id is not null or (r ->> 'auto')::boolean) then 'confirmed' else 'new' end,
             confirmed_at = case when v_worker is not null and (b.quote_id is not null or (r ->> 'auto')::boolean) then now() end,
             worker_id = v_worker, cust_at = case when v_worker is null then now() end,
             cust_what = case when v_worker is null then 'Paid the advance, but the time was taken meanwhile. Choose a new time.' end where id = b.id;
      update public.svc_quotes set status = 'yes', yes_at = now(), cust_at = now(), cust_what = split_part(b.name, ' ', 1) || ' paid ' || public.push_inr(p_amount) || ' and locked the date' where id = b.quote_id;
      perform public.svc_say(b.store_slug, 'New booking ' || chr(183) || ' ' || public.svc_when(b.start_at),
        split_part(b.name, ' ', 1) || ', ' || public.svc_what(b) || ', ' || public.push_inr(p_amount) || ' advance paid', 'svc-' || b.id);
    elsif b.status in ('new', 'confirmed', 'going', 'working') then
      update public.svc_bookings set cust_at = now(), cust_what = split_part(b.name, ' ', 1) || ' paid the advance of ' || public.push_inr(p_amount) where id = b.id;
      perform public.svc_say(b.store_slug, split_part(b.name, ' ', 1) || ' paid the advance of ' || public.push_inr(p_amount), public.svc_what(b) || ', ' || public.svc_when(b.start_at), 'svc-adv-' || b.id);
    else
      update public.svc_bookings set cust_at = now(), cust_what = 'Paid the advance after the booking was closed.' where id = b.id;
    end if;
    v_what := 'Advance ' || public.push_inr(p_amount) || ' paid online';
  elsif p_kind = 'bill' then
    if b.status <> 'done' or b.paid_at is not null then
      -- Paid twice (cash at the door and then online): the shop has to know.
      update public.svc_bookings set rz_order = null, rz_kind = null, cust_at = now(), cust_what = 'Also paid ' || public.push_inr(p_amount) || ' online. Please give it back: ' || left(p_ref, 40) where id = b.id;
      perform public.svc_log(b.id, 'Customer', 'Also paid ' || public.push_inr(p_amount) || ' online: ' || left(p_ref, 40));
      return jsonb_build_object('ok', true, 'twice', true);
    end if;
    if p_amount < public.svc_sum(b) - b.adv_paid then return jsonb_build_object('ok', false, 'why', 'amount'); end if;
    update public.svc_bookings set paid_at = now(), paid_how = 'online', paid_ref = p_ref, rz_order = null, rz_kind = null where id = b.id;
    perform public.svc_bill(b.id, 'online', p_ref);
    v_what := public.push_inr(p_amount) || ' paid online';
    if p_amount > public.svc_sum(b) - b.adv_paid then      -- a discount came while they were paying
      v_what := v_what || ', ' || public.push_inr(p_amount - (public.svc_sum(b) - b.adv_paid)) || ' more than the bill. Please give it back';
      update public.svc_bookings set cust_at = now(), cust_what = v_what where id = b.id;
    end if;
  else
    return jsonb_build_object('ok', false);
  end if;
  perform public.svc_log(b.id, 'Customer', v_what);
  return jsonb_build_object('ok', true);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 5. Photos: only the edge function "booking-photo" (service role)
-- -----------------------------------------------------------------------------
-- May this person add a photo here? p_by: booking, quote (the customer's token),
-- work (the worker's link and the booking), shop (the PIN was checked by the
-- edge function through verify_store_pin; p_key is the shop's address).
create or replace function public.svc_photo_who(p_by text, p_key text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  b     public.svc_bookings%rowtype;
  q     public.svc_quotes%rowtype;
  w     public.svc_team%rowtype;
  v_who text := case when p_by in ('booking', 'quote') then 'customer' when p_by = 'work' then 'worker' else 'shop' end;
  v_max integer := case when p_by in ('booking', 'quote') then 4 else 10 end;
begin
  if p_by in ('booking', 'quote') and coalesce(p_key, '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return null; end if;
  if p_by = 'quote' then
    select * into q from public.svc_quotes x where x.token = p_key::uuid and x.status in ('ask', 'sent');
    if not found then return null; end if;
    return jsonb_build_object('what', 'quote', 'id', q.id, 'slug', q.store_slug, 'who', v_who, 'left', v_max - jsonb_array_length(q.photos));
  elsif p_by = 'booking' then
    select * into b from public.svc_bookings x where x.token = p_key::uuid and (x.status in ('new', 'confirmed', 'going', 'working') or (x.status = 'unpaid' and x.hold_until > now()));
  elsif p_by = 'work' then
    select * into w from public.svc_team x where x.link_key = p_key and x.active;
    if not found then return null; end if;
    select * into b from public.svc_bookings x where x.id = p_id and x.worker_id = w.id and (x.status in ('confirmed', 'going', 'working') or (x.status = 'done' and x.done_at > now() - interval '2 days'));
  elsif p_by = 'shop' then
    select * into b from public.svc_bookings x where x.id = p_id and x.store_slug = p_key and x.status <> 'cancelled';
  end if;
  if b.id is null then return null; end if;
  return jsonb_build_object('what', 'booking', 'id', b.id, 'slug', b.store_slug, 'who', v_who,
    'left', v_max - (select count(*) from jsonb_array_elements(b.photos) x where x.value ->> 'by' = v_who));
end;
$fn$;

create or replace function public.svc_photo_add(p_what text, p_id uuid, p_who text, p_kind text, p_file text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_photo jsonb := jsonb_build_object('u', p_file, 'by', p_who, 'k', case when p_kind in ('before', 'after') and p_who <> 'customer' then p_kind when p_who = 'customer' then 'problem' else 'after' end, 'at', now());
begin
  if p_file !~ '^[A-Za-z0-9._/-]{10,200}$' then raise exception 'bad file' using errcode = '22023'; end if;
  if p_what = 'quote' then
    update public.svc_quotes set photos = photos || v_photo where id = p_id and jsonb_array_length(photos) < 8;
  else
    update public.svc_bookings set photos = photos || v_photo,
           cust_at = case when p_who = 'customer' then now() else cust_at end, cust_what = case when p_who = 'customer' then split_part(name, ' ', 1) || ' added a photo' else cust_what end
     where id = p_id and jsonb_array_length(photos) < 24;
    if found and p_who = 'worker' then perform public.svc_log(p_id, 'Team', 'Added a photo (' || (v_photo ->> 'k') || ')'); end if;
  end if;
  if not found then raise exception 'That is enough photos for one job.' using errcode = 'P0001'; end if;
end;
$fn$;

-- Takes a photo off. The customer and the worker only their own.
create or replace function public.svc_photo_off(p_what text, p_id uuid, p_who text, p_file text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if p_what = 'quote' then
    update public.svc_quotes q set photos = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(q.photos) with ordinality x where x.value ->> 'u' <> p_file)
     where q.id = p_id and exists (select 1 from jsonb_array_elements(q.photos) x where x.value ->> 'u' = p_file and (p_who = 'shop' or x.value ->> 'by' = p_who));
  else
    update public.svc_bookings b set photos = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.photos) with ordinality x where x.value ->> 'u' <> p_file)
     where b.id = p_id and exists (select 1 from jsonb_array_elements(b.photos) x where x.value ->> 'u' = p_file and (p_who = 'shop' or x.value ->> 'by' = p_who));
  end if;
  return found;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 6. Who may call what
-- -----------------------------------------------------------------------------
do $grants$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('svc_sum', 'svc_first', 'svc_quote_sum', 'svc_items', 'svc_tell', 'svc_left', 'svc_days', 'svc_quote_json', 'svc_ask', 'svc_quote', 'svc_quote_book',
       'svc_quote_answer', 'svc_quote_set', 'svc_lists_save', 'svc_add_event', 'svc_due_rows', 'svc_photo_who', 'svc_photo_add', 'svc_photo_off')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('svc_days', 'svc_ask', 'svc_quote', 'svc_quote_answer', 'svc_quote_set', 'svc_lists_save', 'svc_add_event') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end
$grants$;

commit;

-- Next: supabase/service-quotes-verify.sql (read-only).
