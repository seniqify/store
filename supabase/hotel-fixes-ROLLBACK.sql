-- =============================================================================
--  Hotel and restaurant fixes  --  ROLLBACK of hotel-fixes-forward.sql
--
--  Puts back the 16 functions exactly as they were and removes the new ones and
--  the stock trigger. The columns, the indexes and the extra bill status stay:
--  the older functions ignore them, and unsettled bills are kept, not deleted.
--  Stock taken for tables still eating goes back first: the older version takes
--  it when they pay.
--
--  Roll the site back too: the newer pages call dine_alerts and dine_bill_fix.
-- =============================================================================

begin;

set local lock_timeout = '3s';

drop trigger if exists dine_rounds_stock on public.dine_rounds;

do $stock$
declare
  r record;
begin
  if to_regprocedure('public.dine_stock_move(text,jsonb,integer,boolean)') is null then
    return;
  end if;
  for r in
    select x.id, x.store_slug, x.items
      from public.dine_rounds x join public.dine_sessions s on s.id = x.session_id
     where s.status = 'open' and s.bill_order_id is null and x.stock_taken
  loop
    perform public.dine_stock_move(r.store_slug, r.items, 1);
    update public.dine_rounds set stock_taken = false where id = r.id;
  end loop;
end
$stock$;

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
           'billAsked',    coalesce(t.bill_asked_at > now() - interval '30 minutes', false),
           'payOnline',    exists (select 1 from public.store_payment_accounts a
                                    where a.store_slug = t.store_slug and a.status = 'connected'))
    from public.dine_tables t
   where t.id = p_table_id;
$fn$;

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
                      'id', t.id, 'label', t.label, 'area', t.area, 'kind', t.kind, 'seats', t.seats, 'code', t.code,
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
         and coalesce(m.status, 'new') <> 'served'
         and not exists (select 1 from public.dine_sessions s where s.bill_order_id = o.id)), '[]'::jsonb),
    'now', now());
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
  v_kind  text;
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
  select t.label, t.kind into v_label, v_kind from public.dine_tables t where t.id = s.table_id;
  v_tot := public.dine_totals(p_session_id);
  if (v_tot ->> 'subtotal')::numeric <= 0 then
    raise exception 'Nothing to bill yet.' using errcode = 'P0001';
  end if;
  v_lines := public.dine_bill_lines(p_session_id);
  select coalesce(sum((x.value ->> 'qty')::integer), 0) into v_count from jsonb_array_elements(v_lines) x;
  v_name  := coalesce(nullif(btrim(s.guest_name), ''), case v_kind when 'room' then 'Room ' else 'Table ' end || v_label || ' guest');
  v_notes := case v_kind when 'room' then 'Room bill ' else 'Dine-in bill ' end || v_no
          || case when s.tip > 0 then ' ' || chr(183) || ' tip ' || chr(8377) || trim(trailing '.' from to_char(s.tip, 'FM9999990.##')) else '' end;

  if s.bill_order_id is null then
    v_id := gen_random_uuid();
    insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode,
                               payment_method, notes, items, item_count, subtotal, tax, shipping,
                               packaging, cod_fee, total, status)
    values (v_id, s.store_slug, v_name, coalesce(s.guest_phone, ''),
            case v_kind when 'room' then 'Room ' || v_label || ' ' || chr(183) || ' Room service'
                        else 'Table ' || v_label || ' ' || chr(183) || ' Dine-in' end, '',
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

create or replace function public.push_alert_on(p_cfg jsonb, p_kind text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case
    when p_kind in ('test') then true
    when p_kind in ('order', 'paid', 'confirm', 'back', 'summary')
      then coalesce(p_cfg -> 'alerts' -> p_kind, 'true'::jsonb) <> 'false'::jsonb
    when p_kind in ('delivered', 'review', 'stock')
      then coalesce(p_cfg -> 'alerts' -> p_kind, 'false'::jsonb) = 'true'::jsonb
    else false
  end;
$fn$;

create or replace function public.orders_push_events()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_shop   text;
  v_mng    text;
  v_trk    text;
  v_who    text;
  v_dot    text := ' ' || chr(183) || ' ';
  v_first  text;
  v_more   integer;
  v_what   text;
  v_waits  boolean;
  v_badge  integer;
  v_bal    numeric;
  v_left   numeric;
  r        record;
  v_cicon  jsonb;
begin
  if NEW.status = 'abandoned' or coalesce(NEW.total, 0) <= 0 then return NEW; end if;
  -- No device for this shop or its customers: nothing to say (one index probe).
  if not exists (select 1 from public.push_subscriptions where store_slug = NEW.store_slug) then return NEW; end if;

  -- An alert must never stop an order being saved: any error is logged and
  -- the order goes through untouched.
  begin
  select coalesce(nullif(config ->> 'businessName', ''), slug) into v_shop from public.stores where slug = NEW.store_slug;
  v_mng := '/' || NEW.store_slug || '/manage?tab=orders';
  v_trk := case when NEW.confirm_token is null then null else '/order/' || NEW.confirm_token::text end;
  -- A customer's alert shows the shop's own icon (api/app-icon).
  v_cicon := jsonb_build_object('icon', '/api/app-icon?slug=' || NEW.store_slug || '&size=192');
  v_who := public.push_who(NEW);
  v_first := NEW.items -> 0 ->> 'name';
  v_more := greatest(coalesce(jsonb_array_length(case when jsonb_typeof(NEW.items) = 'array' then NEW.items end), 0) - 1, 0);
  v_what := concat_ws(v_dot, nullif(v_who, ''),
              nullif(coalesce(v_first, '') || case when v_more > 0 then ' +' || v_more || ' more' else '' end, ''));
  v_bal := greatest(coalesce(NEW.total, 0) - coalesce(NEW.advance_paid, 0), 0);

  if TG_OP = 'INSERT' then
    -- Not a sale until paid: an online checkout, or an advance not paid yet.
    v_waits := (NEW.payment_method = 'online' and NEW.paid is not true)
            or (coalesce(NEW.advance_due, 0) > 0 and coalesce(NEW.advance_paid, 0) <= 0 and NEW.paid is not true);
    if not v_waits then
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), case when NEW.paid then 'Paid online' else 'Cash on delivery' end),
        v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    end if;
    -- Stock that just ran low (stock is kept per product in the shop's config;
    -- trg_decrement_stock has already taken this order off).
    for r in
      select p ->> 'name' as name, (p ->> 'stock')::numeric as stock, sum((i ->> 'qty')::numeric) as qty
        from public.stores s,
             jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p,
             jsonb_array_elements(case when jsonb_typeof(NEW.items) = 'array' then NEW.items else '[]'::jsonb end) i
       where s.slug = NEW.store_slug and jsonb_typeof(p -> 'stock') = 'number'
         and i ->> 'name' = p ->> 'name' and coalesce(i ->> 'qty', '') ~ '^[0-9]+(\.[0-9]+)?$'
       group by 1, 2
    loop
      if r.stock <= 3 and r.stock + r.qty > 3 then
        perform public.push_enqueue(NEW.store_slug, 'owner', null, 'stock',
          case when r.stock <= 0 then 'Sold out: ' else 'Running out: ' end || left(r.name, 40),
          case when r.stock <= 0 then 'Add stock in Products to keep selling it.' else 'Only ' || r.stock::integer || ' left. Add stock in Products.' end,
          '/' || NEW.store_slug || '/manage?tab=products', 'stock-' || md5(r.name), '{}'::jsonb);
      end if;
    end loop;
    return NEW;
  end if;

  -- UPDATE --------------------------------------------------------------------
  -- Paid online now: a new order if it was waiting for that, else a payment.
  if OLD.paid is not true and NEW.paid is true and NEW.paid_via in ('razorpay', 'payment_link') then
    if NEW.payment_method = 'online' then
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), 'Paid online'), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    else
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        'Payment received' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_who, ''), case when NEW.paid_via = 'payment_link' then 'Paid by payment link' else 'Paid online' end),
        v_mng, 'paid-' || NEW.id, '{}'::jsonb);
    end if;
  end if;

  -- The advance came in.
  if coalesce(OLD.advance_paid, 0) <= 0 and coalesce(NEW.advance_paid, 0) > 0 then
    if 'owner' = any (coalesce(NEW.advance_reasons, '{}'::text[])) then
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        'Advance paid' || v_dot || public.push_inr(NEW.advance_paid),
        coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'The customer')
          || ' paid the advance. Collect ' || public.push_inr(v_bal) || ' at delivery.',
        v_mng, 'paid-' || NEW.id, '{}'::jsonb);
    else
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), public.push_inr(NEW.advance_paid) || ' advance paid'),
        v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    end if;
  end if;

  -- An advance the shop let go (Accept as COD, or kept as COD when not paid):
  -- now an ordinary cash-on-delivery order, never announced before.
  if coalesce(OLD.advance_due, 0) > 0 and coalesce(OLD.advance_paid, 0) <= 0 and OLD.paid is not true
     and coalesce(NEW.advance_due, 0) <= 0 and coalesce(NEW.advance_paid, 0) <= 0 and NEW.status is distinct from 'cancelled'
     and NEW.payment_method = 'cod' then
    select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
      'New order' || v_dot || public.push_inr(NEW.total),
      concat_ws(v_dot, nullif(v_what, ''), 'Cash on delivery'), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
  end if;

  -- The customer confirmed a cash-on-delivery order on WhatsApp.
  if OLD.customer_confirmed_at is null and NEW.customer_confirmed_at is not null then
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'confirm',
      'COD order confirmed',
      coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'The customer')
        || ' confirmed the ' || public.push_inr(NEW.total) || ' order. Safe to ship.',
      v_mng, 'confirm-' || NEW.id, '{}'::jsonb);
  end if;

  -- The parcel is coming back.
  if NEW.shipment_outcome = 'returned' and OLD.shipment_outcome is distinct from 'returned' then
    v_left := least(coalesce(NEW.advance_paid, 0) - coalesce(NEW.advance_refunded, 0), coalesce(NEW.total, 0));
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'back',
      'Parcel coming back',
      coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'A customer')
        || '''s ' || public.push_inr(NEW.total) || ' parcel is coming back.'
        || case when v_left > 0 then ' You keep the ' || public.push_inr(v_left) || ' advance.' else '' end,
      v_mng, 'back-' || NEW.id, '{}'::jsonb);
  end if;

  -- Delivered: the owner (if they asked) and the customer.
  if (NEW.status = 'delivered' or NEW.shipment_outcome = 'delivered')
     and not (OLD.status = 'delivered' or OLD.shipment_outcome is not distinct from 'delivered') then
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'delivered',
      'Delivered' || v_dot || public.push_inr(NEW.total), coalesce(nullif(v_who, ''), 'Order delivered'),
      v_mng, 'delivered-' || NEW.id, '{}'::jsonb);
    if v_trk is not null then
      perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_delivered',
        'Delivered', 'Thank you for shopping at ' || v_shop || '!', v_trk, 'c-' || NEW.id, v_cicon);
    end if;
    return NEW;
  end if;

  if v_trk is null then return NEW; end if;

  -- The customer's updates.
  if NEW.status = 'cancelled' and OLD.status is distinct from 'cancelled' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_cancelled',
      'Order cancelled', 'Your order from ' || v_shop || ' was cancelled.', v_trk, 'c-' || NEW.id, v_cicon);
  elsif coalesce(NEW.shipment_status, '') ~* 'out for delivery' and coalesce(OLD.shipment_status, '') !~* 'out for delivery' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_ofd',
      'Out for delivery',
      'Your order from ' || v_shop || ' arrives today.'
        || case when NEW.paid is not true and NEW.payment_method = 'cod' then ' Keep ' || public.push_inr(v_bal) || ' ready, cash or UPI.' else '' end,
      v_trk, 'c-' || NEW.id, v_cicon);
  elsif (OLD.awb is null and NEW.awb is not null) or (NEW.status = 'dispatched' and OLD.status is distinct from 'dispatched') then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_shipped',
      'Order shipped', 'Your order from ' || v_shop || ' is on its way.', v_trk, 'c-' || NEW.id, v_cicon);
  elsif NEW.status = 'confirmed' and OLD.status = 'new' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_confirmed',
      'Order confirmed', v_shop || ' is getting your order ready.', v_trk, 'c-' || NEW.id, v_cicon);
  end if;
  exception when others then
    raise warning 'orders_push_events: % (order %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

create or replace function public.get_order_by_token(p_token uuid)
returns json
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  o   public.orders%rowtype;
  cfg jsonb;
  v_waiting boolean;
begin
  select * into o from public.orders where confirm_token = p_token limit 1;
  if not found then
    return json_build_object('ok', false, 'reason', 'invalid');
  end if;

  select config into cfg from public.stores where slug = o.store_slug;
  v_waiting := coalesce(o.advance_due, 0) > 0 and coalesce(o.advance_paid, 0) <= 0 and o.paid is not true;

  return json_build_object(
    'ok', true,
    'store', json_build_object(
      'name',     coalesce(cfg->>'businessName', o.store_slug),
      'slug',     o.store_slug,
      'logo',     cfg->>'logo',
      'color',    coalesce(cfg->'theme'->>'primary', '#0d9488'),
      'whatsapp', cfg->>'whatsappNumber'
    ),
    'order', json_build_object(
      'ref',            upper(substring(replace(o.id::text, '-', '') for 5)),
      'status',         o.status,
      'shipmentStatus', o.shipment_status,
      'awb',            o.awb,
      'courier',        o.courier,
      'items',          o.items,
      'itemCount',      o.item_count,
      'total',          o.total,
      'paymentMethod',  o.payment_method,
      'paid',           o.paid,
      'city',           public.order_city(o.destination),  -- never street or pincode
      'placedAt',       o.created_at,
      'confirmedAt',    o.customer_confirmed_at,
      'advanceDue',     case when coalesce(o.advance_due, 0) > 0 then o.advance_due end,
      'advancePaid',    case when coalesce(o.advance_paid, 0) > 0 then o.advance_paid end,
      'advanceRefunded', case when coalesce(o.advance_refunded, 0) > 0 then o.advance_refunded end,
      'canPayAdvance',  v_waiting
                        and lower(coalesce(o.status, '')) in ('new', 'confirmed')
                        and o.awb is null
                        and coalesce(cfg->'payments'->>'razorpay', '') = 'true'
                        and lower(coalesce(cfg->'payments'->>'mode', '')) <> 'test'
    )
  );
end;
$$;

drop function if exists public.dine_alerts(text, text);
drop function if exists public.dine_bill_fix(text, text, uuid, text);
drop function if exists public.dine_push(uuid, text, uuid);
drop function if exists public.dine_rounds_stock();
drop function if exists public.dine_stock_move(text, jsonb, integer, boolean);

commit;
