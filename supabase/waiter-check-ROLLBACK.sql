-- =============================================================================
--  ROLLBACK for waiter-check-forward.sql  (2026-12-24)
--  Puts back the functions word for word as they were. Orders, bills, waiters
--  and the change log stay (the older functions do not read the new columns).
--  Orders that were waiting for their time to undo go to the kitchen now; a
--  shop on "every order" goes back to "straight to the kitchen".
--  Put the site back first: the older pages do not call the new functions.
-- =============================================================================

begin;

set local lock_timeout = '3s';

select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-dine-tick';

update public.dine_rounds set status = 'new' where status = 'held' and auto_at is not null;

drop trigger if exists dine_rounds_lines on public.dine_rounds;
drop trigger if exists dine_rounds_stock on public.dine_rounds;

alter table public.dine_settings drop constraint if exists dine_settings_first_order;
update public.dine_settings set first_order = 'kitchen' where first_order = 'every';
alter table public.dine_settings add constraint dine_settings_first_order check (first_order in ('kitchen', 'waiter'));
alter table public.dine_settings alter column first_order set default 'kitchen';

-- No older function knows a waiter's phone.
delete from public.push_subscriptions where audience = 'waiter';
delete from public.push_outbox where audience = 'waiter';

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
      'asks',      v_asks
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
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
                              'picked', r.pick_token is not null,
                              'pickedBy', case when p_full and r.pick_token is not null then nullif(concat_ws(' · ', r.pick_name, r.pick_phone), '') end,
                              'createdAt', r.created_at) order by r.round_no), '[]'::jsonb)
                             from public.dine_rounds r where r.session_id = s.id))
         || public.dine_totals(s.id)
    from public.dine_sessions s
   where s.id = p_session_id;
$fn$;

create or replace function public.dine_sync_paid(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  gone record;
begin
  -- Paid from the phone. A bill that was already put aside as unsettled is done.
  with paid as (
    update public.dine_sessions s
       set status    = case s.status when 'left' then 'closed' else 'paid' end,
           closed_at = case s.status when 'left' then now() else s.closed_at end,
           paid_at   = coalesce(o.paid_at, now()),
           paid_by   = coalesce(s.paid_by, 'online')
      from public.orders o
     where s.store_slug = p_slug
       and s.status in ('open', 'left')
       and s.bill_order_id = o.id
       and o.paid is true
    returning s.table_id, s.status
  )
  update public.dine_tables t
     set bill_asked_at = null
   where t.id in (select table_id from paid where status = 'paid');

  -- Twelve hours later nobody is cooking it any more: the board and the kitchen
  -- must say the same thing. An order nobody OKed is dropped, never billed.
  update public.dine_rounds r
     set status      = case r.status when 'held' then 'cancelled' else 'served' end,
         served_at   = case r.status when 'held' then r.served_at else coalesce(r.served_at, now()) end,
         stock_taken = r.status <> 'held' or r.stock_taken
   where r.store_slug = p_slug
     and r.status in ('held', 'new', 'cooking', 'ready')
     and r.created_at < now() - interval '12 hours';

  -- A paid table nobody cleared is free again after 8 hours. Rooms are not: a
  -- room keeps its bill for days.
  update public.dine_sessions x
     set status = 'closed', closed_at = now()
    from public.dine_tables t
   where t.id = x.table_id and t.kind <> 'room'
     and x.store_slug = p_slug and x.status = 'paid'
     and x.paid_at < now() - interval '8 hours';

  -- A table with an unpaid bill and no order for 8 hours: those guests have
  -- gone. The bill is put aside ('left', "Unsettled bills" in Manage) and the
  -- next guest gets a fresh one, never the old guest's.
  for gone in
    select x.id, x.table_id
      from public.dine_sessions x
      join public.dine_tables t on t.id = x.table_id
     where x.store_slug = p_slug and x.status = 'open' and t.kind <> 'room'
       and x.opened_at < now() - interval '8 hours'
       and not exists (select 1 from public.dine_rounds r
                        where r.session_id = x.id and r.created_at > now() - interval '8 hours')
       for update of x skip locked
  loop
    update public.dine_rounds
       set status      = case status when 'held' then 'cancelled' else 'served' end,
           served_at   = case status when 'held' then served_at else coalesce(served_at, now()) end,
           stock_taken = status <> 'held' or stock_taken
     where session_id = gone.id and status in ('held', 'new', 'cooking', 'ready');
    update public.dine_sessions
       set status    = case when exists (select 1 from public.dine_rounds r where r.session_id = gone.id and r.status = 'served')
                            then 'left' else 'cancelled' end,
           closed_at = now()
     where id = gone.id;
    update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = gone.table_id;
  end loop;

  -- A call nobody answered for 2 hours is not a call any more.
  update public.dine_tables
     set waiter_called_at = null
   where store_slug = p_slug and waiter_called_at < now() - interval '2 hours';
end;
$fn$;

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
  v_plates integer;
  v_round  uuid;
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
  select coalesce(sum((i.value ->> 'qty')::integer), 0) into v_plates from jsonb_array_elements(v_priced -> 'lines') i;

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
  -- An order waits for a waiter's OK when the shop asks for that, when it is
  -- very big (an old link can be opened from home), or when this number's last
  -- bill here was never paid.
  v_status := case
    when p_by_staff then 'new'
    when v_plates > 30 then 'held'
    when coalesce(v_first, 'kitchen') = 'waiter'
         and not exists (select 1 from public.dine_rounds r where r.session_id = v_sid
                                                               and r.status in ('new', 'cooking', 'ready', 'served'))
      then 'held'
    when v_phone is not null
         and not exists (select 1 from public.dine_rounds r where r.session_id = v_sid
                                                               and r.status in ('new', 'cooking', 'ready', 'served'))
         and (select x.status from public.dine_sessions x
               where x.store_slug = t.store_slug and x.opened_at > now() - interval '90 days'
                 and x.guest_phone = v_phone and x.id <> v_sid
               order by x.opened_at desc limit 1) in ('left', 'cancelled')
      then 'held'
    else 'new' end;

  insert into public.dine_rounds (store_slug, session_id, round_no, items, note, subtotal, status, by_staff)
  values (t.store_slug, v_sid, v_no, v_priced -> 'lines',
          nullif(left(btrim(coalesce(p_note, '')), 200), ''),
          (v_priced ->> 'subtotal')::numeric, v_status, p_by_staff)
  returning id into v_round;

  perform public.dine_bill_resync(v_sid);
  if not p_by_staff then
    perform public.dine_push(t.id, 'order', v_round);
  end if;
  return v_sid;
end;
$fn$;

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
    update public.dine_tables set waiter_called_at = now(), waiter_coming_at = null
     where id = v_id and (waiter_called_at is null or waiter_called_at < now() - interval '60 seconds');
    if found then
      perform public.dine_push(v_id, 'waiter');
    end if;
  elsif p_kind = 'bill' then
    update public.dine_tables set bill_asked_at = now()
     where id = v_id and (bill_asked_at is null or bill_asked_at < now() - interval '60 seconds');
    if found then
      perform public.dine_push(v_id, 'bill');
    end if;
  else
    raise exception 'unknown call' using errcode = '22023';
  end if;
  return public.dine_table_json(v_id);
end;
$fn$;

create or replace function public.dine_table_json(p_table_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'table',        jsonb_build_object('label', t.label, 'area', t.area, 'kind', t.kind),
           'settings',     public.dine_settings_json(t.store_slug, false),
           'session',      (select public.dine_session_json(s.id, false)
                              from public.dine_sessions s
                             where s.table_id = t.id
                               and (s.status = 'open' or (s.status = 'paid' and s.paid_at > now() - interval '45 minutes'))
                             order by s.opened_at desc limit 1),
           'waiterCalled', coalesce(t.waiter_called_at > now() - interval '15 minutes', false),
           'waiterCalledSec', case when t.waiter_called_at > now() - interval '15 minutes'
                                   then greatest(extract(epoch from now() - t.waiter_called_at), 0)::integer end,
           'waiterComing', coalesce(t.waiter_coming_at > now() - interval '5 minutes', false),
           'billAsked',    coalesce(t.bill_asked_at > now() - interval '30 minutes', false),
           'payOnline',    exists (select 1 from public.store_payment_accounts a
                                    where a.store_slug = t.store_slug and a.status = 'connected'))
    from public.dine_tables t
   where t.id = p_table_id;
$fn$;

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
  if s.status not in ('open', 'left') then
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
  if s.status = 'left' then
    -- An unsettled bill: those guests are gone and others may sit there now.
    update public.dine_sessions set status = 'closed', closed_at = now(), paid_at = now(), paid_by = p_method where id = s.id;
  else
    update public.dine_sessions set status = 'paid', paid_at = now(), paid_by = p_method where id = s.id;
    update public.dine_tables set bill_asked_at = null, waiter_called_at = null, waiter_coming_at = null where id = s.table_id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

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
  update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = p_table_id;
  return public.dine_board_json(p_slug);
end;
$fn$;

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
     set waiter_coming_at = case when p_kind = 'waiter' then now() when p_kind = 'all' then null else waiter_coming_at end,
         waiter_called_at = case when p_kind in ('waiter', 'all') then null else waiter_called_at end,
         bill_asked_at    = case when p_kind in ('bill', 'all') then null else bill_asked_at end
   where id = p_table_id and store_slug = p_slug;
  return public.dine_board_json(p_slug);
end;
$fn$;

create or replace function public.dine_bill_fix(p_slug text, p_hashed_pin text, p_session_id uuid, p_action text)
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
  if coalesce(p_action, '') not in ('cash', 'upi', 'card', 'unpaid', 'cancel') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.id = p_session_id and x.store_slug = p_slug for update;
  if not found then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;

  if p_action = 'cancel' then
    if s.status <> 'left' then
      raise exception 'Only an unsettled bill can be cancelled here.' using errcode = 'P0001';
    end if;
    -- The food was eaten: the stock stays as it is.
    update public.dine_sessions set status = 'cancelled', closed_at = now() where id = s.id;
    update public.orders set status = 'cancelled' where id = s.bill_order_id and paid is not true;
    return public.dine_board_json(p_slug);
  end if;

  if s.status <> 'paid' or coalesce(s.paid_by, '') not in ('cash', 'upi', 'card')
     or not exists (select 1 from public.orders o where o.id = s.bill_order_id and o.paid is true and o.paid_via = 'seller') then
    raise exception 'Only a bill marked paid at the counter can be changed.' using errcode = 'P0001';
  end if;
  if p_action = 'unpaid' then
    update public.orders set paid = false, paid_at = null, paid_via = null where id = s.bill_order_id;
    update public.dine_sessions set status = 'open', paid_at = null, paid_by = null where id = s.id;
  else
    update public.orders set payment_method = p_action where id = s.bill_order_id;
    update public.dine_sessions set paid_by = p_action where id = s.id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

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
  perform public.dine_sync_paid(p_slug);
  return jsonb_build_object(
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'no', r.round_no, 'status', r.status, 'items', r.items, 'note', r.note,
               'createdAt', r.created_at, 'startedAt', r.started_at, 'readyAt', r.ready_at,
               'byStaff', r.by_staff, 'table', t.label, 'area', t.area, 'kind', t.kind)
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
         -- Not a sale yet: left the online payment screen, or an advance not paid
         -- (the same rule as the new-order alert).
         and (coalesce(o.payment_method, '') <> 'online' or o.paid is true or o.payment_ref is not null)
         and not (coalesce(o.advance_due, 0) > 0 and coalesce(o.advance_paid, 0) <= 0 and o.paid is not true)
         and coalesce(m.status, 'new') <> 'served'
         and not exists (select 1 from public.dine_sessions s where s.bill_order_id = o.id)), '[]'::jsonb),
    'now', now());
end;
$fn$;

create or replace function public.dine_kitchen_order(p_slug text, p_hashed_pin text, p_order_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  o        record;
  v_was    text;
  v_pickup boolean;
begin
  if not public.dine_kitchen_ok(p_slug, p_hashed_pin) then
    raise exception 'wrong PIN' using errcode = '42501';
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  select x.id, x.status, x.awb, x.destination, x.confirm_token into o
    from public.orders x where x.id = p_order_id and x.store_slug = p_slug;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  v_pickup := coalesce(o.destination, '') ~* '(takeaway|pickup)';
  select m.status into v_was from public.dine_kitchen_marks m where m.order_id = p_order_id;
  insert into public.dine_kitchen_marks (order_id, store_slug, status) values (p_order_id, p_slug, p_status)
  on conflict (order_id) do update set status = excluded.status, updated_at = now();
  -- Orders and the customer's page follow the kitchen. The cook never marks
  -- money: a takeaway waits at the counter as confirmed ("Mark picked up"), and
  -- a delivery is out for delivery until somebody says it arrived.
  if p_status in ('cooking', 'ready') or (p_status = 'served' and v_pickup) then
    update public.orders set status = 'confirmed' where id = p_order_id and status = 'new';
  elsif p_status = 'served' and o.awb is null then
    update public.orders set status = 'dispatched' where id = p_order_id and status in ('new', 'confirmed');
  end if;
  if p_status = 'ready' and v_pickup and v_was is distinct from 'ready' and o.confirm_token is not null then
    begin
      perform public.push_enqueue(p_slug, 'customer', p_order_id, 'c_ready', 'Your order is ready',
        'Collect it at the counter.', '/order/' || o.confirm_token::text, 'c-' || p_order_id,
        jsonb_build_object('icon', '/api/app-icon?slug=' || p_slug || '&size=192'));
    exception when others then
      raise warning 'dine_kitchen_order push: %', sqlerrm;
    end;
  end if;
  return jsonb_build_object('id', p_order_id, 'kitchen', p_status);
end;
$fn$;

create or replace function public.dine_alerts(p_slug text, p_hashed_pin text)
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
  return jsonb_build_object(
    'waiting', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.sec)
        from (
          select 'waiter-' || t.id || '-' || extract(epoch from t.waiter_called_at)::bigint as key, 'waiter' as kind,
                 t.label, t.kind as place, null::numeric as total, null::text as items,
                 greatest(extract(epoch from now() - t.waiter_called_at), 0)::integer as sec
            from public.dine_tables t
           where t.store_slug = p_slug and t.active and t.waiter_called_at is not null
          union all
          select 'bill-' || t.id || '-' || extract(epoch from t.bill_asked_at)::bigint, 'bill',
                 t.label, t.kind, (public.dine_totals(s.id) ->> 'total')::numeric, null,
                 greatest(extract(epoch from now() - t.bill_asked_at), 0)::integer
            from public.dine_tables t
            join public.dine_sessions s on s.table_id = t.id and s.status = 'open'
           where t.store_slug = p_slug and t.active and t.bill_asked_at is not null
          union all
          select 'held-' || r.id, 'held', t.label, t.kind, r.subtotal,
                 (select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n)
                    from jsonb_array_elements(r.items) with ordinality i(value, n) where i.n <= 3),
                 greatest(extract(epoch from now() - r.created_at), 0)::integer
            from public.dine_rounds r
            join public.dine_sessions s on s.id = r.session_id and s.status = 'open'
            join public.dine_tables t on t.id = s.table_id
           where r.store_slug = p_slug and r.status = 'held') w), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', 'round-' || r.id, 'label', t.label, 'place', t.kind, 'total', r.subtotal,
               'items', (select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n)
                           from jsonb_array_elements(r.items) with ordinality i(value, n) where i.n <= 3),
               'sec', greatest(extract(epoch from now() - r.created_at), 0)::integer) order by r.created_at desc)
        from public.dine_rounds r
        join public.dine_sessions s on s.id = r.session_id and s.status in ('open', 'paid')
        join public.dine_tables t on t.id = s.table_id
       where r.store_slug = p_slug and r.status in ('new', 'cooking', 'ready') and not r.by_staff
         and r.created_at > now() - interval '15 minutes'), '[]'::jsonb),
    'kitchen', coalesce((
      select jsonb_object_agg(m.order_id, m.status)
        from public.dine_kitchen_marks m
       where m.store_slug = p_slug and m.updated_at > now() - interval '2 days'), '{}'::jsonb),
    'unsettled', (select count(*) from public.dine_sessions s where s.store_slug = p_slug and s.status = 'left'));
end;
$fn$;

create or replace function public.dine_rounds_stock()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if NEW.status in ('new', 'cooking', 'ready', 'served') and not NEW.stock_taken then
    perform public.dine_stock_move(NEW.store_slug, NEW.items, -1);
    NEW.stock_taken := true;
  elsif TG_OP = 'UPDATE' and NEW.status = 'cancelled' and NEW.stock_taken and OLD.status in ('new', 'cooking') then
    perform public.dine_stock_move(NEW.store_slug, NEW.items, 1);
    NEW.stock_taken := false;
  end if;
  return NEW;
end;
$fn$;

create or replace function public.push_enqueue(
  p_slug text, p_audience text, p_order_id uuid, p_kind text,
  p_title text, p_body text, p_url text, p_tag text, p_extra jsonb default '{}'::jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  cfg  jsonb;
  v_id bigint;
begin
  if p_audience = 'owner' then
    if not exists (select 1 from public.push_subscriptions where store_slug = p_slug and audience = 'owner') then return null; end if;
    select config into cfg from public.stores where slug = p_slug;
    if not public.push_alert_on(cfg, p_kind) then return null; end if;
  elsif p_audience = 'customer' then
    if p_order_id is null or not exists (select 1 from public.push_subscriptions where order_id = p_order_id and audience = 'customer') then
      return null;
    end if;
    select config into cfg from public.stores where slug = p_slug;
  else
    return null;
  end if;
  insert into public.push_outbox (store_slug, audience, order_id, kind, payload)
  values (p_slug, p_audience, p_order_id, p_kind,
          jsonb_build_object(
            'title', left(coalesce(p_title, ''), 80),
            'body',  left(coalesce(p_body, ''), 180),
            'url',   coalesce(p_url, '/'),
            'tag',   coalesce(p_tag, p_kind),
            'kind',  p_kind,
            'silent', p_audience = 'owner' and p_kind <> 'test' and public.push_quiet_now(cfg))
          || coalesce(p_extra, '{}'::jsonb))
  returning id into v_id;
  perform public.push_kick();
  return v_id;
end;
$fn$;

create or replace function public.push_claim(p_limit integer default 100)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v jsonb;
begin
  delete from public.push_outbox where created_at < now() - interval '14 days';
  with picked as (
    select id from public.push_outbox
     where sent_at is null and created_at > now() - interval '1 day'
       and (claimed_at is null or claimed_at < now() - interval '2 minutes')
     order by id
     limit least(greatest(coalesce(p_limit, 100), 1), 500)
     for update skip locked
  ), claimed as (
    update public.push_outbox b set claimed_at = now() from picked where b.id = picked.id
    returning b.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'payload', c.payload,
           'subs', coalesce((
             select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
               from public.push_subscriptions s
              where (c.audience = 'owner' and s.store_slug = c.store_slug and s.audience = 'owner')
                 or (c.audience = 'customer' and s.order_id = c.order_id and s.audience = 'customer')), '[]'::jsonb))
           order by c.id), '[]'::jsonb)
    into v
    from claimed c;
  return v;
end;
$fn$;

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
  v_kind  text;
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
        raise exception 'A table or room name must be 1 to 12 characters.' using errcode = '22023';
      end if;
      v_kind  := case when x ->> 'kind' = 'room' then 'room' else 'table' end;
      v_area  := left(btrim(coalesce(x ->> 'area', '')), 30);
      v_seats := case when (x ->> 'seats') ~ '^[0-9]{1,2}$' and (x ->> 'seats')::integer between 1 and 50
                      then (x ->> 'seats')::integer end;
      v_id := case when (x ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   then (x ->> 'id')::uuid end;
      if v_id is not null and exists (select 1 from public.dine_tables t where t.id = v_id and t.store_slug = p_slug) then
        update public.dine_tables
           set label = v_label, area = v_area, kind = v_kind, seats = v_seats, sort = v_sort, active = true
         where id = v_id;
      else
        insert into public.dine_tables (store_slug, label, area, kind, seats, sort, code)
        values (p_slug, v_label, v_area, v_kind, v_seats, v_sort, public.dine_new_code());
      end if;
      v_sort := v_sort + 1;
    end loop;
  exception when unique_violation then
    raise exception 'Two tables or rooms have the same name. Give each its own name.' using errcode = '23505';
  end;

  return public.dine_board_json(p_slug);
end;
$fn$;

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
       set destination = case t.kind when 'room' then 'Room ' || t.label || ' ' || chr(183) || ' Room service'
                                     else 'Table ' || t.label || ' ' || chr(183) || ' Dine-in' end
      from public.dine_sessions s, public.dine_tables t
     where s.id = p_session_id and o.id = s.bill_order_id and t.id = p_table_id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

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
  -- The bill first, then the order: the same way round as every other writer.
  perform 1 from public.dine_sessions s
    where s.id = (select x.session_id from public.dine_rounds x where x.id = p_round_id and x.store_slug = p_slug)
      for update;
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
  -- A table / room picked on the shop page whose order the staff turned down:
  -- with nothing else ordered, the place is free again.
  if p_status = 'cancelled' and r.pick_token is not null
     and not exists (select 1 from public.dine_rounds x where x.session_id = r.session_id and x.status <> 'cancelled') then
    update public.dine_sessions set status = 'cancelled', closed_at = now() where id = r.session_id and status = 'open';
  end if;
  select status into v_status from public.dine_rounds where id = p_round_id;
  return jsonb_build_object('id', p_round_id, 'status', v_status);
end;
$fn$;

create or replace function public.dine_push(p_table_id uuid, p_what text, p_round_id uuid default null)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  t       record;
  r       record;
  v_place text;
  v_url   text;
  v_total numeric;
  v_items text;
begin
  select x.id, x.store_slug, x.label, x.kind, x.area into t from public.dine_tables x where x.id = p_table_id;
  if not found or not exists (select 1 from public.push_subscriptions p where p.store_slug = t.store_slug and p.audience = 'owner') then
    return;
  end if;
  v_place := case t.kind when 'room' then 'Room ' else 'Table ' end || t.label;
  v_url := '/' || t.store_slug || '/manage?tab=tables';
  if p_what = 'waiter' then
    perform public.push_enqueue(t.store_slug, 'owner', null, 'call', v_place || ' is calling a waiter',
      coalesce(nullif(t.area, ''), 'Tap to open Tables.'), v_url, 'call-' || t.id, '{}'::jsonb);
  elsif p_what = 'bill' then
    select (public.dine_totals(s.id) ->> 'total')::numeric into v_total
      from public.dine_sessions s where s.table_id = t.id and s.status = 'open';
    perform public.push_enqueue(t.store_slug, 'owner', null, 'call', v_place || ' wants the bill',
      case when coalesce(v_total, 0) > 0 then 'To pay: ' || public.push_inr(v_total) else 'Tap to open Tables.' end,
      v_url, 'bill-' || t.id, '{}'::jsonb);
  elsif p_what = 'order' then
    select x.items, x.status, x.subtotal into r from public.dine_rounds x where x.id = p_round_id;
    if not found then
      return;
    end if;
    select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n) into v_items
      from jsonb_array_elements(r.items) with ordinality i(value, n) where i.n <= 3;
    perform public.push_enqueue(t.store_slug, 'owner', null, 'table',
      case when r.status = 'held' then v_place || ' ordered: your OK is needed'
           else v_place || ' ordered ' || chr(183) || ' ' || public.push_inr(r.subtotal) end,
      v_items || case when jsonb_array_length(r.items) > 3 then ' +' || (jsonb_array_length(r.items) - 3) || ' more' else '' end,
      v_url, 'round-' || p_round_id, '{}'::jsonb);
  end if;
exception when others then
  raise warning 'dine_push: %', sqlerrm;
end;
$fn$;

revoke all on function public.dine_push(uuid, text, uuid) from public, anon, authenticated;

drop function if exists public.dine_day();
drop function if exists public.dine_off_today(text);
drop function if exists public.dine_who(text,text,boolean);
drop function if exists public.dine_refused();
drop function if exists public.dine_on_duty(text);
drop function if exists public.dine_note(text,text,text,text,text,numeric);
drop function if exists public.dine_next_kot(text);
drop function if exists public.dine_rounds_lines();
drop function if exists public.dine_lock_round(text,uuid);
drop function if exists public.dine_line(jsonb,integer);
drop function if exists public.dine_put_line(jsonb,integer,jsonb);
drop function if exists public.dine_free_if_empty(uuid);
drop function if exists public.dine_view(text,jsonb);
drop function if exists public.dine_guest_lines(jsonb);
drop function if exists public.dine_ring(uuid,text,uuid,integer);
drop function if exists public.dine_flush(text);
drop function if exists public.dine_tick();
drop function if exists public.dine_floor(text,text);
drop function if exists public.dine_check(text,text,uuid,integer,jsonb,text);
drop function if exists public.dine_round_cancel(text,text,uuid,text);
drop function if exists public.dine_line_set(text,text,uuid,integer,text);
drop function if exists public.dine_line_stop(text,text,uuid,integer,text,text);
drop function if exists public.dine_answer(text,text,uuid,integer,boolean,text);
drop function if exists public.dine_gone_ok(text,text,uuid,integer,text);
drop function if exists public.dine_guest_round(text,text,uuid,text,jsonb,text);
drop function if exists public.dine_ask(text,text,uuid,integer,integer);
drop function if exists public.dine_kitchen_line(text,text,uuid,integer,text);
drop function if exists public.dine_off(text);
drop function if exists public.dine_off_set(text,text,text,boolean);
drop function if exists public.dine_staff_save(text,text,text,uuid,text,text,boolean);
drop function if exists public.dine_waiter_push(text,text,text,text,text,boolean);
drop function if exists public.dine_log_list(text,text);

create trigger dine_rounds_stock
  before insert or update of status on public.dine_rounds
  for each row execute function public.dine_rounds_stock();

commit;
