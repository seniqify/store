-- =============================================================================
--  Restaurant, lodge and resort  --  ROLLBACK of resort-forward.sql
--  The functions go back to their text of before, word for word. The new tables
--  and columns stay, closed to every browser: they hold real guests' bookings.
--  Take the site back first. Staff of the hotel cannot sign in after this;
--  their rows are switched off so that no old screen takes them for waiters.
-- =============================================================================
begin;
set local lock_timeout = '3s';
update public.dine_staff set active = false where role <> 'waiter';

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
      'asks',      v_asks
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
$fn$;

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

create or replace function public.dine_who(p_slug text, p_hashed_pin text, p_kitchen boolean default false)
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
    select x.id, x.name, x.seen_at into w
      from public.dine_staff x
     where x.store_slug = p_slug and x.pin_hash = p_hashed_pin and x.active;
    if found then
      if w.seen_at is null or w.seen_at < now() - interval '1 minute' then
        update public.dine_staff set seen_at = now() where id = w.id;
      end if;
      return jsonb_build_object('role', 'waiter', 'id', w.id, 'name', w.name);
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

create or replace function public.dine_on_duty(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.dine_staff w
     where w.store_slug = p_slug and w.active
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
                                 from public.dine_staff w where w.store_slug = p_slug)) else '{}'::jsonb end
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
    delete from public.dine_staff where id = p_id and store_slug = p_slug;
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
    if (select count(*) from public.dine_staff w where w.store_slug = p_slug) >= 20 then
      raise exception 'Up to 20 waiters.' using errcode = '22023';
    end if;
    insert into public.dine_staff (store_slug, name, pin_hash) values (p_slug, v_name, p_pin_hash);
  else
    update public.dine_staff
       set name     = coalesce(v_name, name),
           pin_hash = coalesce(p_pin_hash, pin_hash),
           active   = coalesce(p_active, active),
           seen_at  = case when p_pin_hash is not null or p_active is false then null else seen_at end
     where id = p_id and store_slug = p_slug;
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

do $drop$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('stay_who', 'stay_can', 'stay_staff_json', 'stay_staff', 'stay_items', 'stay_more', 'stay_cfg', 'stay_min', 'stay_tm', 'stay_extra_part', 'stay_lines', 'stay_left', 'stay_settle', 'stay_on_bill', 'stay_order_row', 'stay_item', 'stay_spa_who', 'stay_seats_left', 'stay_item_of', 'stay_free', 'stay_service_add', 'stay_services_json', 'stay_team_json', 'stay_team', 'stay_house_do', 'stay_team_do', 'stay_cleaned', 'stay_guests', 'stay_table_bill')
  loop
    execute format('drop function %s', f.sig);
  end loop;
end
$drop$;
commit;
