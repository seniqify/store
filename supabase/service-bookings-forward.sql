-- =============================================================================
--  Bookings for service businesses  --  FORWARD
--  2026-12-26. Run ONCE in the Supabase SQL editor, then service-bookings-verify.sql.
--  Safe to run again. Undo: service-bookings-ROLLBACK.sql.
--
--  For shops of the type "service" that choose how customers start:
--    visit   we go to them (AC repair, cleaning)
--    shop    they come to us (salon, clinic)
--  Every other shop, and a service shop that has not chosen, works as before.
--
--   1. The rules live in the shop's own settings (config.booking: mode, open,
--      close, off, gap, adv, auto, change, ahead); services are its products,
--      with mins (how long), pk (f fixed, s starts at, v visit charge, q ask for
--      a price) and again (months until the next one is due).
--   2. Free times come from every person's bookings, breaks, days off, what they
--      can do, the opening hours and the gap (svc_grid). A booking is made under
--      one lock per shop and always holds a person, so nobody is booked twice.
--   3. The customer's page is /booking/<token>: see, move, cancel, say yes to
--      extra work, pay, review. The token is the key; it is never listed.
--   4. Each person of the team has a secret link /work/<key>: their own jobs of
--      today and the next days, nothing about the shop's money.
--   5. A paid job becomes ONE delivered, paid row in orders, so Stats, Customers
--      and Reviews count it. No function or trigger that exists today changes.
--
--  No browser gets a table right: RLS is on, everything goes through functions.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null
     or to_regprocedure('public.dine_refused()') is null
     or to_regprocedure('public.push_enqueue(text,text,uuid,text,text,text,text,text,jsonb)') is null
     or to_regprocedure('public.push_inr(numeric)') is null
     or to_regprocedure('public.store_plan_paused(jsonb,timestamptz)') is null
     or to_regprocedure('public.submit_review(text,integer,integer,text,text,boolean)') is null then
    raise exception 'preflight: a function this file needs is missing -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.svc_team (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null references public.stores(slug) on delete cascade,
  name       text        not null,
  job        text        not null default '',
  phone      text        not null default '',
  skills     jsonb,                                   -- null: does every service; else ["12", "31"]
  off_dates  date[]      not null default '{}',
  link_key   text        not null default replace(gen_random_uuid()::text, '-', ''),
  active     boolean     not null default true,
  seen_at    timestamptz,
  created_at timestamptz not null default now(),
  constraint svc_team_name   check (char_length(name) between 1 and 40),
  constraint svc_team_skills check (skills is null or jsonb_typeof(skills) = 'array')
);
create unique index if not exists svc_team_link_uq on public.svc_team (link_key);
create index if not exists svc_team_slug_idx on public.svc_team (store_slug) where active;

create table if not exists public.svc_bookings (
  id           uuid        primary key default gen_random_uuid(),
  store_slug   text        not null references public.stores(slug) on delete cascade,
  no           integer     not null,
  token        uuid        not null default gen_random_uuid(),
  mode         text        not null,
  status       text        not null default 'new',
  hold_until   timestamptz,                           -- unpaid: the time is kept until then
  src          text        not null default 'page',   -- page, owner, old (a job from before PocketLink)
  name         text        not null,
  phone        text        not null default '',
  address      text        not null default '',
  note         text        not null default '',
  lines        jsonb       not null default '[]'::jsonb,  -- [{id, name, price, pk, mins}]
  extras       jsonb       not null default '[]'::jsonb,  -- [{k, name, price, ok}]  ok: null = waiting
  start_at     timestamptz not null,
  mins         integer     not null,
  worker_id    uuid        references public.svc_team(id) on delete set null,
  asked_worker boolean     not null default false,    -- the customer chose this person
  adv_due      numeric     not null default 0,
  adv_paid     numeric     not null default 0,
  adv_ref      text,
  adv_back_at  timestamptz,
  rz_order     text,
  rz_kind      text,
  paid_at      timestamptz,
  paid_how     text,
  paid_ref     text,
  said_at      timestamptz,                           -- the customer says it is paid
  said_how     text,
  cash_with    uuid        references public.svc_team(id) on delete set null,
  cash_got_at  timestamptz,
  order_id     uuid,
  stars        integer,
  why          text,
  cancelled_by text,
  log          jsonb       not null default '[]'::jsonb,
  cust_at      timestamptz,                           -- the customer's last change, and what it was
  cust_what    text,
  seen_at      timestamptz,
  ip_h         text,
  created_at   timestamptz not null default now(),
  confirmed_at timestamptz,
  going_at     timestamptz,
  started_at   timestamptz,
  done_at      timestamptz,
  cancelled_at timestamptz,
  constraint svc_bookings_mode   check (mode in ('visit', 'shop')),
  constraint svc_bookings_status check (status in ('unpaid', 'new', 'confirmed', 'going', 'working', 'done', 'cancelled')),
  constraint svc_bookings_src    check (src in ('page', 'owner', 'old')),
  constraint svc_bookings_how    check (paid_how is null or paid_how in ('cash', 'upi', 'card', 'online')),
  constraint svc_bookings_mins   check (mins between 15 and 4800),
  constraint svc_bookings_money  check (adv_due >= 0 and adv_paid >= 0),
  constraint svc_bookings_no_uq  unique (store_slug, no)
);
create unique index if not exists svc_bookings_token_uq on public.svc_bookings (token);
create index if not exists svc_bookings_when_idx  on public.svc_bookings (store_slug, start_at);
create index if not exists svc_bookings_phone_idx on public.svc_bookings (store_slug, phone);
create index if not exists svc_bookings_worker_idx on public.svc_bookings (worker_id, start_at);

create table if not exists public.svc_breaks (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null references public.stores(slug) on delete cascade,
  worker_id  uuid        not null references public.svc_team(id) on delete cascade,
  start_at   timestamptz not null,
  mins       integer     not null,
  note       text        not null default 'Break',
  constraint svc_breaks_mins check (mins between 15 and 720)
);
create index if not exists svc_breaks_when_idx on public.svc_breaks (store_slug, start_at);

create table if not exists public.svc_reminders (
  store_slug text        not null references public.stores(slug) on delete cascade,
  phone      text        not null,
  service_id text        not null,
  sent_at    timestamptz not null default now(),
  primary key (store_slug, phone, service_id)
);

alter table public.svc_team      enable row level security;
alter table public.svc_bookings  enable row level security;
alter table public.svc_breaks    enable row level security;
alter table public.svc_reminders enable row level security;
revoke all on public.svc_team, public.svc_bookings, public.svc_breaks, public.svc_reminders from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The rules and the services, read safely from the shop's settings
-- -----------------------------------------------------------------------------
create or replace function public.svc_int(p jsonb, p_key text, p_lo integer, p_hi integer, p_def integer)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case when jsonb_typeof(p -> p_key) = 'number'
              then greatest(p_lo, least(p_hi, round(least(greatest((p ->> p_key)::numeric, -1000000), 1000000))::integer))
              else p_def end;
$fn$;

-- mode is null when the shop takes no bookings.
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
  v_mode  text := case when p_cfg ->> 'businessType' = 'service' and b ->> 'mode' in ('visit', 'shop') then b ->> 'mode' end;
begin
  if v_close <= v_open then v_open := 600; v_close := 1200; end if;
  select coalesce(jsonb_agg(distinct (x.value)::text::integer), '[]'::jsonb) into v_off
    from jsonb_array_elements(case when jsonb_typeof(b -> 'off') = 'array' then b -> 'off' else '[]'::jsonb end) x
   where x.value::text ~ '^[0-6]$';
  return jsonb_build_object(
    'mode', v_mode, 'open', v_open, 'close', v_close, 'off', v_off,
    'gap', public.svc_int(b, 'gap', 0, 120, case when v_mode = 'visit' then 30 else 0 end),
    'adv', public.svc_int(b, 'adv', 0, 5000, 0),
    'auto', coalesce(b -> 'auto' = 'true'::jsonb, false),
    'change', public.svc_int(b, 'change', 0, 72, 3),
    'ahead', public.svc_int(b, 'ahead', 1, 60, 30));
end;
$fn$;

-- How a service is priced: f fixed, s starts at, v visit charge, q ask first. A
-- service from before bookings has no pk: one without a price, or with a rate
-- ("per sq ft"), cannot be booked at a price, the others start at theirs.
-- src/utils/booking.js (priceKind) says the same.
create or replace function public.svc_pk(p jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case when p ->> 'pk' in ('f', 's', 'v', 'q') then p ->> 'pk'
              when jsonb_typeof(p -> 'price') is distinct from 'number' or (p ->> 'price')::numeric <= 0 then 'q'
              when lower(regexp_replace(coalesce(p ->> 'unit', ''), '\s+', '', 'g')) not in ('', 'perpiece') then 'q'
              else 's' end;
$fn$;

-- The chosen services as the shop sells them now: price, how long. The browser
-- sends only the ids, never a price.
create or replace function public.svc_lines(p_cfg jsonb, p_ids jsonb)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_id    text;
  s       jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_price numeric;
begin
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) not between 1 and 8 then
    raise exception 'Choose 1 to 8 services.' using errcode = 'P0001';
  end if;
  for v_id in select distinct x.value from jsonb_array_elements_text(p_ids) x loop
    select p.value into s
      from jsonb_array_elements(case when jsonb_typeof(p_cfg -> 'products') = 'array' then p_cfg -> 'products' else '[]'::jsonb end) p
     where p.value ->> 'id' = v_id limit 1;
    if s is null or s -> 'inStock' = 'false'::jsonb then
      raise exception 'A service you chose is not offered now. Please choose again.' using errcode = 'P0001';
    end if;
    if public.svc_pk(s) = 'q' then
      raise exception '% has no fixed price. Please ask for a price first.', left(s ->> 'name', 60) using errcode = 'P0001';
    end if;
    v_price := case when jsonb_typeof(s -> 'price') = 'number' then greatest(0, least(1000000, (s ->> 'price')::numeric)) else 0 end;
    v_lines := v_lines || jsonb_build_object('id', v_id, 'name', left(coalesce(s ->> 'name', 'Service'), 80), 'price', v_price,
      'pk', public.svc_pk(s), 'mins', public.svc_int(s, 'mins', 15, 600, 60));
  end loop;
  return v_lines;
end;
$fn$;

create or replace function public.svc_mins(p_lines jsonb)
returns integer language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(sum((x.value ->> 'mins')::integer), 60)::integer from jsonb_array_elements(p_lines) x; $fn$;

create or replace function public.svc_ids(p_lines jsonb)
returns text[] language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(array_agg(x.value ->> 'id'), '{}') from jsonb_array_elements(p_lines) x; $fn$;

-- What the job costs: the services and the extra work the customer said yes to.
create or replace function public.svc_total(p_lines jsonb, p_extras jsonb)
returns numeric language sql immutable set search_path = public, pg_temp
as $fn$
  select coalesce((select sum((x.value ->> 'price')::numeric) from jsonb_array_elements(p_lines) x), 0)
       + coalesce((select sum((x.value ->> 'price')::numeric) from jsonb_array_elements(p_extras) x where x.value -> 'ok' = 'true'::jsonb), 0);
$fn$;

create or replace function public.svc_at(p_day text, p_min integer)
returns timestamptz language plpgsql stable set search_path = public, pg_temp
as $fn$
begin
  if coalesce(p_day, '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' or p_min is null or p_min not between 0 and 1439 then
    raise exception 'Please choose a day and a time.' using errcode = 'P0001';
  end if;
  begin
    return (p_day::date + make_interval(mins => p_min)) at time zone 'Asia/Kolkata';
  exception when datetime_field_overflow or invalid_datetime_format then
    raise exception 'Please choose a day and a time.' using errcode = 'P0001';
  end;
end;
$fn$;

create or replace function public.svc_when(p timestamptz)
returns text language sql stable set search_path = public, pg_temp
as $fn$
  select trim(to_char(p at time zone 'Asia/Kolkata', 'Dy')) || ' ' || to_char(p at time zone 'Asia/Kolkata', 'FMDD Mon') || ', '
      || to_char(p at time zone 'Asia/Kolkata', 'FMHH12:MI am');
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Free times
-- -----------------------------------------------------------------------------
-- When is each person taken? A finished job frees the rest of its time; an
-- unpaid one holds its time for 15 minutes only.
create or replace function public.svc_busy(p_slug text, p_from timestamptz, p_to timestamptz, p_gap integer, p_skip uuid)
returns table (worker_id uuid, a timestamptz, z timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select b.worker_id, b.start_at - make_interval(mins => p_gap), b.start_at + make_interval(mins => b.mins + p_gap)
    from public.svc_bookings b
   where b.store_slug = p_slug and b.worker_id is not null and b.id is distinct from p_skip
     and b.start_at < p_to + interval '1 day' and b.start_at > p_from - interval '4 days'
     and (b.status in ('new', 'confirmed', 'going', 'working') or (b.status = 'unpaid' and b.hold_until > now()))
  union all
  select k.worker_id, k.start_at, k.start_at + make_interval(mins => k.mins)
    from public.svc_breaks k
   where k.store_slug = p_slug and k.start_at < p_to + interval '1 day' and k.start_at > p_from - interval '1 day';
$fn$;

-- Every half hour of every day: how many people are free for it.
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
     where not (p_rules -> 'off') @> to_jsonb(extract(dow from x.d)::integer)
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

-- The person for a job: the one asked for, else the free one with the fewest
-- jobs that day.
create or replace function public.svc_pick(p_slug text, p_ids text[], p_start timestamptz, p_mins integer, p_gap integer, p_worker uuid, p_skip uuid)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select w.id from public.svc_team w
   where w.store_slug = p_slug and w.active and (p_worker is null or w.id = p_worker)
     and (p_worker is not null or w.skills is null or not exists (select 1 from unnest(p_ids) i where not w.skills ? i))
     and not (p_start at time zone 'Asia/Kolkata')::date = any (w.off_dates)
     and not exists (select 1 from public.svc_busy(p_slug, p_start, p_start, p_gap, p_skip) b
                      where b.worker_id = w.id and b.a < p_start + make_interval(mins => p_mins) and b.z > p_start)
   order by (select count(*) from public.svc_bookings x where x.worker_id = w.id and x.status <> 'cancelled'
                and (x.start_at at time zone 'Asia/Kolkata')::date = (p_start at time zone 'Asia/Kolkata')::date), w.created_at, w.id
   limit 1;
$fn$;

-- One lock per shop: two people can never take the same half hour.
create or replace function public.svc_lock(p_slug text)
returns void language sql volatile set search_path = public, pg_temp
as $fn$ select pg_advisory_xact_lock(hashtextextended('svc:' || p_slug, 0)); $fn$;

-- -----------------------------------------------------------------------------
-- 4. What a booking looks like: to the customer, the shop, a worker
-- -----------------------------------------------------------------------------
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
      'lines', b.lines, 'start', b.start_at, 'mins', b.mins, 'total', public.svc_total(b.lines, b.extras),
      'extras', case when p_for = 'customer' then (select coalesce(jsonb_agg(x.value), '[]'::jsonb) from jsonb_array_elements(b.extras) x where x.value -> 'ok' is distinct from 'false'::jsonb) else b.extras end,
      'advDue', case when b.adv_paid > 0 then 0 else b.adv_due end, 'advPaid', b.adv_paid, 'advBack', b.adv_back_at,
      'toPay', case when b.paid_at is not null or b.status = 'cancelled' then 0 else greatest(0, public.svc_total(b.lines, b.extras) - b.adv_paid) end,
      'paidAt', b.paid_at, 'how', b.paid_how, 'said', b.said_at, 'saidHow', b.said_how, 'doneAt', b.done_at, 'stars', b.stars,
      'why', b.why, 'by', b.cancelled_by, 'hold', b.hold_until, 'asked', b.asked_worker,
      'worker', (select jsonb_build_object('id', w.id, 'name', w.name, 'job', w.job) from public.svc_team w where w.id = b.worker_id))
    || case when p_for = 'customer' then jsonb_build_object('phone', b.phone, 'rzWait', b.rz_order is not null)
            when p_for = 'worker' then jsonb_build_object('id', b.id, 'phone', b.phone)
            else jsonb_build_object('id', b.id, 'phone', b.phone, 'token', b.token, 'src', b.src, 'log', b.log, 'at', b.created_at,
                   'cashWith', b.cash_with, 'cashGot', b.cash_got_at, 'rzWait', b.rz_order is not null,
                   'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end) end;
$fn$;

create or replace function public.svc_shop_json(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('slug', s.slug, 'name', s.config ->> 'businessName', 'logo', s.config -> 'logo', 'logoEmoji', s.config -> 'logoEmoji',
           'color', s.config -> 'theme' ->> 'primary', 'dark', s.config -> 'theme' ->> 'primaryDark', 'phone', s.config ->> 'whatsappNumber',
           'address', s.config ->> 'address', 'city', s.config ->> 'city', 'upi', s.config ->> 'upi',
           'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = s.slug and a.status = 'connected'),
           'rules', public.svc_rules(s.config))
    from public.stores s where s.slug = p_slug;
$fn$;

create or replace function public.svc_say(p_slug text, p_title text, p_body text, p_tag text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.push_enqueue(p_slug, 'owner', null, 'order', p_title, p_body, '/' || p_slug || '/manage?tab=bookings', p_tag, '{}'::jsonb);
exception when others then
  raise warning 'svc_say: %', sqlerrm;      -- an alert must never stop a booking
end;
$fn$;

create or replace function public.svc_what(b public.svc_bookings)
returns text language sql immutable set search_path = public, pg_temp
as $fn$
  select coalesce(b.lines -> 0 ->> 'name', 'Booking') || case when jsonb_array_length(b.lines) > 1 then ' +' || (jsonb_array_length(b.lines) - 1) || ' more' else '' end;
$fn$;

create or replace function public.svc_log(p_id uuid, p_who text, p_what text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $fn$
  update public.svc_bookings
     set log = case when jsonb_array_length(log) >= 60 then log - 0 else log end
               || jsonb_build_object('at', now(), 'who', left(coalesce(p_who, ''), 40), 'what', left(p_what, 160))
   where id = p_id;
$fn$;

-- -----------------------------------------------------------------------------
-- 5. The money: a paid job becomes one order row
-- -----------------------------------------------------------------------------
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
  v_id    uuid := gen_random_uuid();
begin
  select * into b from public.svc_bookings x where x.id = p_id for update;
  if b.order_id is not null then return; end if;
  v_total := public.svc_total(b.lines, b.extras);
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
  update public.orders set status = 'delivered', items = v_items, subtotal = v_total, total = v_total where id = v_id;
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when p_how = 'online' then 'razorpay' else 'seller' end,
                           payment_ref = p_ref where id = v_id and paid is not true;
  update public.orders set payment_method = p_how where id = v_id;
  update public.svc_bookings set order_id = v_id where id = p_id;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 6. The customer
-- -----------------------------------------------------------------------------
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
    'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected'),
    'next', case when v_next.d is null then null else jsonb_build_object('d', v_next.d, 'm', v_next.m) end,
    'team', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'job', w.job, 'skills', w.skills) order by w.created_at, w.id), '[]'::jsonb)
               from public.svc_team w where w.store_slug = p_slug and w.active));
end;
$fn$;

-- [{d, closed, t: [free minutes], x: [taken minutes]}]
create or replace function public.svc_slots(p_slug text, p_ids jsonb, p_worker uuid default null, p_from date default null, p_days integer default 14, p_token uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb;
  r       jsonb;
  v_lines jsonb;
  v_skip  uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_from  date := greatest(coalesce(p_from, v_today), v_today);
  v_days  integer := greatest(1, least(coalesce(p_days, 14), 14));
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if v_cfg is null or r ->> 'mode' is null then return '[]'::jsonb; end if;
  if p_token is not null then
    -- Moving a booking: its own services, and its own time counts as free.
    select b.id, b.lines into v_skip, v_lines from public.svc_bookings b where b.token = p_token and b.store_slug = p_slug;
  end if;
  v_lines := coalesce(v_lines, public.svc_lines(v_cfg, p_ids));
  return (
    select coalesce(jsonb_agg(jsonb_build_object('d', q.d, 'closed', q.closed, 't', q.t, 'x', q.x) order by q.d), '[]'::jsonb)
      from (select y.d, (r -> 'off') @> to_jsonb(extract(dow from y.d)::integer) or y.d > v_today + (r ->> 'ahead')::integer as closed,
                   coalesce(jsonb_agg(g.m order by g.m) filter (where g.free > 0), '[]'::jsonb) as t,
                   coalesce(jsonb_agg(g.m order by g.m) filter (where g.free = 0), '[]'::jsonb) as x
              from (select v_from + i as d from generate_series(0, v_days - 1) i) y
              left join public.svc_grid(p_slug, r, public.svc_ids(v_lines), public.svc_mins(v_lines), p_worker, v_from, v_days, v_skip) g on g.d = y.d
             group by y.d) q);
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
           'canReview', b.order_id is not null and b.stars is null and b.phone <> '')
    from public.svc_bookings b join public.stores s on s.slug = b.store_slug
   where b.token = p_token and coalesce(s.config ->> 'adminStatus', '') <> 'deleted';
$fn$;

-- The customer: move, cancel, extra (yes / no), said (I paid), review.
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
    if r ->> 'mode' is null then raise exception 'Please call the shop to change your time.' using errcode = 'P0001'; end if;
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

-- -----------------------------------------------------------------------------
-- 7. The work itself: the shop, or the person doing it
-- -----------------------------------------------------------------------------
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
    if public.svc_total(b.lines, b.extras) - b.adv_paid <= 0 then
      update public.svc_bookings set paid_at = now(), paid_how = case when b.adv_paid > 0 then 'online' else 'cash' end, cash_got_at = now() where id = b.id;
      if b.adv_paid > 0 then perform public.svc_bill(b.id, 'online', b.adv_ref); end if;
    end if;
  elsif p_action = 'paid' then
    v_how := p ->> 'how';
    if v_how is null or v_how not in ('cash', 'upi', 'card') then raise exception 'Paid by: cash, UPI or card.' using errcode = '22023'; end if;
    if b.status <> 'done' or b.paid_at is not null then raise exception 'Finish the work first, or it is already paid.' using errcode = 'P0001'; end if;
    update public.svc_bookings set paid_at = now(), paid_how = v_how, cash_with = case when v_how = 'cash' then p_worker end,
           cash_got_at = case when v_how = 'cash' and p_worker is null then now() end where id = b.id;
    perform public.svc_bill(b.id, v_how, null);
    v_what := public.push_inr(public.svc_total(b.lines, b.extras) - b.adv_paid) || ' received, ' || case v_how when 'upi' then 'UPI' else v_how end;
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
-- 8. The owner (dashboard PIN). A wrong PIN returns dine_refused(), never raises:
--    raising would undo the count of wrong tries.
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
                 from public.svc_breaks k where k.store_slug = p_slug and k.start_at > now() - interval '7 days'));
$fn$;

create or replace function public.svc_board(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  return public.svc_board_json(p_slug);
end;
$fn$;

-- Small, for every screen of the dashboard: what waits for the owner.
create or replace function public.svc_alerts(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'no', b.no, 'name', b.name, 'what', public.svc_what(b), 'start', b.start_at,
            'kind', case when b.status = 'new' then 'new' else 'news' end,
            'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end, 'at', greatest(b.created_at, b.cust_at)) order by greatest(b.created_at, b.cust_at) desc), '[]'::jsonb)
            from public.svc_bookings b
           where b.store_slug = p_slug and b.start_at > now() - interval '45 days'
             and (b.status = 'new' or (b.cust_at > now() - interval '3 days' and (b.seen_at is null or b.seen_at < b.cust_at))));
end;
$fn$;

create or replace function public.svc_set(p_slug text, p_hashed_pin text, p_id uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b public.svc_bookings%rowtype;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  perform public.svc_lock(p_slug);
  if not exists (select 1 from public.svc_bookings x where x.id = p_id and x.store_slug = p_slug) then
    raise exception 'This booking was not found.' using errcode = 'P0002';
  end if;
  perform public.svc_do(p_id, p_action, coalesce(p, '{}'::jsonb), 'Shop', null);
  select * into b from public.svc_bookings x where x.id = p_id;
  return public.svc_json(b, 'shop');
end;
$fn$;

-- A booking the owner writes down (a phone call, a walk-in), a break, or an old
-- customer's last job ("old": only for the reminders).
create or replace function public.svc_add(p_slug text, p_hashed_pin text, p_kind text, p jsonb)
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
  v_ask    uuid;
  v_worker uuid;
  v_name   text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_phone  text := right(regexp_replace(coalesce(p ->> 'phone', ''), '\D', '', 'g'), 10);
  b        public.svc_bookings%rowtype;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.svc_rules(v_cfg);
  if r ->> 'mode' is null then raise exception 'Turn bookings on first, in Settings.' using errcode = 'P0001'; end if;
  perform public.svc_lock(p_slug);
  if coalesce(p ->> 'worker', '') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select w.id into v_ask from public.svc_team w where w.id = (p ->> 'worker')::uuid and w.store_slug = p_slug and w.active;
    if v_ask is null then raise exception 'This person is not in your team now.' using errcode = 'P0001'; end if;
  end if;
  v_start := public.svc_at(p ->> 'd', case when jsonb_typeof(p -> 'm') = 'number' then (p ->> 'm')::numeric::integer end);

  if p_kind = 'break' then
    v_mins := public.svc_int(p, 'mins', 15, 720, 60);
    if v_ask is null then raise exception 'Whose break is it?' using errcode = 'P0001'; end if;
    if exists (select 1 from public.svc_busy(p_slug, v_start, v_start, 0, null) k where k.worker_id = v_ask and k.a < v_start + make_interval(mins => v_mins) and k.z > v_start) then
      raise exception 'There is already a job or a break at that time.' using errcode = 'P0001';
    end if;
    insert into public.svc_breaks (store_slug, worker_id, start_at, mins, note)
    values (p_slug, v_ask, v_start, v_mins, coalesce(nullif(left(btrim(coalesce(p ->> 'note', '')), 40), ''), 'Break'));
    return public.svc_board_json(p_slug);
  end if;

  if char_length(v_name) not between 2 and 60 then raise exception 'Write the customer''s name.' using errcode = 'P0001'; end if;
  if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
  v_lines := public.svc_lines(v_cfg, p -> 'ids');
  v_mins  := public.svc_mins(v_lines);
  if p_kind = 'old' then
    if v_phone = '' then raise exception 'The mobile number is needed to remind them.' using errcode = 'P0001'; end if;
    if v_start > now() then raise exception 'Choose a day that is over.' using errcode = 'P0001'; end if;
    insert into public.svc_bookings (store_slug, no, mode, status, src, name, phone, lines, start_at, mins, done_at, paid_at, paid_how, cash_got_at)
    values (p_slug, (select coalesce(max(x.no), 100) + 1 from public.svc_bookings x where x.store_slug = p_slug), r ->> 'mode', 'done', 'old', v_name, v_phone, v_lines, v_start, v_mins, v_start, v_start, 'cash', v_start);
    return public.svc_board_json(p_slug);
  end if;
  if p_kind <> 'booking' then raise exception 'Unknown kind.' using errcode = '22023'; end if;
  if v_start < now() - interval '1 day' then raise exception 'That time is already over.' using errcode = 'P0001'; end if;
  v_worker := public.svc_pick(p_slug, public.svc_ids(v_lines), v_start, v_mins, 0, v_ask, null);
  if v_worker is null then raise exception 'Nobody is free at that time. Choose another time.' using errcode = 'P0001'; end if;
  insert into public.svc_bookings (store_slug, no, mode, status, src, name, phone, address, note, lines, start_at, mins, worker_id, confirmed_at, seen_at)
  values (p_slug, (select coalesce(max(x.no), 100) + 1 from public.svc_bookings x where x.store_slug = p_slug), r ->> 'mode', 'confirmed', 'owner',
          v_name, v_phone, left(btrim(coalesce(p ->> 'addr', '')), 300), left(btrim(coalesce(p ->> 'note', '')), 300), v_lines, v_start, v_mins, v_worker, now(), now())
  returning * into b;
  perform public.svc_log(b.id, 'Shop', 'Added by the shop');
  return public.svc_board_json(p_slug) || jsonb_build_object('added', b.id);
end;
$fn$;

create or replace function public.svc_break_off(p_slug text, p_hashed_pin text, p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  delete from public.svc_breaks k where k.id = p_id and k.store_slug = p_slug;
  return public.svc_board_json(p_slug);
end;
$fn$;

-- The team: add, set (name, job, phone, skills), off (a day off, on or off),
-- remove, newlink (the old work link stops working).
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
      if v_n > 0 then raise exception '% has % that day. Move % first.', split_part(w.name, ' ', 1), case v_n when 1 then '1 job' else v_n || ' jobs' end, case v_n when 1 then 'it' else 'them' end using errcode = 'P0001'; end if;
      update public.svc_team set off_dates = array_append(array(select o from unnest(off_dates) o where o >= (now() at time zone 'Asia/Kolkata')::date), v_day) where id = w.id;
    end if;
  elsif p_action = 'remove' then
    if (select count(*) from public.svc_team x where x.store_slug = p_slug and x.active) <= 1 then
      raise exception 'Keep at least one person: bookings need somebody to do the work.' using errcode = 'P0001';
    end if;
    select count(*) into v_n from public.svc_bookings b where b.worker_id = w.id and b.status in ('new', 'confirmed', 'going', 'working');
    if v_n > 0 then raise exception '% still has %. Give % to somebody else first.', split_part(w.name, ' ', 1), case v_n when 1 then '1 job' else v_n || ' jobs' end, case v_n when 1 then 'it' else 'them' end using errcode = 'P0001'; end if;
    update public.svc_team set active = false, link_key = replace(gen_random_uuid()::text, '-', '') where id = w.id;
  elsif p_action = 'newlink' then
    update public.svc_team set link_key = replace(gen_random_uuid()::text, '-', ''), seen_at = null where id = w.id;
  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  return public.svc_board_json(p_slug);
end;
$fn$;

-- Whose next service is due? The last time each customer had each service, plus
-- the months the shop set on it. Not when it is booked again, or reminded in the
-- last 30 days.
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
    with again as (
      select p.value ->> 'id' as id, left(p.value ->> 'name', 80) as name, public.svc_int(p.value, 'again', 0, 36, 0) as months
        from public.stores s, jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p
       where s.slug = p_slug and public.svc_int(p.value, 'again', 0, 36, 0) > 0
    ), last as (
      select distinct on (b.phone, a.id) b.phone, b.name as who, a.id, a.name, a.months, b.done_at
        from public.svc_bookings b, jsonb_array_elements(b.lines) l join again a on a.id = l.value ->> 'id'
       where b.store_slug = p_slug and b.status = 'done' and b.phone <> '' and b.done_at > now() - interval '3 years'
       order by b.phone, a.id, b.done_at desc
    ), due as (
      select l.* from last l
       where l.done_at + make_interval(months => l.months) <= now() + interval '7 days'
         and not exists (select 1 from public.svc_bookings n where n.store_slug = p_slug and n.phone = l.phone and n.status in ('new', 'confirmed', 'going', 'working')
                            and exists (select 1 from jsonb_array_elements(n.lines) x where x.value ->> 'id' = l.id))
         and not exists (select 1 from public.svc_reminders m where m.store_slug = p_slug and m.phone = l.phone and m.service_id = l.id and m.sent_at > now() - interval '30 days')
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'months', q.months, 'people', q.people) order by q.n desc, q.name), '[]'::jsonb)
      from (select d.id, d.name, d.months, count(*) as n,
                   jsonb_agg(jsonb_build_object('name', d.who, 'phone', d.phone, 'last', d.done_at) order by d.done_at) as people
              from due d group by d.id, d.name, d.months) q);
end;
$fn$;

create or replace function public.svc_due_sent(p_slug text, p_hashed_pin text, p_phone text, p_service text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then perform public.dine_refused(); return false; end if;
  insert into public.svc_reminders (store_slug, phone, service_id) values (p_slug, right(p_phone, 10), left(p_service, 80))
  on conflict (store_slug, phone, service_id) do update set sent_at = now();
  return true;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 9. One person's work list (their secret link)
-- -----------------------------------------------------------------------------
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
    'cash', (select coalesce(sum(public.svc_total(b.lines, b.extras) - b.adv_paid), 0) from public.svc_bookings b where b.cash_with = w.id and b.cash_got_at is null),
    'jobs', (select coalesce(jsonb_agg(public.svc_json(b, 'worker') order by b.start_at), '[]'::jsonb) from public.svc_bookings b
              where b.worker_id = w.id and b.status in ('confirmed', 'going', 'working', 'done')
                and (b.status in ('going', 'working')
                     or (b.start_at at time zone 'Asia/Kolkata')::date between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date + 7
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
  perform public.svc_do(p_id, p_action, coalesce(p, '{}'::jsonb), split_part(w.name, ' ', 1), w.id);
  return public.svc_work(p_key);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 10. Online payment: only the edge function "booking-pay" (service role)
-- -----------------------------------------------------------------------------
-- What is to be paid on this booking right now, decided here and never by the
-- browser: the advance, or the bill once the work is done.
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
  if b.status = 'unpaid' and b.adv_paid <= 0 and b.hold_until > now() then
    v_kind := 'advance'; v_amt := b.adv_due;
  elsif b.status = 'done' and b.paid_at is null then
    v_kind := 'bill'; v_amt := public.svc_total(b.lines, b.extras) - b.adv_paid;
  end if;
  return jsonb_build_object('id', b.id, 'slug', b.store_slug, 'no', b.no, 'kind', v_kind, 'amount', v_amt, 'rz_order', b.rz_order, 'rz_kind', b.rz_kind);
end;
$fn$;

create or replace function public.svc_pay_started(p_id uuid, p_kind text, p_order text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $fn$
  update public.svc_bookings set rz_order = p_order, rz_kind = p_kind,
         hold_until = case when status = 'unpaid' then greatest(hold_until, now() + interval '10 minutes') else hold_until end where id = p_id;
$fn$;

-- The money is in (checked with Razorpay by the edge function). Once per payment.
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
    if b.adv_paid > 0 or p_amount <> b.adv_due then return jsonb_build_object('ok', false, 'why', 'amount'); end if;
    update public.svc_bookings set adv_paid = p_amount, adv_ref = p_ref, rz_order = null, rz_kind = null, hold_until = null where id = b.id;
    if b.status = 'unpaid' then
      -- The time was kept while they paid; if it ran out and somebody took it,
      -- the shop sees it as new and picks a time with the customer.
      v_worker := public.svc_pick(b.store_slug, public.svc_ids(b.lines), b.start_at, b.mins, (r ->> 'gap')::integer, b.worker_id, b.id);
      update public.svc_bookings set status = case when v_worker is not null and (r ->> 'auto')::boolean then 'confirmed' else 'new' end,
             confirmed_at = case when v_worker is not null and (r ->> 'auto')::boolean then now() end,
             worker_id = v_worker, cust_at = case when v_worker is null then now() end,
             cust_what = case when v_worker is null then 'Paid the advance, but the time was taken meanwhile. Choose a new time.' end where id = b.id;
      perform public.svc_say(b.store_slug, 'New booking ' || chr(183) || ' ' || public.svc_when(b.start_at),
        split_part(b.name, ' ', 1) || ', ' || public.svc_what(b) || ', ' || public.push_inr(p_amount) || ' advance paid', 'svc-' || b.id);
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
    if p_amount <> public.svc_total(b.lines, b.extras) - b.adv_paid then return jsonb_build_object('ok', false, 'why', 'amount'); end if;
    update public.svc_bookings set paid_at = now(), paid_how = 'online', paid_ref = p_ref, rz_order = null, rz_kind = null where id = b.id;
    perform public.svc_bill(b.id, 'online', p_ref);
    v_what := public.push_inr(p_amount) || ' paid online';
  else
    return jsonb_build_object('ok', false);
  end if;
  perform public.svc_log(b.id, 'Customer', v_what);
  return jsonb_build_object('ok', true);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 11. Who may call what
-- -----------------------------------------------------------------------------
do $grants$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname ~ '^svc_'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('svc_shop', 'svc_slots', 'svc_book', 'svc_booking', 'svc_change',
                  'svc_board', 'svc_alerts', 'svc_set', 'svc_add', 'svc_break_off', 'svc_team_save', 'svc_due', 'svc_due_sent',
                  'svc_work', 'svc_work_set') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end
$grants$;

commit;

-- Next: supabase/service-bookings-verify.sql (read-only).
