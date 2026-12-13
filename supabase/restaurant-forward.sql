-- ===========================================================================
--  PocketLink Restaurant: tables, table ordering, kitchen, table bill
--  FORWARD
--
--  The founder (2026-11-30): replace the Restaurant type with a dine-in
--  system. An NFC card (or QR sticker) on each table opens
--  pocketlink.store/<shop>/t/<table>-<code>; guests see the menu, order, and
--  the order reaches the kitchen screen and the counter; guests pay from the
--  phone or at the counter; Google review and Instagram on the same page.
--
--  WHAT THIS ADDS
--    dine_settings       one row per shop: GST on bills, tip, review link,
--                        Instagram, Wi-Fi, kitchen PIN (hash), bill numbers
--    dine_tables         the shop's tables; `code` is the secret in the card
--                        link, so nobody orders from home with a guessed URL
--    dine_sessions       one party at one table, from first order to cleared
--    dine_rounds         each order a table sends (a kitchen ticket)
--    dine_kitchen_marks  kitchen progress of ONLINE orders (delivery/pickup),
--                        kept here so public.orders gets no new column
--  All five: RLS on, no policies, no grants to anon/authenticated. Every read
--  and write goes through the SECURITY DEFINER functions below.
--
--  MONEY
--    * Dish prices are read from the shop's own menu (stores.config.products)
--      when the order is placed. The browser never says what a dish costs.
--    * When the table pays, ONE row is written to public.orders for the whole
--      bill (destination "Table 5 . Dine-in"), so Orders, Stats, Payments,
--      Hisaab and Customers count it like any other sale. Paying online uses
--      the existing payments-create-order / payments-verify functions on that
--      row, unchanged: they read the amount from the row, never the browser.
--    * The orders INSERT goes through orders_insert_guard like every insert
--      (status 'new', not paid); the row is then moved to 'delivered' (the
--      food was served) and, for a counter payment, marked paid.
--
--  FUNCTIONS
--    Guests (anon; the table code is the key):
--      dine_table, dine_order, dine_call, dine_pay_start, dine_bill(token)
--    Owner (PIN):
--      dine_board, dine_tables_save, dine_table_card, dine_settings_save,
--      dine_staff_order, dine_paid, dine_print, dine_clear, dine_alert_done,
--      dine_move
--    Kitchen (kitchen PIN or owner PIN):
--      dine_kitchen, dine_round_set, dine_kitchen_order
--
--  Order: this -> restaurant-verify.sql. Undo: restaurant-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.dine_settings (
  store_slug        text        primary key,
  first_order       text        not null default 'kitchen',
  gst_on            boolean     not null default false,
  gst_rate          numeric     not null default 5,
  gstin             text,
  fssai             text,
  tip_on            boolean     not null default true,
  google_review_url text,
  instagram         text,
  wifi_name         text,
  wifi_pass         text,
  kitchen_pin_hash  text,
  bill_seq          integer     not null default 0,
  updated_at        timestamptz not null default now(),
  constraint dine_settings_first_order check (first_order in ('kitchen', 'waiter')),
  constraint dine_settings_gst_rate    check (gst_rate >= 0 and gst_rate <= 28)
);

create table if not exists public.dine_tables (
  id               uuid        primary key default gen_random_uuid(),
  store_slug       text        not null,
  label            text        not null,
  area             text        not null default '',
  seats            integer,
  code             text        not null,
  sort             integer     not null default 0,
  active           boolean     not null default true,
  card_written_at  timestamptz,
  waiter_called_at timestamptz,
  bill_asked_at    timestamptz,
  created_at       timestamptz not null default now(),
  constraint dine_tables_label check (char_length(label) between 1 and 12),
  constraint dine_tables_area  check (char_length(area) <= 30),
  constraint dine_tables_seats check (seats is null or seats between 1 and 50)
);
create unique index if not exists dine_tables_code_uq  on public.dine_tables (code);
create unique index if not exists dine_tables_label_uq on public.dine_tables (store_slug, lower(label)) where active;
create index        if not exists dine_tables_slug_idx on public.dine_tables (store_slug, sort);

create table if not exists public.dine_sessions (
  id            uuid        primary key default gen_random_uuid(),
  store_slug    text        not null,
  table_id      uuid        not null references public.dine_tables(id) on delete cascade,
  status        text        not null default 'open',
  guest_name    text,
  guest_phone   text,
  tip           numeric     not null default 0,
  bill_order_id uuid,
  bill_no       text,
  bill_token    text        not null,
  paid_by       text,
  paid_at       timestamptz,
  opened_at     timestamptz not null default now(),
  closed_at     timestamptz,
  constraint dine_sessions_status check (status in ('open', 'paid', 'closed', 'cancelled')),
  constraint dine_sessions_tip    check (tip >= 0 and tip <= 100000)
);
create unique index if not exists dine_sessions_live_uq  on public.dine_sessions (table_id) where status in ('open', 'paid');
create unique index if not exists dine_sessions_token_uq on public.dine_sessions (bill_token);
create index        if not exists dine_sessions_slug_idx on public.dine_sessions (store_slug, opened_at desc);
create index        if not exists dine_sessions_bill_idx on public.dine_sessions (bill_order_id) where bill_order_id is not null;

create table if not exists public.dine_rounds (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null,
  session_id uuid        not null references public.dine_sessions(id) on delete cascade,
  round_no   integer     not null,
  items      jsonb       not null,
  note       text,
  subtotal   numeric     not null,
  status     text        not null default 'new',
  by_staff   boolean     not null default false,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at   timestamptz,
  served_at  timestamptz,
  constraint dine_rounds_status check (status in ('held', 'new', 'cooking', 'ready', 'served', 'cancelled'))
);
create index if not exists dine_rounds_session_idx on public.dine_rounds (session_id, round_no);
create index if not exists dine_rounds_kitchen_idx on public.dine_rounds (store_slug, created_at desc);

create table if not exists public.dine_kitchen_marks (
  order_id   uuid        primary key,
  store_slug text        not null,
  status     text        not null,
  updated_at timestamptz not null default now(),
  constraint dine_kitchen_marks_status check (status in ('new', 'cooking', 'ready', 'served'))
);

alter table public.dine_settings      enable row level security;
alter table public.dine_tables        enable row level security;
alter table public.dine_sessions      enable row level security;
alter table public.dine_rounds        enable row level security;
alter table public.dine_kitchen_marks enable row level security;
revoke all on public.dine_settings, public.dine_tables, public.dine_sessions, public.dine_rounds, public.dine_kitchen_marks
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Internal helpers (no grants: only the functions below call them)
-- ---------------------------------------------------------------------------

-- 8 characters, no look-alikes (0/o, 1/l/i). 31^8 = 8.5e11 codes.
create or replace function public.dine_new_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  a constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  r text;
begin
  loop
    r := '';
    for i in 1..8 loop
      r := r || substr(a, 1 + floor(random() * length(a))::int, 1);
    end loop;
    exit when not exists (select 1 from public.dine_tables where code = r);
  end loop;
  return r;
end;
$fn$;

-- A 10-digit Indian mobile number, or null.
create or replace function public.dine_phone(p text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case when right(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), 10) ~ '^[6-9][0-9]{9}$'
              then right(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), 10) end;
$fn$;

-- The shop exists and is not paused or removed in PocketLink Admin.
create or replace function public.dine_store_open(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.stores s
     where s.slug = p_slug
       and coalesce(s.config ->> 'adminStatus', '') not in ('paused', 'deleted')
  );
$fn$;

-- Kitchen screen access: the kitchen PIN or the owner PIN. A wrong PIN is
-- recorded by verify_store_pin, and the same lock-out (10 wrong tries per
-- address, 50 per shop, in 15 minutes) is checked BEFORE the kitchen PIN, so a
-- locked-out address cannot keep guessing the kitchen PIN either.
create or replace function public.dine_kitchen_ok(p_slug text, p_hashed_pin text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_ip         text;
  v_fails_ip   integer := 0;
  v_fails_slug integer := 0;
begin
  if p_slug is null or coalesce(p_hashed_pin, '') = '' then
    return false;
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
    return false;
  end if;
  if exists (select 1 from public.dine_settings d where d.store_slug = p_slug and d.kitchen_pin_hash = p_hashed_pin) then
    return true;
  end if;
  return coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false);
end;
$fn$;

-- Prices one order from the shop's own menu. Mirrors shared/pricing.mjs
-- resolveLineStrict: the price-driving option (variants) and the extra choice
-- groups (variantExtras, each option an optional +addPrice). A named option
-- that does not exist is refused, never swapped for another.
--   p_items: [{ "id": <product id>, "qty": 1..50, "variant": "Half",
--               "extras": ["Cheese", ...] }]
--   ->      { "lines": [{productId, name, price, qty, variant, foodType}], "subtotal": n }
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
  gi         integer;
  v_lines    jsonb := '[]'::jsonb;
  v_sub      numeric := 0;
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
    if lower(coalesce(p ->> 'inStock', '')) = 'false' then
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

    v_lines := v_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'productId', p ->> 'id',
      'name',      left(coalesce(p ->> 'name', ''), 120),
      'price',     v_price,
      'qty',       v_qty,
      'variant',   case when cardinality(v_picks) > 0 then array_to_string(v_picks, ', ') end,
      'foodType',  nullif(p ->> 'foodType', '')
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
$fn$;

-- Bill maths for one table: food (orders the kitchen accepted), GST when the
-- shop charges it, the tip, rounded to the rupee.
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
  v_gst  numeric := 0;
  v_raw  numeric;
  v_tot  numeric;
begin
  select s.store_slug, s.tip into v_slug, v_tip from public.dine_sessions s where s.id = p_session_id;
  select d.gst_on, d.gst_rate into v_on, v_rate from public.dine_settings d where d.store_slug = v_slug;
  v_on := coalesce(v_on, false);
  v_rate := coalesce(v_rate, 5);
  select coalesce(sum(r.subtotal), 0) into v_sub
    from public.dine_rounds r
   where r.session_id = p_session_id and r.status in ('new', 'cooking', 'ready', 'served');
  if v_on then
    v_gst := round(v_sub * v_rate / 100, 2);
  end if;
  v_raw := v_sub + v_gst + coalesce(v_tip, 0);
  v_tot := round(v_raw);
  return jsonb_build_object(
    'subtotal', v_sub, 'gstOn', v_on, 'gstRate', v_rate, 'gst', v_gst,
    'tip', coalesce(v_tip, 0), 'roundOff', v_tot - v_raw, 'total', v_tot);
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
           'productId', z.pid, 'name', z.name, 'variant', z.variant, 'price', z.price, 'qty', z.qty))
           order by z.first_at, z.name), '[]'::jsonb)
    from (
      select i.value ->> 'productId' as pid,
             i.value ->> 'name'      as name,
             i.value ->> 'variant'   as variant,
             (i.value ->> 'price')::numeric as price,
             sum((i.value ->> 'qty')::integer) as qty,
             min(r.created_at) as first_at
        from public.dine_rounds r, jsonb_array_elements(r.items) i
       where r.session_id = p_session_id and r.status in ('new', 'cooking', 'ready', 'served')
       group by 1, 2, 3, 4
    ) z;
$fn$;

create or replace function public.dine_settings_json(p_slug text, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'firstOrder',      coalesce(d.first_order, 'kitchen'),
           'gstOn',           coalesce(d.gst_on, false),
           'gstRate',         coalesce(d.gst_rate, 5),
           'tipOn',           coalesce(d.tip_on, true),
           'googleReviewUrl', d.google_review_url,
           'instagram',       d.instagram,
           'wifiName',        d.wifi_name,
           'wifiPass',        d.wifi_pass,
           'gstin',           d.gstin,
           'fssai',           d.fssai)
         || case when p_full then jsonb_build_object('kitchenPinSet', d.kitchen_pin_hash is not null) else '{}'::jsonb end
    from (select 1) one
    left join public.dine_settings d on d.store_slug = p_slug;
$fn$;

-- One party's orders and bill. p_full: the owner's view (full name and phone,
-- bill link). A guest sees the first name, a masked phone, and the bill link
-- only once it is paid.
create or replace function public.dine_session_json(p_session_id uuid, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'id',          s.id,
           'status',      s.status,
           'guestName',   case when p_full then s.guest_name else split_part(coalesce(s.guest_name, ''), ' ', 1) end,
           'guestPhone',  case when p_full then s.guest_phone
                               when s.guest_phone is null then null
                               else left(s.guest_phone, 2) || 'xxxxx' || right(s.guest_phone, 3) end,
           'openedAt',    s.opened_at,
           'paidAt',      s.paid_at,
           'paidBy',      s.paid_by,
           'billNo',      s.bill_no,
           'billToken',   case when p_full or s.status = 'paid' then s.bill_token end,
           'rounds',      (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', r.id, 'no', r.round_no, 'status', r.status, 'items', r.items,
                              'note', r.note, 'subtotal', r.subtotal, 'byStaff', r.by_staff,
                              'createdAt', r.created_at) order by r.round_no), '[]'::jsonb)
                             from public.dine_rounds r where r.session_id = s.id))
         || public.dine_totals(s.id)
    from public.dine_sessions s
   where s.id = p_session_id;
$fn$;

-- A bill paid online (payments-verify marked its orders row paid): the table
-- turns paid and its "wants the bill" alert goes away.
create or replace function public.dine_sync_paid(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  with paid as (
    update public.dine_sessions s
       set status  = 'paid',
           paid_at = coalesce(o.paid_at, now()),
           paid_by = coalesce(s.paid_by, 'online')
      from public.orders o
     where s.store_slug = p_slug
       and s.status = 'open'
       and s.bill_order_id = o.id
       and o.paid is true
    returning s.table_id
  )
  update public.dine_tables t
     set bill_asked_at = null
   where t.id in (select table_id from paid);
end;
$fn$;

-- The table's bill number, given once: ABC-0001, ABC-0002 ... per shop.
create or replace function public.dine_bill_no(p_session_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_slug text;
  v_no   text;
  v_seq  integer;
begin
  select s.store_slug, s.bill_no into v_slug, v_no from public.dine_sessions s where s.id = p_session_id for update;
  if v_no is not null then
    return v_no;
  end if;
  insert into public.dine_settings (store_slug) values (v_slug) on conflict (store_slug) do nothing;
  update public.dine_settings set bill_seq = bill_seq + 1 where store_slug = v_slug returning bill_seq into v_seq;
  v_no := upper(left(regexp_replace(v_slug, '[^a-zA-Z0-9]', '', 'g'), 3)) || '-' || lpad(v_seq::text, 4, '0');
  update public.dine_sessions set bill_no = v_no where id = p_session_id;
  return v_no;
end;
$fn$;

-- Writes (or refreshes) the table's ONE row in public.orders. Never touches a
-- row that is already paid.
create or replace function public.dine_bill_order(p_session_id uuid, p_method text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s       record;
  v_label text;
  v_no    text;
  v_tot   jsonb;
  v_lines jsonb;
  v_count integer;
  v_id    uuid;
  v_name  text;
  v_notes text;
begin
  v_no := public.dine_bill_no(p_session_id);
  select * into s from public.dine_sessions x where x.id = p_session_id for update;
  select t.label into v_label from public.dine_tables t where t.id = s.table_id;
  v_tot := public.dine_totals(p_session_id);
  if (v_tot ->> 'subtotal')::numeric <= 0 then
    raise exception 'Nothing to bill yet.' using errcode = 'P0001';
  end if;
  v_lines := public.dine_bill_lines(p_session_id);
  select coalesce(sum((x.value ->> 'qty')::integer), 0) into v_count from jsonb_array_elements(v_lines) x;
  v_name  := coalesce(nullif(btrim(s.guest_name), ''), 'Table ' || v_label || ' guest');
  v_notes := 'Dine-in bill ' || v_no
          || case when s.tip > 0 then ' ' || chr(183) || ' tip ' || chr(8377) || trim(trailing '.' from to_char(s.tip, 'FM9999990.##')) else '' end;

  if s.bill_order_id is null then
    v_id := gen_random_uuid();
    insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode,
                               payment_method, notes, items, item_count, subtotal, tax, shipping,
                               packaging, cod_fee, total, status)
    values (v_id, s.store_slug, v_name, coalesce(s.guest_phone, ''),
            'Table ' || v_label || ' ' || chr(183) || ' Dine-in', '',
            p_method, v_notes, v_lines, v_count, (v_tot ->> 'subtotal')::numeric, (v_tot ->> 'gst')::numeric,
            0, 0, 0, (v_tot ->> 'total')::numeric, 'new');
    -- orders_insert_guard made it 'new'; the food was served, so it is delivered.
    update public.orders set status = 'delivered' where id = v_id;
    update public.dine_sessions set bill_order_id = v_id where id = p_session_id;
  else
    v_id := s.bill_order_id;
    update public.orders
       set items          = v_lines,
           item_count     = v_count,
           subtotal       = (v_tot ->> 'subtotal')::numeric,
           tax            = (v_tot ->> 'gst')::numeric,
           total          = (v_tot ->> 'total')::numeric,
           payment_method = p_method,
           notes          = v_notes,
           customer_name  = v_name,
           customer_phone = coalesce(s.guest_phone, ''),
           status         = case when status in ('cancelled', 'abandoned', 'new') then 'delivered' else status end
     where id = v_id and paid is not true;
  end if;
  return v_id;
end;
$fn$;

-- After the table's orders change: keep an unpaid bill row in step (or cancel
-- it when nothing is left to pay).
create or replace function public.dine_bill_resync(p_session_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_order  uuid;
  v_status text;
  v_method text;
begin
  select s.bill_order_id, s.status into v_order, v_status from public.dine_sessions s where s.id = p_session_id;
  if v_order is null or v_status <> 'open' then
    return;
  end if;
  if (public.dine_totals(p_session_id) ->> 'subtotal')::numeric <= 0 then
    update public.orders set status = 'cancelled' where id = v_order and paid is not true;
    return;
  end if;
  select o.payment_method into v_method from public.orders o where o.id = v_order;
  perform public.dine_bill_order(p_session_id, coalesce(v_method, ''));
end;
$fn$;

-- What a guest at the table sees.
create or replace function public.dine_table_json(p_table_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'table',        jsonb_build_object('label', t.label, 'area', t.area),
           'settings',     public.dine_settings_json(t.store_slug, false),
           'session',      (select public.dine_session_json(s.id, false)
                              from public.dine_sessions s
                             where s.table_id = t.id
                               and (s.status = 'open' or (s.status = 'paid' and s.paid_at > now() - interval '45 minutes'))
                             order by s.opened_at desc limit 1),
           'waiterCalled', coalesce(t.waiter_called_at > now() - interval '15 minutes', false),
           'billAsked',    coalesce(t.bill_asked_at > now() - interval '30 minutes', false),
           'payOnline',    exists (select 1 from public.store_payment_accounts a
                                    where a.store_slug = t.store_slug and a.status = 'connected'))
    from public.dine_tables t
   where t.id = p_table_id;
$fn$;

-- The owner's whole floor.
create or replace function public.dine_board_json(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'tables', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', t.id, 'label', t.label, 'area', t.area, 'seats', t.seats, 'code', t.code,
                      'sort', t.sort, 'cardWrittenAt', t.card_written_at,
                      'waiterCalledAt', t.waiter_called_at, 'billAskedAt', t.bill_asked_at,
                      'session', (select public.dine_session_json(s.id, true) from public.dine_sessions s
                                   where s.table_id = t.id and s.status in ('open', 'paid') limit 1))
                    order by t.sort, t.label)
               from public.dine_tables t
              where t.store_slug = p_slug and t.active), '[]'::jsonb),
           'settings', public.dine_settings_json(p_slug, true),
           'today', (select jsonb_build_object('bills', count(*), 'total', coalesce(sum(o.total), 0))
                       from public.dine_sessions s
                       join public.orders o on o.id = s.bill_order_id
                      where s.store_slug = p_slug
                        and s.status in ('paid', 'closed')
                        and s.paid_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')),
           'now', now());
$fn$;

-- The table a guest's link points at, if the link and the shop are good.
create or replace function public.dine_table_by_code(p_slug text, p_code text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid;
begin
  if not public.dine_store_open(p_slug) then
    return null;
  end if;
  select t.id into v_id from public.dine_tables t
   where t.store_slug = p_slug and t.code = lower(btrim(coalesce(p_code, ''))) and t.active;
  return v_id;
end;
$fn$;

-- Adds one order to a table (guest or staff). Opens the table's bill when it
-- is the first order; a table that already paid starts a fresh bill.
create or replace function public.dine_add_round(p_table_id uuid, p_items jsonb, p_note text,
                                                 p_name text, p_phone text, p_by_staff boolean)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  t        record;
  v_priced jsonb;
  v_sid    uuid;
  v_status text;
  v_no     integer;
  v_last   timestamptz;
  v_name   text;
  v_phone  text;
  v_first  text;
begin
  select * into t from public.dine_tables x where x.id = p_table_id for update;

  if not p_by_staff then
    select max(r.created_at) into v_last
      from public.dine_rounds r join public.dine_sessions s on s.id = r.session_id
     where s.table_id = t.id;
    if v_last > now() - interval '8 seconds' then
      raise exception 'Your order was just sent. Wait a few seconds to send more.' using errcode = 'P0001';
    end if;
  end if;

  v_priced := public.dine_price_items(t.store_slug, p_items);

  select s.id into v_sid from public.dine_sessions s where s.table_id = t.id and s.status = 'paid';
  if v_sid is not null then
    update public.dine_sessions set status = 'closed', closed_at = now() where id = v_sid;
  end if;
  select s.id into v_sid from public.dine_sessions s where s.table_id = t.id and s.status = 'open';

  v_name  := nullif(left(btrim(coalesce(p_name, '')), 40), '');
  v_phone := public.dine_phone(p_phone);
  if v_sid is null then
    if not p_by_staff then
      if v_name is null then
        raise exception 'Please type your name.' using errcode = '22023';
      end if;
      if v_phone is null then
        raise exception 'Please type a 10-digit WhatsApp number.' using errcode = '22023';
      end if;
    end if;
    insert into public.dine_sessions (store_slug, table_id, guest_name, guest_phone, bill_token)
    values (t.store_slug, t.id, v_name, v_phone, replace(gen_random_uuid()::text, '-', ''))
    returning id into v_sid;
  else
    update public.dine_sessions
       set guest_name  = coalesce(guest_name, v_name),
           guest_phone = coalesce(guest_phone, v_phone)
     where id = v_sid;
  end if;

  select coalesce(max(r.round_no), 0) + 1 into v_no from public.dine_rounds r where r.session_id = v_sid;
  if v_no > 30 then
    raise exception 'This table has 30 orders already. Please ask a waiter.' using errcode = 'P0001';
  end if;

  select d.first_order into v_first from public.dine_settings d where d.store_slug = t.store_slug;
  v_status := case
    when p_by_staff then 'new'
    when coalesce(v_first, 'kitchen') = 'waiter'
         and not exists (select 1 from public.dine_rounds r where r.session_id = v_sid
                                                               and r.status in ('new', 'cooking', 'ready', 'served'))
      then 'held'
    else 'new' end;

  insert into public.dine_rounds (store_slug, session_id, round_no, items, note, subtotal, status, by_staff)
  values (t.store_slug, v_sid, v_no, v_priced -> 'lines',
          nullif(left(btrim(coalesce(p_note, '')), 200), ''),
          (v_priced ->> 'subtotal')::numeric, v_status, p_by_staff);

  perform public.dine_bill_resync(v_sid);
  return v_sid;
end;
$fn$;

revoke all on function public.dine_new_code()                                   from public, anon, authenticated;
revoke all on function public.dine_phone(text)                                  from public, anon, authenticated;
revoke all on function public.dine_store_open(text)                             from public, anon, authenticated;
revoke all on function public.dine_kitchen_ok(text, text)                       from public, anon, authenticated;
revoke all on function public.dine_price_items(text, jsonb)                     from public, anon, authenticated;
revoke all on function public.dine_totals(uuid)                                 from public, anon, authenticated;
revoke all on function public.dine_bill_lines(uuid)                             from public, anon, authenticated;
revoke all on function public.dine_settings_json(text, boolean)                 from public, anon, authenticated;
revoke all on function public.dine_session_json(uuid, boolean)                  from public, anon, authenticated;
revoke all on function public.dine_sync_paid(text)                              from public, anon, authenticated;
revoke all on function public.dine_bill_no(uuid)                                from public, anon, authenticated;
revoke all on function public.dine_bill_order(uuid, text)                       from public, anon, authenticated;
revoke all on function public.dine_bill_resync(uuid)                            from public, anon, authenticated;
revoke all on function public.dine_table_json(uuid)                             from public, anon, authenticated;
revoke all on function public.dine_board_json(text)                             from public, anon, authenticated;
revoke all on function public.dine_table_by_code(text, text)                    from public, anon, authenticated;
revoke all on function public.dine_add_round(uuid, jsonb, text, text, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Guests (the table code in the card link is the key)
-- ---------------------------------------------------------------------------
create or replace function public.dine_table(p_slug text, p_code text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := public.dine_table_by_code(p_slug, p_code);
begin
  if v_id is null then
    return null;
  end if;
  perform public.dine_sync_paid(p_slug);
  return public.dine_table_json(v_id);
end;
$fn$;

create or replace function public.dine_order(p_slug text, p_code text, p_items jsonb, p_note text, p_name text, p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := public.dine_table_by_code(p_slug, p_code);
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  perform public.dine_add_round(v_id, p_items, p_note, p_name, p_phone, false);
  return public.dine_table_json(v_id);
end;
$fn$;

-- p_kind: 'waiter' (call a waiter) or 'bill' (ask for the bill).
create or replace function public.dine_call(p_slug text, p_code text, p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := public.dine_table_by_code(p_slug, p_code);
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  if p_kind = 'waiter' then
    update public.dine_tables set waiter_called_at = now()
     where id = v_id and (waiter_called_at is null or waiter_called_at < now() - interval '30 seconds');
  elsif p_kind = 'bill' then
    update public.dine_tables set bill_asked_at = now()
     where id = v_id and (bill_asked_at is null or bill_asked_at < now() - interval '30 seconds');
  else
    raise exception 'unknown call' using errcode = '22023';
  end if;
  return public.dine_table_json(v_id);
end;
$fn$;

-- Pay from the phone: writes the bill row (payment_method 'online') and
-- returns its id for payments-create-order. The amount comes from the table's
-- orders and the tip, never from the browser.
create or replace function public.dine_pay_start(p_slug text, p_code text, p_tip numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id    uuid := public.dine_table_by_code(p_slug, p_code);
  v_sid   uuid;
  v_order uuid;
  v_tipok boolean;
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  select s.id into v_sid from public.dine_sessions s where s.table_id = v_id and s.status = 'open' for update;
  if v_sid is null then
    raise exception 'There is no open bill at this table.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.store_payment_accounts a where a.store_slug = p_slug and a.status = 'connected') then
    raise exception 'This restaurant does not take online payments. Please pay at the counter.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.dine_rounds r where r.session_id = v_sid and r.status = 'held') then
    raise exception 'A waiter has not seen your order yet. Please wait a moment.' using errcode = 'P0001';
  end if;
  select coalesce(d.tip_on, true) into v_tipok from (select 1) one left join public.dine_settings d on d.store_slug = p_slug;
  if p_tip is not null and (p_tip < 0 or p_tip > 100000) then
    raise exception 'Tip: 0 to 1,00,000.' using errcode = '22023';
  end if;
  update public.dine_sessions set tip = case when v_tipok then round(coalesce(p_tip, 0), 2) else 0 end where id = v_sid;
  v_order := public.dine_bill_order(v_sid, 'online');
  return jsonb_build_object('orderId', v_order, 'total', public.dine_totals(v_sid) -> 'total');
end;
$fn$;

-- The bill page (/bill/<token>): the guest gets the link once paid, the owner
-- any time. Nothing else about the shop that is not already public.
create or replace function public.dine_bill(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_sid  uuid;
  v_slug text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{32}$' then
    return null;
  end if;
  select s.id, s.store_slug into v_sid, v_slug from public.dine_sessions s where s.bill_token = p_token;
  if v_sid is null then
    return null;
  end if;
  perform public.dine_sync_paid(v_slug);
  return (
    select jsonb_build_object(
             'store',      jsonb_build_object(
                             'slug',    st.slug,
                             'name',    st.config ->> 'businessName',
                             'address', st.config ->> 'address',
                             'city',    st.config ->> 'city',
                             'phone',   st.config ->> 'whatsappNumber',
                             'theme',   st.config -> 'theme' ->> 'primary'),
             'gstin',           coalesce(nullif(d.gstin, ''), nullif(st.config ->> 'gst', '')),
             'fssai',           d.fssai,
             'googleReviewUrl', d.google_review_url,
             'instagram',       d.instagram,
             'billNo',          s.bill_no,
             'table',           t.label,
             'area',            t.area,
             'guestName',       split_part(coalesce(s.guest_name, ''), ' ', 1),
             'openedAt',        s.opened_at,
             'paidAt',          s.paid_at,
             'paidBy',          s.paid_by,
             'status',          s.status,
             'lines',           public.dine_bill_lines(s.id))
           || public.dine_totals(s.id)
      from public.dine_sessions s
      join public.dine_tables t on t.id = s.table_id
      join public.stores st on st.slug = s.store_slug
      left join public.dine_settings d on d.store_slug = s.store_slug
     where s.id = v_sid);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Owner (PIN)
-- ---------------------------------------------------------------------------
create or replace function public.dine_board(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  perform public.dine_sync_paid(p_slug);
  return public.dine_board_json(p_slug);
end;
$fn$;

-- p_tables: the shop's whole list, in order: [{id?, label, area, seats}].
-- A table left out is retired (its history stays); one with guests cannot be.
create or replace function public.dine_tables_save(p_slug text, p_hashed_pin text, p_tables jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  x       jsonb;
  v_keep  uuid[] := array[]::uuid[];
  v_id    uuid;
  v_label text;
  v_area  text;
  v_seats integer;
  v_sort  integer := 0;
  v_busy  text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if p_tables is null or jsonb_typeof(p_tables) <> 'array' or jsonb_array_length(p_tables) > 200 then
    raise exception 'Up to 200 tables.' using errcode = '22023';
  end if;

  for x in select value from jsonb_array_elements(p_tables) loop
    if (x ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_keep := v_keep || (x ->> 'id')::uuid;
    end if;
  end loop;

  select string_agg(t.label, ', ' order by t.sort) into v_busy
    from public.dine_tables t
   where t.store_slug = p_slug and t.active and not (t.id = any(v_keep))
     and exists (select 1 from public.dine_sessions s where s.table_id = t.id and s.status in ('open', 'paid'));
  if v_busy is not null then
    raise exception 'Table % still has guests. Clear it first.', v_busy using errcode = 'P0001';
  end if;
  update public.dine_tables set active = false
   where store_slug = p_slug and active and not (id = any(v_keep));

  begin
    for x in select value from jsonb_array_elements(p_tables) loop
      v_label := btrim(coalesce(x ->> 'label', ''));
      if char_length(v_label) < 1 or char_length(v_label) > 12 then
        raise exception 'A table name must be 1 to 12 characters.' using errcode = '22023';
      end if;
      v_area  := left(btrim(coalesce(x ->> 'area', '')), 30);
      v_seats := case when (x ->> 'seats') ~ '^[0-9]{1,2}$' and (x ->> 'seats')::integer between 1 and 50
                      then (x ->> 'seats')::integer end;
      v_id := case when (x ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   then (x ->> 'id')::uuid end;
      if v_id is not null and exists (select 1 from public.dine_tables t where t.id = v_id and t.store_slug = p_slug) then
        update public.dine_tables
           set label = v_label, area = v_area, seats = v_seats, sort = v_sort, active = true
         where id = v_id;
      else
        insert into public.dine_tables (store_slug, label, area, seats, sort, code)
        values (p_slug, v_label, v_area, v_seats, v_sort, public.dine_new_code());
      end if;
      v_sort := v_sort + 1;
    end loop;
  exception when unique_violation then
    raise exception 'Two tables have the same name. Give each table its own name.' using errcode = '23505';
  end;

  return public.dine_board_json(p_slug);
end;
$fn$;

-- p_action: 'written' (the NFC card was written) or 'new_code' (a new secret:
-- the old card and QR stop working, write the card again).
create or replace function public.dine_table_card(p_slug text, p_hashed_pin text, p_table_id uuid, p_action text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_code    text;
  v_written timestamptz;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if p_action = 'written' then
    update public.dine_tables set card_written_at = now()
     where id = p_table_id and store_slug = p_slug and active
    returning code, card_written_at into v_code, v_written;
  elsif p_action = 'new_code' then
    update public.dine_tables set code = public.dine_new_code(), card_written_at = null
     where id = p_table_id and store_slug = p_slug and active
    returning code, card_written_at into v_code, v_written;
  else
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if v_code is null then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', p_table_id, 'code', v_code, 'cardWrittenAt', v_written);
end;
$fn$;

-- p_settings: {firstOrder, gstOn, gstRate, gstin, fssai, tipOn, googleReviewUrl,
-- instagram, wifiName, wifiPass, kitchenPinHash, kitchenPinClear}. Keys left
-- out keep their value.
create or replace function public.dine_settings_save(p_slug text, p_hashed_pin text, p_settings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v      jsonb := coalesce(p_settings, '{}'::jsonb);
  d      public.dine_settings;
  v_txt  text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if jsonb_typeof(v) <> 'object' then
    raise exception 'settings must be an object' using errcode = '22023';
  end if;
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  select * into d from public.dine_settings where store_slug = p_slug for update;

  if v ? 'firstOrder' then
    if v ->> 'firstOrder' not in ('kitchen', 'waiter') then
      raise exception 'firstOrder: kitchen or waiter' using errcode = '22023';
    end if;
    d.first_order := v ->> 'firstOrder';
  end if;
  if v ? 'gstOn' then d.gst_on := coalesce((v ->> 'gstOn')::boolean, false); end if;
  if v ? 'tipOn' then d.tip_on := coalesce((v ->> 'tipOn')::boolean, true); end if;
  if v ? 'gstRate' then
    if coalesce(v ->> 'gstRate', '') !~ '^[0-9]{1,2}(\.[0-9]{1,2})?$' or (v ->> 'gstRate')::numeric > 28 then
      raise exception 'GST rate: 0 to 28.' using errcode = '22023';
    end if;
    d.gst_rate := (v ->> 'gstRate')::numeric;
  end if;
  if v ? 'gstin' then
    v_txt := upper(btrim(coalesce(v ->> 'gstin', '')));
    if v_txt <> '' and v_txt !~ '^[0-9]{2}[0-9A-Z]{13}$' then
      raise exception 'GSTIN must be 15 letters and numbers.' using errcode = '22023';
    end if;
    d.gstin := nullif(v_txt, '');
  end if;
  if v ? 'fssai' then
    v_txt := regexp_replace(coalesce(v ->> 'fssai', ''), '[^0-9]', '', 'g');
    if v_txt <> '' and v_txt !~ '^[0-9]{14}$' then
      raise exception 'The FSSAI licence number has 14 digits.' using errcode = '22023';
    end if;
    d.fssai := nullif(v_txt, '');
  end if;
  if v ? 'googleReviewUrl' then
    v_txt := btrim(coalesce(v ->> 'googleReviewUrl', ''));
    if v_txt <> '' and v_txt !~ '^https://' then
      v_txt := 'https://' || regexp_replace(v_txt, '^http://', '');
    end if;
    if v_txt <> '' and (char_length(v_txt) > 300 or v_txt ~ '\s') then
      raise exception 'That Google review link does not look right.' using errcode = '22023';
    end if;
    d.google_review_url := nullif(v_txt, '');
  end if;
  if v ? 'instagram' then
    v_txt := btrim(coalesce(v ->> 'instagram', ''));
    v_txt := regexp_replace(v_txt, '^(https?://)?(www\.)?instagram\.com/', '', 'i');
    v_txt := regexp_replace(regexp_replace(v_txt, '^@', ''), '[/?].*$', '');
    if v_txt <> '' and v_txt !~ '^[A-Za-z0-9._]{1,30}$' then
      raise exception 'Type the Instagram name, like @yourrestaurant.' using errcode = '22023';
    end if;
    d.instagram := nullif(v_txt, '');
  end if;
  if v ? 'wifiName' then d.wifi_name := nullif(left(btrim(coalesce(v ->> 'wifiName', '')), 40), ''); end if;
  if v ? 'wifiPass' then d.wifi_pass := nullif(left(btrim(coalesce(v ->> 'wifiPass', '')), 40), ''); end if;
  if coalesce((v ->> 'kitchenPinClear')::boolean, false) then
    d.kitchen_pin_hash := null;
  elsif v ? 'kitchenPinHash' then
    if coalesce(v ->> 'kitchenPinHash', '') !~ '^[0-9a-f]{64}$' then
      raise exception 'kitchen PIN missing' using errcode = '22023';
    end if;
    if exists (select 1 from public.stores s where s.slug = p_slug and s.pin = v ->> 'kitchenPinHash') then
      raise exception 'Use a different PIN from your own dashboard PIN.' using errcode = '22023';
    end if;
    d.kitchen_pin_hash := v ->> 'kitchenPinHash';
  end if;

  update public.dine_settings
     set first_order = d.first_order, gst_on = d.gst_on, gst_rate = d.gst_rate, gstin = d.gstin,
         fssai = d.fssai, tip_on = d.tip_on, google_review_url = d.google_review_url,
         instagram = d.instagram, wifi_name = d.wifi_name, wifi_pass = d.wifi_pass,
         kitchen_pin_hash = d.kitchen_pin_hash, updated_at = now()
   where store_slug = p_slug;
  return public.dine_settings_json(p_slug, true);
end;
$fn$;

-- A waiter takes the order for a table (guests without a phone, or a walk-in).
create or replace function public.dine_staff_order(p_slug text, p_hashed_pin text, p_table_id uuid,
                                                   p_items jsonb, p_note text, p_name text, p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug and t.active) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  perform public.dine_add_round(p_table_id, p_items, p_note, p_name, p_phone, true);
  return public.dine_board_json(p_slug);
end;
$fn$;

-- Paid at the counter: cash, UPI or card. Writes the bill row and marks it paid.
create or replace function public.dine_paid(p_slug text, p_hashed_pin text, p_session_id uuid, p_method text, p_tip numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s       record;
  v_order uuid;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if coalesce(p_method, '') not in ('cash', 'upi', 'card') then
    raise exception 'Paid by: cash, UPI or card.' using errcode = '22023';
  end if;
  if p_tip is not null and (p_tip < 0 or p_tip > 100000) then
    raise exception 'Tip: 0 to 1,00,000.' using errcode = '22023';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.id = p_session_id and x.store_slug = p_slug for update;
  if not found then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  if s.status = 'paid' then
    return public.dine_board_json(p_slug);
  end if;
  if s.status <> 'open' then
    raise exception 'This table is already cleared.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.dine_rounds r where r.session_id = s.id and r.status = 'held') then
    raise exception 'An order at this table is waiting for your OK. Accept or cancel it first.' using errcode = 'P0001';
  end if;
  if p_tip is not null then
    update public.dine_sessions set tip = round(p_tip, 2) where id = s.id;
  end if;
  v_order := public.dine_bill_order(s.id, p_method);
  -- paid_via 'seller': the shop recorded the payment (orders_paid_via_known
  -- allows razorpay, payment_link, seller, cod_delivery). How it was paid
  -- (cash / upi / card) is the row's payment_method and the bill's paid_by.
  update public.orders
     set paid = true, paid_at = coalesce(paid_at, now()), paid_via = 'seller'
   where id = v_order and paid is not true;
  update public.dine_sessions set status = 'paid', paid_at = now(), paid_by = p_method where id = s.id;
  update public.dine_tables set bill_asked_at = null, waiter_called_at = null where id = s.table_id;
  return public.dine_board_json(p_slug);
end;
$fn$;

-- Print the bill: gives the bill its number and returns the bill page token.
create or replace function public.dine_print(p_slug text, p_hashed_pin text, p_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_token text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  select s.bill_token into v_token from public.dine_sessions s where s.id = p_session_id and s.store_slug = p_slug;
  if v_token is null then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  perform public.dine_bill_no(p_session_id);
  return jsonb_build_object('token', v_token);
end;
$fn$;

-- Table cleaned. A paid table becomes free. An unpaid one only with p_cancel
-- (guests left, or opened by mistake): its orders are cancelled.
create or replace function public.dine_clear(p_slug text, p_hashed_pin text, p_table_id uuid, p_cancel boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s record;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.table_id = p_table_id and x.status in ('open', 'paid') for update;
  if found then
    if s.status = 'paid' then
      update public.dine_sessions set status = 'closed', closed_at = now() where id = s.id;
    elsif coalesce(p_cancel, false) then
      update public.dine_rounds set status = 'cancelled'
       where session_id = s.id and status in ('held', 'new', 'cooking', 'ready', 'served');
      update public.dine_sessions set status = 'cancelled', closed_at = now() where id = s.id;
      if s.bill_order_id is not null then
        update public.orders set status = 'cancelled' where id = s.bill_order_id and paid is not true;
      end if;
    else
      raise exception 'This table has not paid yet.' using errcode = 'P0001';
    end if;
  end if;
  update public.dine_tables set waiter_called_at = null, bill_asked_at = null where id = p_table_id;
  return public.dine_board_json(p_slug);
end;
$fn$;

-- p_kind: 'waiter', 'bill' or 'all'.
create or replace function public.dine_alert_done(p_slug text, p_hashed_pin text, p_table_id uuid, p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  update public.dine_tables
     set waiter_called_at = case when p_kind in ('waiter', 'all') then null else waiter_called_at end,
         bill_asked_at    = case when p_kind in ('bill', 'all') then null else bill_asked_at end
   where id = p_table_id and store_slug = p_slug;
  return public.dine_board_json(p_slug);
end;
$fn$;

-- Guests moved to another (free) table.
create or replace function public.dine_move(p_slug text, p_hashed_pin text, p_session_id uuid, p_table_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_from uuid;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  select s.table_id into v_from from public.dine_sessions s
   where s.id = p_session_id and s.store_slug = p_slug and s.status in ('open', 'paid') for update;
  if v_from is null then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug and t.active) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.dine_sessions s where s.table_id = p_table_id and s.status in ('open', 'paid')) then
    raise exception 'That table has guests.' using errcode = 'P0001';
  end if;
  update public.dine_sessions set table_id = p_table_id where id = p_session_id;
  update public.dine_tables t
     set waiter_called_at = f.waiter_called_at, bill_asked_at = f.bill_asked_at
    from public.dine_tables f
   where t.id = p_table_id and f.id = v_from;
  update public.dine_tables set waiter_called_at = null, bill_asked_at = null where id = v_from;
  if exists (select 1 from public.dine_sessions s where s.id = p_session_id and s.bill_order_id is not null) then
    update public.orders o
       set destination = 'Table ' || t.label || ' ' || chr(183) || ' Dine-in'
      from public.dine_sessions s, public.dine_tables t
     where s.id = p_session_id and o.id = s.bill_order_id and t.id = p_table_id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Kitchen (kitchen PIN or owner PIN)
-- ---------------------------------------------------------------------------
create or replace function public.dine_kitchen(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.dine_kitchen_ok(p_slug, p_hashed_pin) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'no', r.round_no, 'status', r.status, 'items', r.items, 'note', r.note,
               'createdAt', r.created_at, 'startedAt', r.started_at, 'readyAt', r.ready_at,
               'byStaff', r.by_staff, 'table', t.label, 'area', t.area)
             order by r.created_at)
        from public.dine_rounds r
        join public.dine_sessions s on s.id = r.session_id
        join public.dine_tables t on t.id = s.table_id
       where r.store_slug = p_slug
         and r.status in ('new', 'cooking', 'ready')
         and s.status in ('open', 'paid')
         and r.created_at > now() - interval '16 hours'), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'createdAt', o.created_at, 'name', o.customer_name, 'items', o.items,
               'notes', o.notes, 'destination', o.destination, 'paymentMethod', o.payment_method,
               'kitchen', coalesce(m.status, 'new'))
             order by o.created_at)
        from public.orders o
        left join public.dine_kitchen_marks m on m.order_id = o.id
       where o.store_slug = p_slug
         and o.created_at > now() - interval '16 hours'
         and o.status in ('new', 'confirmed')
         and coalesce(m.status, 'new') <> 'served'
         and not exists (select 1 from public.dine_sessions s where s.bill_order_id = o.id)), '[]'::jsonb),
    'now', now());
end;
$fn$;

-- p_status for a table order: new (accept a held order) / cooking / ready /
-- served / cancelled. The owner and the kitchen can both move it.
create or replace function public.dine_round_set(p_slug text, p_hashed_pin text, p_round_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        record;
  v_status text;
begin
  if not public.dine_kitchen_ok(p_slug, p_hashed_pin) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served', 'cancelled') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  select x.*, s.status as session_status into r
    from public.dine_rounds x join public.dine_sessions s on s.id = x.session_id
   where x.id = p_round_id and x.store_slug = p_slug
   for update of x;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if r.session_status not in ('open', 'paid') then
    raise exception 'This table is already cleared.' using errcode = 'P0001';
  end if;
  if r.session_status = 'paid' and (p_status = 'cancelled' or r.status in ('cancelled', 'held')) then
    raise exception 'This table has paid; its bill cannot change.' using errcode = 'P0001';
  end if;
  update public.dine_rounds
     set status     = p_status,
         started_at = case when p_status in ('cooking', 'ready', 'served') then coalesce(started_at, now()) else started_at end,
         ready_at   = case when p_status in ('ready', 'served') then coalesce(ready_at, now()) else ready_at end,
         served_at  = case when p_status = 'served' then coalesce(served_at, now()) else served_at end
   where id = p_round_id;
  if p_status = 'cancelled' or r.status in ('cancelled', 'held') then
    perform public.dine_bill_resync(r.session_id);
  end if;
  select status into v_status from public.dine_rounds where id = p_round_id;
  return jsonb_build_object('id', p_round_id, 'status', v_status);
end;
$fn$;

-- Kitchen progress of an online (delivery / pickup) order.
create or replace function public.dine_kitchen_order(p_slug text, p_hashed_pin text, p_order_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.dine_kitchen_ok(p_slug, p_hashed_pin) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  if not exists (select 1 from public.orders o where o.id = p_order_id and o.store_slug = p_slug) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  insert into public.dine_kitchen_marks (order_id, store_slug, status) values (p_order_id, p_slug, p_status)
  on conflict (order_id) do update set status = excluded.status, updated_at = now();
  return jsonb_build_object('id', p_order_id, 'kitchen', p_status);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Grants: the callable functions. Everything else stays revoked.
-- ---------------------------------------------------------------------------
revoke all on function public.dine_table(text, text)                                       from public, anon, authenticated;
revoke all on function public.dine_order(text, text, jsonb, text, text, text)               from public, anon, authenticated;
revoke all on function public.dine_call(text, text, text)                                  from public, anon, authenticated;
revoke all on function public.dine_pay_start(text, text, numeric)                          from public, anon, authenticated;
revoke all on function public.dine_bill(text)                                              from public, anon, authenticated;
revoke all on function public.dine_board(text, text)                                       from public, anon, authenticated;
revoke all on function public.dine_tables_save(text, text, jsonb)                          from public, anon, authenticated;
revoke all on function public.dine_table_card(text, text, uuid, text)                      from public, anon, authenticated;
revoke all on function public.dine_settings_save(text, text, jsonb)                        from public, anon, authenticated;
revoke all on function public.dine_staff_order(text, text, uuid, jsonb, text, text, text)  from public, anon, authenticated;
revoke all on function public.dine_paid(text, text, uuid, text, numeric)                   from public, anon, authenticated;
revoke all on function public.dine_print(text, text, uuid)                                 from public, anon, authenticated;
revoke all on function public.dine_clear(text, text, uuid, boolean)                        from public, anon, authenticated;
revoke all on function public.dine_alert_done(text, text, uuid, text)                      from public, anon, authenticated;
revoke all on function public.dine_move(text, text, uuid, uuid)                            from public, anon, authenticated;
revoke all on function public.dine_kitchen(text, text)                                     from public, anon, authenticated;
revoke all on function public.dine_round_set(text, text, uuid, text)                       from public, anon, authenticated;
revoke all on function public.dine_kitchen_order(text, text, uuid, text)                   from public, anon, authenticated;

grant execute on function public.dine_table(text, text)                                      to anon, authenticated, service_role;
grant execute on function public.dine_order(text, text, jsonb, text, text, text)              to anon, authenticated, service_role;
grant execute on function public.dine_call(text, text, text)                                 to anon, authenticated, service_role;
grant execute on function public.dine_pay_start(text, text, numeric)                         to anon, authenticated, service_role;
grant execute on function public.dine_bill(text)                                             to anon, authenticated, service_role;
grant execute on function public.dine_board(text, text)                                      to anon, authenticated, service_role;
grant execute on function public.dine_tables_save(text, text, jsonb)                         to anon, authenticated, service_role;
grant execute on function public.dine_table_card(text, text, uuid, text)                     to anon, authenticated, service_role;
grant execute on function public.dine_settings_save(text, text, jsonb)                       to anon, authenticated, service_role;
grant execute on function public.dine_staff_order(text, text, uuid, jsonb, text, text, text) to anon, authenticated, service_role;
grant execute on function public.dine_paid(text, text, uuid, text, numeric)                  to anon, authenticated, service_role;
grant execute on function public.dine_print(text, text, uuid)                                to anon, authenticated, service_role;
grant execute on function public.dine_clear(text, text, uuid, boolean)                       to anon, authenticated, service_role;
grant execute on function public.dine_alert_done(text, text, uuid, text)                     to anon, authenticated, service_role;
grant execute on function public.dine_move(text, text, uuid, uuid)                           to anon, authenticated, service_role;
grant execute on function public.dine_kitchen(text, text)                                    to anon, authenticated, service_role;
grant execute on function public.dine_round_set(text, text, uuid, text)                      to anon, authenticated, service_role;
grant execute on function public.dine_kitchen_order(text, text, uuid, text)                  to anon, authenticated, service_role;

commit;
