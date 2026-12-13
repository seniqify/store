-- hotel-dine-ROLLBACK.sql: undoes hotel-dine-forward.sql (2026-12-11).
-- Puts the changed dine_* functions back word for word, removes dine_places,
-- dine_order_pick and dine_pick_status, and the kind / pick columns (rooms become
-- plain tables; orders waiting for the staff stay held).
-- Built by scratchpad hotel/make-hotel.cjs.

begin;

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

drop function if exists public.dine_places(text);
drop function if exists public.dine_order_pick(text, uuid, jsonb, text, text, text);
drop function if exists public.dine_pick_status(text, text);
drop index if exists public.dine_rounds_pick_uq;
alter table public.dine_rounds drop column if exists pick_token;
alter table public.dine_rounds drop column if exists pick_name;
alter table public.dine_rounds drop column if exists pick_phone;
alter table public.dine_tables drop constraint if exists dine_tables_kind;
alter table public.dine_tables drop column if exists kind;

commit;
