-- =============================================================================
--  Hotel and lodge: room bookings and the front desk  --  FORWARD
--  2026-12-26. Run ONCE in the Supabase SQL editor, then hotel-rooms-verify.sql.
--  Safe to run again. Undo: hotel-rooms-ROLLBACK.sql.
--
--  For a restaurant shop that turns "Hotel rooms" on (config.stay.on). Every
--  other shop works as before; no function or trigger that exists today changes.
--
--   1. Room types, room numbers, prices and rules live in the shop's own
--      settings (config.stay). The browser never sends a price that counts: the
--      server works it out again and refuses when it is different.
--   2. stay_nights has one row per room and night (primary key), so a room can
--      never be given to two guests for the same night.
--   3. The hotel's day ends at 5 in the morning: a guest who arrives at 1 am
--      still books and pays for the night before.
--   4. The guest's page is /stay/<token>: see, pay, cancel, ask for things in
--      the room, see the bill. The token is the key; it is never listed.
--   5. Food goes through the restaurant part (the room's own menu card): the
--      open food bill of the room is shown inside the stay's bill and is settled
--      with it at check-out.
--   6. A finished stay becomes ONE delivered, paid row in orders, so Stats,
--      Payments and Reviews count it.
--
--  Of an ID only the kind and the last 4 characters are kept, never a photo.
--  No browser gets a table right: RLS is on, everything goes through functions.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null
     or to_regprocedure('public.dine_refused()') is null
     or to_regprocedure('public.dine_totals(uuid)') is null
     or to_regprocedure('public.dine_bill_lines(uuid)') is null
     or to_regprocedure('public.dine_bill_order(uuid,text)') is null
     or to_regprocedure('public.dine_note(text,text,text,text,text,numeric)') is null
     or to_regprocedure('public.dine_new_code()') is null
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
create table if not exists public.stay_bookings (
  id           uuid        primary key default gen_random_uuid(),
  store_slug   text        not null references public.stores(slug) on delete cascade,
  no           integer     not null,
  token        uuid        not null default gen_random_uuid(),
  status       text        not null default 'booked',
  hold_until   timestamptz,                            -- unpaid: the room is kept until then
  src          text        not null default 'page',
  name         text        not null,
  phone        text        not null default '',
  city         text        not null default '',
  others       text        not null default '',
  guests       integer     not null default 1,
  from_d       date        not null,
  to_d         date        not null,                   -- the morning they leave
  rooms        text[]      not null,
  nights       jsonb       not null default '[]'::jsonb,   -- [["101", "2026-12-28", 1800], ...] what each night costs
  rate         numeric,                                -- a price of its own, per room and night
  beds         integer     not null default 0,
  bed_price    numeric     not null default 0,
  bf_price     numeric,                                -- breakfast, per person and day; null = not taken
  pick_from    text,
  pick_price   numeric     not null default 0,
  gst_rate     numeric     not null default 0,         -- already inside the prices
  extras       jsonb       not null default '[]'::jsonb,   -- [{id, t, amt}]
  pays         jsonb       not null default '[]'::jsonb,   -- [{how, amt, at, ref}]  amt below 0: given back
  adv_due      numeric     not null default 0,         -- the first part that was asked for
  keep         numeric     not null default 0,         -- cancelled: what the hotel keeps
  eta          text        not null default '',
  note         text        not null default '',
  kyc          jsonb,                                  -- {t: 'Aadhaar', no: '1234'} last 4 only
  asks         jsonb       not null default '[]'::jsonb,   -- [{k, t, at, done}]
  leave_at     timestamptz,                            -- the guest asked for the bill
  leave_t      text,
  said_at      timestamptz,                            -- the guest says this much is paid by UPI
  said_amt     numeric,
  food         jsonb       not null default '[]'::jsonb,   -- the food bills as they were at check-out
  later        boolean     not null default false,     -- left, somebody pays later
  rz_order     text,
  rz_kind      text,
  order_id     uuid,
  stars        integer,
  why          text,
  cancelled_by text,
  log          jsonb       not null default '[]'::jsonb,
  cust_at      timestamptz,                            -- the guest's last change, and what it was
  cust_what    text,
  seen_at      timestamptz,
  ip_h         text,
  created_at   timestamptz not null default now(),
  in_at        timestamptz,
  out_at       timestamptz,
  cancelled_at timestamptz,
  constraint stay_bookings_status check (status in ('unpaid', 'booked', 'in', 'out', 'cancelled')),
  constraint stay_bookings_src    check (src in ('page', 'phone', 'walkin', 'mmt', 'goibibo', 'agoda', 'booking', 'other')),
  constraint stay_bookings_dates  check (to_d > from_d and to_d - from_d <= 200),
  constraint stay_bookings_guests check (guests between 1 and 60),
  constraint stay_bookings_rooms  check (cardinality(rooms) between 1 and 30),
  constraint stay_bookings_no_uq  unique (store_slug, no)
);
create unique index if not exists stay_bookings_token_uq on public.stay_bookings (token);
create index if not exists stay_bookings_when_idx  on public.stay_bookings (store_slug, to_d);
create index if not exists stay_bookings_live_idx  on public.stay_bookings (store_slug) where status in ('unpaid', 'booked', 'in');
create index if not exists stay_bookings_phone_idx on public.stay_bookings (store_slug, phone);

-- The lock against double bookings: one row per room and night.
create table if not exists public.stay_nights (
  store_slug text not null references public.stores(slug) on delete cascade,
  room       text not null,
  night      date not null,
  booking_id uuid not null references public.stay_bookings(id) on delete cascade,
  primary key (store_slug, room, night)
);
create index if not exists stay_nights_booking_idx on public.stay_nights (booking_id);

-- Only rooms that are not ready: to be cleaned, or shut for a repair.
create table if not exists public.stay_rooms (
  store_slug text        not null references public.stores(slug) on delete cascade,
  room       text        not null,
  state      text        not null,
  why        text        not null default '',
  till       date,                                     -- shut: open again on this day; null = until opened
  at         timestamptz not null default now(),
  primary key (store_slug, room),
  constraint stay_rooms_state check (state in ('dirty', 'shut'))
);

alter table public.stay_bookings enable row level security;
alter table public.stay_nights   enable row level security;
alter table public.stay_rooms    enable row level security;
revoke all on public.stay_bookings, public.stay_nights, public.stay_rooms from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The rules, read safely from the shop's settings
-- -----------------------------------------------------------------------------
create or replace function public.stay_num(p jsonb, p_key text, p_lo numeric, p_hi numeric, p_def numeric)
returns numeric language sql immutable set search_path = public, pg_temp
as $fn$
  select case when jsonb_typeof(p -> p_key) = 'number' then greatest(p_lo, least(p_hi, round((p ->> p_key)::numeric))) else p_def end;
$fn$;

create or replace function public.stay_date(p text)
returns date language plpgsql stable set search_path = public, pg_temp
as $fn$
begin
  if coalesce(p, '') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  return p::date;
exception when datetime_field_overflow or invalid_datetime_format then
  return null;
end;
$fn$;

-- The hotel's day: it changes at 5 in the morning, India time.
create or replace function public.stay_today()
returns date language sql stable set search_path = public, pg_temp
as $fn$ select ((now() at time zone 'Asia/Kolkata') - interval '5 hours')::date; $fn$;

create or replace function public.stay_day(p date)
returns text language sql stable set search_path = public, pg_temp
as $fn$ select trim(to_char(p, 'Dy')) || ' ' || to_char(p, 'FMDD Mon'); $fn$;

create or replace function public.stay_many(p_n integer, p_word text)
returns text language sql immutable set search_path = public, pg_temp
as $fn$ select p_n || ' ' || p_word || case when p_n = 1 then '' else 's' end; $fn$;

-- src/utils/stay.js (stayRules) reads the settings in the same way.
create or replace function public.stay_rules(p_cfg jsonb)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  s         jsonb := case when jsonb_typeof(p_cfg -> 'stay') = 'object' then p_cfg -> 'stay' else '{}'::jsonb end;
  t         jsonb;
  r         text;
  v_rooms   jsonb;
  v_seen    text[] := '{}';
  v_types   jsonb := '[]'::jsonb;
  v_special jsonb := '[]'::jsonb;
  v_base    numeric;
begin
  for t in select x.value from jsonb_array_elements(case when jsonb_typeof(s -> 'types') = 'array' then s -> 'types' else '[]'::jsonb end) x limit 30 loop
    if jsonb_typeof(t) <> 'object' or coalesce(t ->> 'id', '') = '' then continue; end if;
    v_rooms := '[]'::jsonb;
    for r in select btrim(x.value) from jsonb_array_elements_text(case when jsonb_typeof(t -> 'rooms') = 'array' then t -> 'rooms' else '[]'::jsonb end) x loop
      if char_length(coalesce(r, '')) between 1 and 12 and not lower(r) = any (v_seen) and cardinality(v_seen) < 200 then
        v_seen := v_seen || lower(r);
        v_rooms := v_rooms || to_jsonb(r);
      end if;
    end loop;
    v_base := public.stay_num(t, 'base', 1, 20, 2);
    v_types := v_types || jsonb_build_object('id', t ->> 'id', 'name', left(coalesce(nullif(btrim(t ->> 'name'), ''), 'Room'), 60),
      'price', public.stay_num(t, 'price', 0, 500000, 0), 'wknd', public.stay_num(t, 'wknd', 0, 500000, 0),
      'base', v_base, 'max', greatest(v_base, public.stay_num(t, 'max', 1, 20, v_base)), 'rooms', v_rooms);
  end loop;
  for t in select x.value from jsonb_array_elements(case when jsonb_typeof(s -> 'special') = 'array' then s -> 'special' else '[]'::jsonb end) x limit 60 loop
    if public.stay_date(t ->> 'from') is not null and public.stay_date(t ->> 'to') >= public.stay_date(t ->> 'from') then
      v_special := v_special || jsonb_build_object('name', left(coalesce(t ->> 'name', ''), 60), 'from', t ->> 'from', 'to', t ->> 'to', 'pct', public.stay_num(t, 'pct', -90, 500, 0));
    end if;
  end loop;
  return jsonb_build_object(
    'on', p_cfg ->> 'businessType' = 'restaurant' and s -> 'on' = 'true'::jsonb and cardinality(v_seen) > 0,
    'types', v_types, 'special', v_special,
    'adv', case when public.stay_num(s, 'adv', 0, 100, 20) in (0, 10, 20, 30, 50, 100) then public.stay_num(s, 'adv', 0, 100, 20) else 20 end,
    'atHotel', s -> 'atHotel' is distinct from 'false'::jsonb,
    'pickKey', s -> 'pickKey' is distinct from 'false'::jsonb,
    'cancel', public.stay_num(s, 'cancel', 0, 30, 2),
    'gst', case when public.stay_num(s, 'gst', 0, 18, 0) in (0, 5, 12, 18) then public.stay_num(s, 'gst', 0, 18, 0) else 0 end,
    'bed', public.stay_num(s, 'bed', 0, 20000, 0),
    'bf', case when jsonb_typeof(s -> 'bf') = 'number' then public.stay_num(s, 'bf', 0, 5000, 0) end,
    'pick', case when jsonb_typeof(s -> 'pick') = 'object' and btrim(coalesce(s -> 'pick' ->> 'from', '')) <> ''
                 then jsonb_build_object('from', left(btrim(s -> 'pick' ->> 'from'), 60), 'price', public.stay_num(s -> 'pick', 'price', 0, 20000, 0)) end,
    'ahead', public.stay_num(s, 'ahead', 7, 365, 150));
end;
$fn$;

create or replace function public.stay_type(p_rules jsonb, p_room text)
returns jsonb language sql immutable set search_path = public, pg_temp
as $fn$ select t.value from jsonb_array_elements(p_rules -> 'types') t where t.value -> 'rooms' ? p_room limit 1; $fn$;

-- One night in one room: the weekend price on Friday and Saturday nights, then
-- the special days (more or less by percent, to the nearest 10 rupees).
create or replace function public.stay_price(p_rules jsonb, p_type jsonb, p_night date)
returns numeric
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v     numeric := (p_type ->> 'price')::numeric;
  v_pct numeric;
begin
  if p_type is null then return null; end if;
  if extract(dow from p_night) in (5, 6) and (p_type ->> 'wknd')::numeric > 0 then v := (p_type ->> 'wknd')::numeric; end if;
  select (x.value ->> 'pct')::numeric into v_pct from jsonb_array_elements(p_rules -> 'special') with ordinality x
   where p_night between public.stay_date(x.value ->> 'from') and public.stay_date(x.value ->> 'to') order by x.ordinality limit 1;
  if v_pct is not null then v := round(v * (100 + v_pct) / 1000) * 10; end if;
  return v;
end;
$fn$;

-- [[room, night, price], ...] for these rooms and nights. Prices that were
-- agreed before stay as they were.
create or replace function public.stay_nights_for(p_rules jsonb, p_rooms text[], p_from date, p_to date, p_rate numeric, p_old jsonb)
returns jsonb
language sql
stable
set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(jsonb_build_array(r.room, d.night::date, coalesce(
             (select (o.value ->> 2)::numeric from jsonb_array_elements(coalesce(p_old, '[]'::jsonb)) o where o.value ->> 0 = r.room and o.value ->> 1 = d.night::date::text limit 1),
             p_rate, public.stay_price(p_rules, public.stay_type(p_rules, r.room), d.night::date),
             (select (o.value ->> 2)::numeric from jsonb_array_elements(coalesce(p_old, '[]'::jsonb)) o where o.value ->> 0 = r.room order by o.value ->> 1 desc limit 1), 0))
           order by r.n, d.night), '[]'::jsonb)
    from unnest(p_rooms) with ordinality r(room, n), generate_series(p_from::timestamp, (p_to - 1)::timestamp, interval '1 day') d(night);
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Which rooms are free
-- -----------------------------------------------------------------------------
create or replace function public.stay_lock(p_slug text)
returns void language sql volatile set search_path = public, pg_temp
as $fn$ select pg_advisory_xact_lock(hashtextextended('stay:' || p_slug, 0)); $fn$;

-- A booking nobody paid in 15 minutes lets its rooms go.
create or replace function public.stay_tidy(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.stay_bookings set status = 'cancelled', cancelled_by = 'time', cancelled_at = now(), why = 'Not paid in time'
   where store_slug = p_slug and status = 'unpaid' and hold_until <= now();
  if found then
    delete from public.stay_nights n using public.stay_bookings b
     where b.id = n.booking_id and n.store_slug = p_slug and b.status = 'cancelled';
  end if;
end;
$fn$;

-- The rooms that cannot be given for the nights from..to (the last one not
-- counted): booked, shut, or with a guest who should have left already.
create or replace function public.stay_busy(p_slug text, p_from date, p_to date, p_skip uuid)
returns table (room text)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select n.room from public.stay_nights n join public.stay_bookings b on b.id = n.booking_id
   where n.store_slug = p_slug and n.night >= p_from and n.night < p_to and n.booking_id is distinct from p_skip
     and (b.status <> 'unpaid' or b.hold_until > now())
  union
  select r.room from public.stay_rooms r
   where r.store_slug = p_slug and r.state = 'shut' and p_to > public.stay_today() and (r.till is null or p_from < r.till)
  union
  select u.room from public.stay_bookings b, unnest(b.rooms) u(room)
   where b.store_slug = p_slug and b.status = 'in' and b.to_d < public.stay_today() and b.id is distinct from p_skip
     and p_from <= public.stay_today() and p_to > public.stay_today();
$fn$;

create or replace function public.stay_hold(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  delete from public.stay_nights where booking_id = p_id;
  insert into public.stay_nights (store_slug, room, night, booking_id)
  select b.store_slug, x.value ->> 0, (x.value ->> 1)::date, b.id
    from public.stay_bookings b, jsonb_array_elements(b.nights) x where b.id = p_id;
exception when unique_violation then
  raise exception 'That room was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 4. Food in the room: the restaurant part's own card and bill for that room
-- -----------------------------------------------------------------------------
create or replace function public.stay_table(p_slug text, p_room text)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select t.id from public.dine_tables t
   where t.store_slug = p_slug and t.active and t.kind = 'room' and lower(t.label) in (lower(p_room), lower(left('R ' || p_room, 12)))
   order by (lower(t.label) = lower(p_room)) desc limit 1;
$fn$;

create or replace function public.stay_table_make(p_slug text, p_room text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v uuid := public.stay_table(p_slug, p_room);
begin
  if v is not null then return v; end if;
  insert into public.dine_tables (store_slug, label, area, kind, sort, code)
  values (p_slug, case when exists (select 1 from public.dine_tables t where t.store_slug = p_slug and t.active and lower(t.label) = lower(p_room))
                       then left('R ' || p_room, 12) else p_room end, 'Rooms', 'room',
          (select coalesce(max(t.sort), -1) + 1 from public.dine_tables t where t.store_slug = p_slug), public.dine_new_code())
  returning id into v;
  return v;
end;
$fn$;

-- The open food bills of a guest who is here; for a stay that is over, as they
-- were at check-out.
create or replace function public.stay_food(b public.stay_bookings)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when b.status <> 'in' then b.food else (
    select coalesce(jsonb_agg(jsonb_build_object('sid', s.id, 'room', r.room, 'at', s.opened_at, 'amt', (z.tot ->> 'total')::numeric, 'gst', (z.tot ->> 'gst')::numeric,
             'items', (select coalesce(string_agg((i.value ->> 'name') || ' x ' || (i.value ->> 'qty'), ', ' order by i.ordinality), '') from jsonb_array_elements(z.items) with ordinality i),
             'lines', z.items, 'wait', (select count(*) from public.dine_rounds w where w.session_id = s.id and w.status = 'held')) order by s.opened_at), '[]'::jsonb)
      from unnest(b.rooms) r(room)
      join public.dine_sessions s on s.table_id = public.stay_table(b.store_slug, r.room) and s.status = 'open'
      cross join lateral (select public.dine_totals(s.id) as tot, public.dine_bill_lines(s.id) as items) z) end;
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
  select x.*, t.label into s from public.dine_sessions x join public.dine_tables t on t.id = x.table_id where x.id = p_sid for update of x;
  if s.status <> 'open' then return s.bill_order_id; end if;
  v_order := public.dine_bill_order(p_sid, p_how);
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when p_how = 'online' then 'razorpay' else 'seller' end
   where id = v_order and paid is not true;
  perform public.dine_note(s.store_slug, 'Front desk', 'Paid at check-out', 'Room ' || s.label, null, (select o.total from public.orders o where o.id = v_order));
  update public.dine_sessions set status = 'closed', closed_at = now(), paid_at = now(), paid_by = p_how where id = p_sid;
  update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = s.table_id;
  return v_order;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 5. The bill
-- -----------------------------------------------------------------------------
create or replace function public.stay_paid_sum(b public.stay_bookings)
returns numeric language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(sum((x.value ->> 'amt')::numeric), 0) from jsonb_array_elements(b.pays) x; $fn$;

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
  v_total numeric;
  v_paid  numeric := public.stay_paid_sum(b);
begin
  if b.status = 'cancelled' then
    return jsonb_build_object('lines', case when b.keep > 0 then jsonb_build_array(jsonb_build_object('k', 'keep', 'amt', b.keep)) else '[]'::jsonb end,
      'total', b.keep, 'paid', v_paid, 'due', 0, 'back', greatest(0, v_paid - b.keep), 'gst', 0, 'room', b.keep, 'food', 0);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('k', 'room', 'r', q.room, 'n', q.n, 'amt', q.amt) order by q.first_at, q.at), '[]'::jsonb) into v_lines
    from (select x.value ->> 0 as room, count(*) as n, sum((x.value ->> 2)::numeric) as amt, min(x.value ->> 1) as first_at, min(x.ordinality) as at
            from jsonb_array_elements(b.nights) with ordinality x group by 1) q;
  if b.beds > 0 and b.bed_price > 0 then v_lines := v_lines || jsonb_build_object('k', 'bed', 'q', b.beds, 'n', v_n, 'amt', b.beds * b.bed_price * v_n); end if;
  if b.bf_price is not null then v_lines := v_lines || jsonb_build_object('k', 'bf', 'q', b.guests, 'n', v_n, 'amt', b.guests * b.bf_price * v_n); end if;
  if b.pick_from is not null then v_lines := v_lines || jsonb_build_object('k', 'pick', 't', b.pick_from, 'amt', b.pick_price); end if;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('k', 'extra', 'id', x.value -> 'id', 't', x.value -> 't', 'amt', x.value -> 'amt') order by x.ordinality), '[]'::jsonb)
    into v_lines from jsonb_array_elements(b.extras) with ordinality x;
  select coalesce(sum((x.value ->> 'amt')::numeric), 0) into v_room from jsonb_array_elements(v_lines) x;
  v_food := public.stay_food(b);
  select coalesce(sum((x.value ->> 'amt')::numeric), 0) into v_eat from jsonb_array_elements(v_food) x;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('k', 'food', 't', x.value -> 'items', 'r', x.value -> 'room', 'at', x.value -> 'at', 'wait', x.value -> 'wait', 'amt', x.value -> 'amt') order by x.ordinality), '[]'::jsonb)
    into v_lines from jsonb_array_elements(v_food) with ordinality x;
  v_total := v_room + v_eat;
  return jsonb_build_object('lines', v_lines, 'total', v_total, 'paid', v_paid, 'due', greatest(0, v_total - v_paid), 'back', greatest(0, v_paid - v_total),
    'gst', round(v_room - v_room / (1 + b.gst_rate / 100), 2) + coalesce((select sum((x.value ->> 'gst')::numeric) from jsonb_array_elements(v_food) x), 0),
    'room', v_room, 'food', v_eat);
end;
$fn$;

-- How most of it was paid: what the order row says.
create or replace function public.stay_how(b public.stay_bookings)
returns text language sql immutable set search_path = public, pg_temp
as $fn$
  select coalesce((select x.value ->> 'how' from jsonb_array_elements(b.pays) x group by 1 having sum((x.value ->> 'amt')::numeric) > 0
                    order by sum((x.value ->> 'amt')::numeric) desc, 1 limit 1), 'cash');
$fn$;

create or replace function public.stay_what(b public.stay_bookings)
returns text language sql immutable set search_path = public, pg_temp
as $fn$ select case when cardinality(b.rooms) = 1 then 'Room ' else 'Rooms ' end || array_to_string(b.rooms, ', '); $fn$;

create or replace function public.stay_log(p_id uuid, p_who text, p_what text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $fn$
  update public.stay_bookings
     set log = case when jsonb_array_length(log) >= 60 then log - 0 else log end
               || jsonb_build_object('at', now(), 'who', left(coalesce(p_who, ''), 40), 'what', left(p_what, 160))
   where id = p_id;
$fn$;

create or replace function public.stay_say(p_slug text, p_title text, p_body text, p_tag text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.push_enqueue(p_slug, 'owner', null, 'order', p_title, p_body, '/' || p_slug || '/manage?tab=desk', p_tag, '{}'::jsonb);
exception when others then
  raise warning 'stay_say: %', sqlerrm;      -- an alert must never stop a booking
end;
$fn$;

-- A stay that is over and paid (or cancelled with a part kept) becomes one order
-- row: the room part. Food has its own bills, unless it was left to pay later.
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
  v_site  boolean;
  v_ref   text;
  v_id    uuid := gen_random_uuid();
begin
  select * into b from public.stay_bookings x where x.id = p_id for update;
  if b.order_id is not null or b.status not in ('out', 'cancelled') then return; end if;
  if exists (select 1 from public.stores s where s.slug = b.store_slug and public.store_plan_paused(s.config)) then return; end if;
  select public.stay_rules(s.config) into r from public.stores s where s.slug = b.store_slug;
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
    v_tax := round(v_total - v_total / (1 + b.gst_rate / 100), 2) + coalesce((select sum((f.value ->> 'gst')::numeric) from jsonb_array_elements(b.food) f where f.value -> 'order' is null), 0);
    v_total := v_total + coalesce((select sum((f.value ->> 'amt')::numeric) from jsonb_array_elements(b.food) f where f.value -> 'order' is null), 0);
  end if;
  if coalesce(v_total, 0) <= 0 then return; end if;
  v_how := public.stay_how(b);
  v_site := v_how = 'site';
  select x.value ->> 'ref' into v_ref from jsonb_array_elements(b.pays) x where x.value ->> 'how' = 'online' and x.value ->> 'ref' is not null limit 1;
  -- In steps, because the order alerts read each change: a row that starts at
  -- zero is not announced as a new order.
  insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode, payment_method, notes, items, item_count,
                             subtotal, tax, shipping, packaging, cod_fee, total, status)
  values (v_id, b.store_slug, b.name, b.phone, public.stay_what(b) || ' ' || chr(183) || ' Hotel stay', '', 'cash', 'Stay ' || b.no, '[]'::jsonb,
          jsonb_array_length(v_items), 0, 0, 0, 0, 0, 0, 'new');
  update public.orders set status = 'delivered', items = v_items, subtotal = v_total - v_tax, tax = v_tax, total = v_total where id = v_id;
  update public.orders set paid = true, paid_at = coalesce(paid_at, now()), paid_via = case when v_how = 'online' then 'razorpay' else 'seller' end,
                           payment_ref = case when v_how = 'online' then v_ref end where id = v_id and paid is not true;
  update public.orders set payment_method = case when v_site then 'online' else v_how end where id = v_id;
  update public.stay_bookings set order_id = v_id where id = p_id;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 6. What a booking looks like: to the guest, and to the hotel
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
      'bill', public.stay_bill(b), 'gstRate', b.gst_rate, 'advDue', b.adv_due, 'hold', b.hold_until, 'later', b.later, 'stars', b.stars, 'why', b.why, 'rzWait', b.rz_order is not null,
      'bf', b.bf_price is not null, 'pick', b.pick_from, 'inAt', b.in_at, 'outAt', b.out_at, 'cancelAt', b.cancelled_at, 'at', b.created_at,
      'pays', (select coalesce(jsonb_agg(case when p_for = 'hotel' then x.value else x.value - 'ref' end order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.pays) with ordinality x))
    || case when p_for = 'hotel' then jsonb_build_object('id', b.id, 'token', b.token, 'src', b.src, 'others', b.others, 'kyc', b.kyc, 'rate', b.rate, 'log', b.log, 'beds', b.beds,
         'news', case when b.cust_at is not null and (b.seen_at is null or b.seen_at < b.cust_at) then b.cust_what end,
         'fresh', b.src = 'page' and b.seen_at is null and b.status in ('booked', 'in')) else '{}'::jsonb end;
$fn$;

create or replace function public.stay_shop_json(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('slug', s.slug, 'name', s.config ->> 'businessName', 'phone', s.config ->> 'whatsappNumber', 'upi', s.config ->> 'upi',
           'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = s.slug and a.status = 'connected'),
           'cancel', public.stay_rules(s.config) -> 'cancel')
    from public.stores s where s.slug = p_slug;
$fn$;

-- What the hotel keeps when the guest cancels today: nothing when it is early
-- enough, else the first part.
create or replace function public.stay_keep(b public.stay_bookings, p_rules jsonb)
returns numeric language sql stable set search_path = public, pg_temp
as $fn$
  select case when b.from_d - public.stay_today() >= (p_rules ->> 'cancel')::integer then 0
              else least(greatest(0, public.stay_paid_sum(b)), b.adv_due) end;
$fn$;

-- -----------------------------------------------------------------------------
-- 7. The guest
-- -----------------------------------------------------------------------------
-- Which rooms are taken when, without a word about who: [{r, a, z}] = room r
-- from the night a up to (not with) z.
create or replace function public.stay_shop(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb;
  r       jsonb;
  v_today date := public.stay_today();
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.stay_rules(v_cfg);
  if v_cfg is null or not (r ->> 'on')::boolean then return null; end if;
  return jsonb_build_object('today', v_today,
    'open', coalesce(v_cfg ->> 'adminStatus', '') not in ('paused', 'deleted') and not public.store_plan_paused(v_cfg),
    'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected'),
    'taken', (select coalesce(jsonb_agg(jsonb_build_object('r', q.room, 'a', q.a, 'z', q.z) order by q.room, q.a), '[]'::jsonb) from (
        select g.room, min(g.night) as a, max(g.night) + 1 as z from (
          select n.room, n.night, n.night - (row_number() over (partition by n.room order by n.night))::integer as island
            from public.stay_nights n join public.stay_bookings b on b.id = n.booking_id
           where n.store_slug = p_slug and n.night >= v_today and (b.status <> 'unpaid' or b.hold_until > now())) g
         group by g.room, g.island
        union all
        select x.room, v_today, coalesce(x.till, v_today + 400) from public.stay_rooms x where x.store_slug = p_slug and x.state = 'shut' and (x.till is null or x.till > v_today)
        union all
        select u.room, v_today, v_today + 1 from public.stay_bookings b, unnest(b.rooms) u(room) where b.store_slug = p_slug and b.status = 'in' and b.to_d < v_today) q));
end;
$fn$;

create or replace function public.stay_book(p_slug text, p jsonb)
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
  v_rooms  text[];
  v_base   integer;
  v_max    integer;
  v_online boolean;
  v_pay    text := p ->> 'pay';
  v_total  numeric;
  v_first  numeric;
  v_ip     text;
  w        jsonb;
  b        public.stay_bookings%rowtype;
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  r := public.stay_rules(v_cfg);
  if v_cfg is null or not (r ->> 'on')::boolean or coalesce(v_cfg ->> 'adminStatus', '') in ('paused', 'deleted') or public.store_plan_paused(v_cfg) then
    raise exception 'This hotel is not taking bookings here right now. Please call them.' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Please write your name.' using errcode = 'P0001'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Please write a 10-digit mobile number.' using errcode = 'P0001'; end if;
  if v_from is null or v_to is null or v_to <= v_from then raise exception 'Please choose the day you come and the day you leave.' using errcode = 'P0001'; end if;
  if v_from < v_today then raise exception 'That day is already over. Please choose again.' using errcode = 'P0001'; end if;
  if v_to - v_from > 30 then raise exception 'For more than 30 nights please call the hotel.' using errcode = 'P0001'; end if;
  if v_from > v_today + (r ->> 'ahead')::integer then raise exception 'These days are not open for booking yet. Please call the hotel.' using errcode = 'P0001'; end if;
  begin
    v_ip := md5('stay' || nullif(btrim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''));
  exception when others then v_ip := null;
  end;

  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);

  -- The rooms: the numbers the guest chose, or so many of a type.
  if jsonb_typeof(p -> 'rooms') = 'array' and jsonb_array_length(p -> 'rooms') > 0 then
    select array_agg(distinct x.value) into v_rooms from jsonb_array_elements_text(p -> 'rooms') x;
    if exists (select 1 from unnest(v_rooms) x where public.stay_type(r, x) is null) then
      raise exception 'A room you chose is not offered now. Please choose again.' using errcode = 'P0001', detail = 'taken';
    end if;
  else
    -- The same tap twice (the answer got lost on the way) gives the same booking, not one more room.
    select * into b from public.stay_bookings x
     where x.store_slug = p_slug and x.phone = v_phone and x.from_d = v_from and x.to_d = v_to and x.guests = v_guests and lower(x.name) = lower(v_name)
       and x.src = 'page' and x.status in ('unpaid', 'booked') and x.created_at > now() - interval '10 minutes'
       and not exists (
         select 1 from (select a.value ->> 'id' as id, sum(public.stay_num(a.value, 'n', 1, 6, 1))::integer as n
                          from jsonb_array_elements(case when jsonb_typeof(p -> 'types') = 'array' then p -> 'types' else '[]'::jsonb end) a group by 1) q
         full join (select public.stay_type(r, z) ->> 'id' as id, count(*)::integer as n from unnest(x.rooms) z group by 1) h on h.id = q.id
          where q.n is distinct from h.n)
     order by x.created_at desc limit 1;
    if found then return public.stay_json(b, 'guest') || jsonb_build_object('token', b.token); end if;
    v_rooms := '{}';
    for w in select x.value from jsonb_array_elements(case when jsonb_typeof(p -> 'types') = 'array' then p -> 'types' else '[]'::jsonb end) x loop
      v_rooms := v_rooms || array(
        select f.value from jsonb_array_elements(r -> 'types') t, jsonb_array_elements_text(t.value -> 'rooms') with ordinality f
         where t.value ->> 'id' = w ->> 'id' and not f.value = any (v_rooms) and f.value not in (select z.room from public.stay_busy(p_slug, v_from, v_to, null) z)
         order by f.ordinality limit public.stay_num(w, 'n', 1, 6, 1)::integer);
      if cardinality(v_rooms) < 1 then exit; end if;
    end loop;
    if cardinality(v_rooms) < (select coalesce(sum(public.stay_num(x.value, 'n', 1, 6, 1)), 1) from jsonb_array_elements(case when jsonb_typeof(p -> 'types') = 'array' then p -> 'types' else '[]'::jsonb end) x) then
      raise exception 'These rooms were just taken. Please choose again.' using errcode = 'P0001', detail = 'taken';
    end if;
  end if;
  if cardinality(v_rooms) not between 1 and 6 then raise exception 'Please choose 1 to 6 rooms. For more, call the hotel.' using errcode = 'P0001'; end if;

  -- The same tap twice gives the same booking.
  select * into b from public.stay_bookings x
   where x.store_slug = p_slug and x.phone = v_phone and x.from_d = v_from and x.to_d = v_to and x.rooms @> v_rooms and x.rooms <@ v_rooms
     and x.status in ('unpaid', 'booked') and x.created_at > now() - interval '10 minutes' limit 1;
  if found then return public.stay_json(b, 'guest') || jsonb_build_object('token', b.token); end if;

  if (select count(*) from public.stay_bookings x where x.store_slug = p_slug and x.phone = v_phone and x.status in ('booked', 'unpaid') and x.to_d > v_today) >= 3 then
    raise exception 'You already have 3 bookings here. Please call the hotel for more.' using errcode = 'P0001';
  end if;
  if v_ip is not null and (select count(*) from public.stay_bookings x where x.ip_h = v_ip and x.created_at > now() - interval '1 hour') >= 6 then
    raise exception 'Too many bookings from here. Please try again in an hour, or call the hotel.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.stay_bookings x where x.store_slug = p_slug and x.src = 'page' and x.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'The hotel has many bookings right now. Please call them.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stay_busy(p_slug, v_from, v_to, null) z where z.room = any (v_rooms)) then
    raise exception 'That room was just taken. Please choose another one.' using errcode = 'P0001', detail = 'taken';
  end if;

  select sum((public.stay_type(r, x) ->> 'base')::integer), sum((public.stay_type(r, x) ->> 'max')::integer) into v_base, v_max from unnest(v_rooms) x;
  if v_guests > v_max then
    raise exception '% can stay in what you chose. Please add a room.', public.stay_many(v_max, 'person') using errcode = 'P0001';
  end if;

  v_online := exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected');
  insert into public.stay_bookings (store_slug, no, status, src, name, phone, city, guests, from_d, to_d, rooms, nights, beds, bed_price, bf_price, pick_from, pick_price, gst_rate, eta, note, ip_h)
  values (p_slug, (select coalesce(max(x.no), 1000) + 1 from public.stay_bookings x where x.store_slug = p_slug), 'booked', 'page', v_name, v_phone,
          left(btrim(coalesce(p ->> 'city', '')), 60), v_guests, v_from, v_to, v_rooms, public.stay_nights_for(r, v_rooms, v_from, v_to, null, null),
          greatest(0, v_guests - v_base), (r ->> 'bed')::numeric,
          case when r -> 'bf' <> 'null'::jsonb and ((r ->> 'bf')::numeric = 0 or p -> 'bf' = 'true'::jsonb) then (r ->> 'bf')::numeric end,
          case when p -> 'pick' = 'true'::jsonb then r -> 'pick' ->> 'from' end, case when p -> 'pick' = 'true'::jsonb then coalesce((r -> 'pick' ->> 'price')::numeric, 0) else 0 end,
          (r ->> 'gst')::numeric, left(btrim(coalesce(p ->> 'eta', '')), 30), left(btrim(coalesce(p ->> 'note', '')), 300), v_ip)
  returning * into b;
  perform public.stay_hold(b.id);

  v_total := (public.stay_bill(b) ->> 'total')::numeric;
  if jsonb_typeof(p -> 'total') is distinct from 'number' or (p ->> 'total')::numeric <> v_total then
    raise exception 'The price has changed. Please look at it once more.' using errcode = 'P0001', detail = 'price';
  end if;
  -- The first part: to the next 50 rupees.
  v_first := least(v_total, ceil(v_total * (r ->> 'adv')::numeric / 100 / 50) * 50);
  if v_total >= 1 and v_online then
    if v_pay = 'desk' and not (r ->> 'atHotel')::boolean then v_pay := 'part'; end if;
    if v_pay is distinct from 'desk' then
      if v_pay = 'all' or v_first <= 0 then v_first := v_total; end if;
      update public.stay_bookings set status = 'unpaid', hold_until = now() + interval '15 minutes', adv_due = v_first where id = b.id returning * into b;
    end if;
  elsif v_first > 0 then
    -- No online payments here: the page shows the hotel's UPI for the first part.
    update public.stay_bookings set adv_due = v_first where id = b.id returning * into b;
  end if;
  perform public.stay_log(b.id, 'Guest', 'Booked on your page');
  if b.status = 'booked' then
    perform public.stay_say(p_slug, 'New booking ' || chr(183) || ' ' || public.stay_day(v_from),
      split_part(v_name, ' ', 1) || ', ' || public.stay_what(b) || ', ' || public.stay_many(v_to - v_from, 'night') || ', ' || public.push_inr(v_total), 'stay-' || b.id);
  end if;
  return public.stay_json(b, 'guest') || jsonb_build_object('token', b.token);
end;
$fn$;

create or replace function public.stay_booking(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.stay_json(b, 'guest') || jsonb_build_object('today', public.stay_today(), 'shop', public.stay_shop_json(b.store_slug),
           'keep', public.stay_keep(b, public.stay_rules(s.config)),
           'canCancel', b.status = 'booked' or (b.status = 'unpaid' and b.hold_until > now()),
           'canReview', b.status = 'out' and b.order_id is not null and b.stars is null and b.phone <> '',
           'menu', case when b.status = 'in' then (select coalesce(jsonb_agg(jsonb_build_object('room', u.room, 'label', t.label, 'code', t.code) order by u.n), '[]'::jsonb)
                      from unnest(b.rooms) with ordinality u(room, n) join public.dine_tables t on t.id = public.stay_table(b.store_slug, u.room)) else '[]'::jsonb end,
           'wifi', case when b.status = 'in' then (select jsonb_build_object('name', d.wifi_name, 'pass', d.wifi_pass) from public.dine_settings d where d.store_slug = b.store_slug and d.wifi_name is not null) end)
    from public.stay_bookings b join public.stores s on s.slug = b.store_slug
   where b.token = p_token and coalesce(s.config ->> 'adminStatus', '') <> 'deleted';
$fn$;

create or replace function public.stay_cancel(p_id uuid, p_by text, p_keep numeric, p_why text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.stay_bookings set status = 'cancelled', cancelled_by = p_by, cancelled_at = now(), keep = p_keep, why = nullif(left(btrim(coalesce(p_why, '')), 120), ''), hold_until = null where id = p_id;
  delete from public.stay_nights where booking_id = p_id;
  if p_keep > 0 then perform public.stay_order(p_id); end if;
end;
$fn$;

-- The guest: cancel, eta, ask, unask, leave, said (paid by UPI), review.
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
    v_text := left(btrim(regexp_replace(coalesce(p ->> 't', ''), '\s+', ' ', 'g')), 80);
    if char_length(v_text) < 2 then raise exception 'What do you need?' using errcode = 'P0001'; end if;
    if exists (select 1 from jsonb_array_elements(b.asks) x where x.value ->> 't' = v_text and x.value -> 'done' = 'null'::jsonb) then return public.stay_booking(p_token); end if;
    if (select count(*) from jsonb_array_elements(b.asks) x where x.value -> 'done' = 'null'::jsonb) >= 8 or jsonb_array_length(b.asks) >= 60 then
      raise exception 'You asked for many things already. Please call the front desk.' using errcode = 'P0001';
    end if;
    update public.stay_bookings set asks = b.asks || jsonb_build_object('k', (select coalesce(max((x.value ->> 'k')::integer), 0) + 1 from jsonb_array_elements(b.asks) x), 't', v_text, 'at', now(), 'done', null) where id = b.id;
    v_what := public.stay_what(b) || ': ' || v_text;
  elsif p_action = 'unask' then
    update public.stay_bookings set asks = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.asks) with ordinality x
                                             where x.value ->> 'k' is distinct from p ->> 'k' or x.value -> 'done' <> 'null'::jsonb) where id = b.id;
    return public.stay_booking(p_token);
  elsif p_action = 'leave' then
    if b.status <> 'in' then raise exception 'This stay is already over.' using errcode = 'P0001'; end if;
    v_text := left(btrim(coalesce(p ->> 't', '')), 30);
    update public.stay_bookings set leave_at = now(), leave_t = nullif(v_text, '') where id = b.id;
    v_what := public.stay_what(b) || ' wants the bill' || case when v_text <> '' then ', leaving ' || v_text else '' end;
  elsif p_action = 'said' then
    v_paid := public.stay_num(p, 'amt', 1, 10000000, 0);
    if b.status not in ('booked', 'in', 'out') or v_paid < 1 or v_paid > (public.stay_bill(b) ->> 'due')::numeric then raise exception 'There is nothing to pay now.' using errcode = 'P0001'; end if;
    if b.said_at is not null then return public.stay_booking(p_token); end if;
    update public.stay_bookings set said_at = now(), said_amt = v_paid where id = b.id;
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
  perform public.stay_say(b.store_slug, v_what, case when p_action in ('ask', 'leave') then b.name else public.stay_what(b) || ', ' || public.stay_day(b.from_d) end, 'stay-' || p_action || '-' || b.id);
  return public.stay_booking(p_token);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 8. The front desk
-- -----------------------------------------------------------------------------
create or replace function public.stay_dirty(p_slug text, p_rooms text[])
returns void language sql volatile security definer set search_path = public, pg_temp
as $fn$
  insert into public.stay_rooms (store_slug, room, state) select p_slug, x, 'dirty' from unnest(p_rooms) x
  on conflict (store_slug, room) do nothing;
$fn$;

create or replace function public.stay_checkin(p_id uuid, p jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  b      public.stay_bookings%rowtype;
  v_room text;
  v_tid  uuid;
  s      record;
begin
  select * into b from public.stay_bookings x where x.id = p_id for update;
  if b.status <> 'booked' then raise exception 'This booking is not waiting for a guest.' using errcode = 'P0001'; end if;
  if b.from_d > public.stay_today() then
    raise exception 'This booking starts on %. Change its dates first.', public.stay_day(b.from_d) using errcode = 'P0001';
  end if;
  foreach v_room in array b.rooms loop
    if exists (select 1 from public.stay_bookings x where x.store_slug = b.store_slug and x.status = 'in' and v_room = any (x.rooms)) then
      raise exception 'Room % still has a guest. Check them out first, or change the room.', v_room using errcode = 'P0001';
    end if;
    select x.state, x.why into s from public.stay_rooms x where x.store_slug = b.store_slug and x.room = v_room;
    if s.state = 'dirty' then raise exception 'Room % is not cleaned yet. Mark it clean first, or change the room.', v_room using errcode = 'P0001'; end if;
    if s.state = 'shut' then raise exception 'Room % is shut (%). Open it first, or change the room.', v_room, coalesce(nullif(s.why, ''), 'no reason written') using errcode = 'P0001'; end if;
    -- The room's menu card. A food bill of the guest before must be settled first.
    v_tid := public.stay_table_make(b.store_slug, v_room);
    update public.dine_sessions set status = 'closed', closed_at = now() where table_id = v_tid and status = 'paid';
    select x.id, (public.dine_totals(x.id) ->> 'total')::numeric as total, exists (select 1 from public.dine_rounds h where h.session_id = x.id and h.status = 'held') as held
      into s from public.dine_sessions x where x.table_id = v_tid and x.status = 'open';
    if found then
      if s.total > 0 or s.held then
        raise exception 'Room % still has an old food bill of %. Settle it in Kitchen and tables first.', v_room, public.push_inr(s.total) using errcode = 'P0001';
      end if;
      update public.dine_sessions set status = 'cancelled', closed_at = now() where id = s.id;
    end if;
  end loop;
  update public.stay_bookings set status = 'in', in_at = now() where id = b.id;
end;
$fn$;

create or replace function public.stay_kyc(p jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp
as $fn$
  select case when p ->> 't' in ('Aadhaar', 'Driving licence', 'Voter ID', 'Passport', 'PAN', 'Other')
              then jsonb_build_object('t', p ->> 't', 'no', upper(right(regexp_replace(coalesce(p ->> 'no', ''), '[^0-9A-Za-z]', '', 'g'), 4))) end;
$fn$;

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
    update public.stay_bookings set status = 'booked', in_at = null, leave_at = null, leave_t = null where id = b.id;
    v_what := 'Check-in taken back';

  elsif p_action = 'edit' then
    if b.status not in ('unpaid', 'booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if p ? 'name' and char_length(btrim(coalesce(p ->> 'name', ''))) not between 2 and 60 then raise exception 'Write the guest''s name.' using errcode = 'P0001'; end if;
    if coalesce(p ->> 'phone', '') <> '' and right(regexp_replace(p ->> 'phone', '\D', '', 'g'), 10) !~ '^[6-9][0-9]{9}$' then raise exception 'The mobile number needs 10 digits.' using errcode = 'P0001'; end if;
    v_num := case when jsonb_typeof(p -> 'guests') = 'number' then public.stay_num(p, 'guests', 1, 60, b.guests)::integer else b.guests end;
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
    if v_amt < 0 and -v_amt > (v_bill ->> 'paid')::numeric then raise exception 'You received only % on this booking.', public.push_inr((v_bill ->> 'paid')::numeric) using errcode = 'P0001'; end if;
    if v_amt > 0 and b.status in ('out', 'cancelled') and v_amt > (v_bill ->> 'due')::numeric then
      raise exception 'Only % is left to pay.', public.push_inr((v_bill ->> 'due')::numeric) using errcode = 'P0001';
    end if;
    update public.stay_bookings set pays = b.pays || jsonb_build_object('how', v_how, 'amt', v_amt, 'at', now()),
           said_at = case when v_amt > 0 then null else said_at end, said_amt = case when v_amt > 0 then null else said_amt end where id = b.id;
    v_what := case when v_amt > 0 then public.push_inr(v_amt) || ' received, ' else public.push_inr(-v_amt) || ' given back, ' end || case v_how when 'upi' then 'UPI' when 'site' then 'travel site' else v_how end;
  elsif p_action = 'unmoney' then
    -- A wrong entry. Money that came through Razorpay is never wiped.
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    select x.value into f from jsonb_array_elements(b.pays) with ordinality x where x.ordinality = public.stay_num(p, 'i', 0, 200, -1) + 1;
    if f is null or f ->> 'how' = 'online' then raise exception 'This payment cannot be taken off.' using errcode = 'P0001'; end if;
    update public.stay_bookings set pays = b.pays - public.stay_num(p, 'i', 0, 200, -1)::integer where id = b.id;
    v_what := 'Took off a payment of ' || public.push_inr((f ->> 'amt')::numeric);
  elsif p_action = 'got' then
    if b.said_at is null then return; end if;
    update public.stay_bookings set pays = b.pays || jsonb_build_object('how', 'upi', 'amt', b.said_amt, 'at', now()), said_at = null, said_amt = null where id = b.id;
    v_what := public.push_inr(b.said_amt) || ' received, UPI';
  elsif p_action = 'notgot' then
    update public.stay_bookings set said_at = null, said_amt = null where id = b.id;
    v_what := 'UPI payment did not come';

  elsif p_action = 'charge' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    if char_length(v_text) < 2 or v_amt = 0 or abs(v_amt) > 500000 then raise exception 'Write what it is and how much.' using errcode = 'P0001'; end if;
    if jsonb_array_length(b.extras) >= 40 then raise exception 'That is a lot on one bill.' using errcode = 'P0001'; end if;
    if v_amt < 0 and (public.stay_bill(b) ->> 'room')::numeric + v_amt < 0 then raise exception 'The discount is more than the bill.' using errcode = 'P0001'; end if;
    update public.stay_bookings set extras = b.extras || jsonb_build_object('id', (select coalesce(max((x.value ->> 'id')::integer), 0) + 1 from jsonb_array_elements(b.extras) x), 't', v_text, 'amt', v_amt) where id = b.id;
    v_what := v_text || ', ' || case when v_amt < 0 then public.push_inr(-v_amt) || ' less' else public.push_inr(v_amt) end;
  elsif p_action = 'uncharge' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    select x.value ->> 't' into v_text from jsonb_array_elements(b.extras) x where x.value ->> 'id' = p ->> 'id';
    if v_text is null then return; end if;
    update public.stay_bookings set extras = (select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) from jsonb_array_elements(b.extras) with ordinality x where x.value ->> 'id' <> p ->> 'id') where id = b.id;
    v_what := 'Took off: ' || v_text;

  elsif p_action = 'dates' then
    if b.status not in ('booked', 'in') then raise exception 'This stay is over.' using errcode = 'P0001'; end if;
    v_from := case when b.status = 'in' then b.from_d else coalesce(public.stay_date(p ->> 'from'), b.from_d) end;
    v_to   := public.stay_date(p ->> 'to');
    if v_to is null or v_to <= v_from or v_to - v_from > 200 then raise exception 'Choose the day they come and the day they leave.' using errcode = 'P0001'; end if;
    if b.status = 'booked' and v_from <> b.from_d and v_from < v_today then raise exception 'That day is already over.' using errcode = 'P0001'; end if;
    if b.status = 'in' and v_to < v_today then raise exception 'That day is already over.' using errcode = 'P0001'; end if;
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

  elsif p_action = 'out' then
    if b.status <> 'in' then raise exception 'This guest is not in a room.' using errcode = 'P0001'; end if;
    if p ->> 'bill' = 'stayed' and b.to_d > v_today then
      -- Leaving early and paying only for the nights they slept here (at least one).
      v_to := greatest(v_today, b.from_d + 1);
      update public.stay_bookings set to_d = v_to, nights = (select jsonb_agg(x.value order by x.ordinality) from jsonb_array_elements(b.nights) with ordinality x where (x.value ->> 1)::date < v_to)
       where id = b.id returning * into b;
    end if;
    v_food := public.stay_food(b);
    if exists (select 1 from jsonb_array_elements(v_food) x where (x.value ->> 'wait')::integer > 0) then
      raise exception 'A food order from this room is waiting for your OK. Accept or cancel it in Kitchen and tables first.' using errcode = 'P0001', detail = 'food';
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
      if (f ->> 'amt')::numeric <= 0 then
        update public.dine_sessions set status = 'cancelled', closed_at = now() where id = (f ->> 'sid')::uuid;
      elsif v_later then
        update public.dine_sessions set status = 'closed', closed_at = now() where id = (f ->> 'sid')::uuid;
      else
        f := f || jsonb_build_object('order', public.stay_food_paid((f ->> 'sid')::uuid, case public.stay_how(b) when 'site' then 'upi' else public.stay_how(b) end));
      end if;
      v_food := jsonb_set(v_food, array[v_num::text], f);
    end loop;
    select coalesce(jsonb_agg(x.value order by x.ordinality), '[]'::jsonb) into v_food from jsonb_array_elements(v_food) with ordinality x where (x.value ->> 'amt')::numeric > 0;
    update public.stay_bookings set status = 'out', out_at = now(), pays = b.pays, food = v_food, later = v_later, leave_at = null, leave_t = null,
           said_at = null, said_amt = null where id = b.id;
    delete from public.stay_nights where booking_id = b.id and night >= v_today;      -- the room can be given again tonight
    perform public.stay_dirty(b.store_slug, b.rooms);
    v_what := 'Checked out' || case when v_later then ', ' || public.push_inr(v_due) || ' to be paid later' when v_due > 0 then ', ' || public.push_inr(v_due) || ' received' else '' end;

  elsif p_action = 'askdone' then
    update public.stay_bookings set asks = (select coalesce(jsonb_agg(case when x.value ->> 'k' = p ->> 'k' and x.value -> 'done' = 'null'::jsonb then x.value || jsonb_build_object('done', now()) else x.value end order by x.ordinality), '[]'::jsonb)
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
  if b.status = 'out' and b.order_id is null and (public.stay_bill(b) ->> 'due')::numeric <= 0 then
    update public.stay_bookings set later = false where id = b.id;
    perform public.stay_order(b.id);
  end if;
  update public.stay_bookings set seen_at = now() where id = b.id;
  perform public.stay_log(b.id, 'Hotel', coalesce(v_what, p_action));
end;
$fn$;

create or replace function public.stay_board_json(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object('now', now(), 'today', public.stay_today(),
    'online', exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected'),
    'bookings', (select coalesce(jsonb_agg(public.stay_json(b, 'hotel') order by b.from_d, b.no), '[]'::jsonb) from (
        select * from public.stay_bookings x where x.store_slug = p_slug
           and (x.status in ('booked', 'in') or (x.status = 'unpaid' and x.hold_until > now()) or x.later
                or (x.status = 'out' and x.out_at > now() - interval '40 days')
                or (x.status = 'cancelled' and (x.cancelled_by <> 'time' or x.pays <> '[]'::jsonb) and (x.cancelled_at > now() - interval '15 days' or public.stay_paid_sum(x) > x.keep)))
         order by x.to_d desc limit 1500) b),
    'rooms', (select coalesce(jsonb_agg(jsonb_build_object('r', x.room, 'st', x.state, 'why', x.why, 'till', x.till) order by x.room), '[]'::jsonb)
                from public.stay_rooms x where x.store_slug = p_slug and (x.state = 'dirty' or x.till is null or x.till > public.stay_today())));
$fn$;

create or replace function public.stay_board(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  perform public.stay_tidy(p_slug);
  -- A repair that is over opens the room by itself.
  delete from public.stay_rooms where store_slug = p_slug and state = 'shut' and till <= public.stay_today();
  return public.stay_board_json(p_slug);
end;
$fn$;

-- Small, for every screen of the dashboard: what waits for the owner.
create or replace function public.stay_alerts(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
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
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);
  if not exists (select 1 from public.stay_bookings x where x.id = p_id and x.store_slug = p_slug) then
    raise exception 'This booking was not found.' using errcode = 'P0002';
  end if;
  perform public.stay_do(p_id, p_action, coalesce(p, '{}'::jsonb));
  return public.stay_board_json(p_slug);
end;
$fn$;

-- A booking the front desk writes down: a phone call, a guest at the door, a
-- booking from a travel site, or somebody who was already here on the first day.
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
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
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

-- One room: clean, dirty, shut (why, till), open.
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
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  perform public.stay_lock(p_slug);
  perform public.stay_tidy(p_slug);
  if p_action = 'clean' then
    delete from public.stay_rooms where store_slug = p_slug and room = p_room and state = 'dirty';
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

-- The guest register for a time: everybody who came in those days.
create or replace function public.stay_register(p_slug text, p_hashed_pin text, p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Choose up to one year.' using errcode = 'P0001'; end if;
  return (select coalesce(jsonb_agg(public.stay_json(b, 'hotel') - 'log' order by b.in_at), '[]'::jsonb) from (
            select * from public.stay_bookings x where x.store_slug = p_slug and x.in_at is not null
               and (x.in_at at time zone 'Asia/Kolkata')::date between p_from and p_to order by x.in_at limit 5000) b);
end;
$fn$;

-- A menu card for every room, to print or write from Kitchen and tables.
create or replace function public.stay_cards(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_room text;
  v_n    integer := 0;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  for v_room in select x.value from public.stores s, jsonb_array_elements(public.stay_rules(s.config) -> 'types') t, jsonb_array_elements_text(t.value -> 'rooms') x where s.slug = p_slug loop
    if public.stay_table(p_slug, v_room) is null then perform public.stay_table_make(p_slug, v_room); v_n := v_n + 1; end if;
  end loop;
  return jsonb_build_object('made', v_n);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 9. Paying online: only the edge function "booking-pay" (service role)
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
    v_amt := (public.stay_bill(b) ->> 'due')::numeric;
    if v_amt > 0 then v_kind := 'bill'; end if;
  end if;
  return jsonb_build_object('id', b.id, 'slug', b.store_slug, 'no', b.no, 'kind', v_kind, 'amount', v_amt, 'rz_order', b.rz_order, 'rz_kind', b.rz_kind);
end;
$fn$;

create or replace function public.stay_pay_started(p_id uuid, p_kind text, p_order text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $fn$
  update public.stay_bookings set rz_order = p_order, rz_kind = p_kind,
         hold_until = case when status = 'unpaid' then greatest(hold_until, now() + interval '10 minutes') else hold_until end where id = p_id;
$fn$;

-- Every payment is written down once, also a late one or one too many: what is
-- more than the bill shows at the front desk as money to give back.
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
begin
  select * into b from public.stay_bookings x where x.id = p_id;
  if not found or coalesce(p_ref, '') = '' or coalesce(p_amount, 0) <= 0 then return jsonb_build_object('ok', false); end if;
  perform public.stay_lock(b.store_slug);
  select * into b from public.stay_bookings x where x.id = p_id for update;
  if exists (select 1 from jsonb_array_elements(b.pays) x where x.value ->> 'ref' = p_ref) then return jsonb_build_object('ok', true, 'again', true); end if;
  update public.stay_bookings set pays = b.pays || jsonb_build_object('how', 'online', 'amt', p_amount, 'at', now(), 'ref', p_ref), rz_order = null, rz_kind = null where id = b.id returning * into b;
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
    if b.status = 'out' and (public.stay_bill(b) ->> 'due')::numeric <= 0 then
      update public.stay_bookings set later = false where id = b.id;
      perform public.stay_order(b.id);
    end if;
  end if;
  perform public.stay_log(b.id, 'Guest', v_what);
  perform public.stay_say(b.store_slug, v_title, split_part(b.name, ' ', 1) || ', ' || public.stay_what(b) || ', ' || public.stay_many(b.to_d - b.from_d, 'night') || ', ' || public.push_inr(p_amount) || ' paid', 'stay-' || b.id || '-' || right(p_ref, 6));
  return jsonb_build_object('ok', true);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 10. Who may call what
-- -----------------------------------------------------------------------------
do $grants$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'stay\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.name in ('stay_shop', 'stay_book', 'stay_booking', 'stay_change', 'stay_board', 'stay_alerts', 'stay_set', 'stay_add', 'stay_room', 'stay_register', 'stay_cards') then
      execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
    elsif f.name in ('stay_pay_info', 'stay_pay_started', 'stay_paid_online') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end
$grants$;

commit;
