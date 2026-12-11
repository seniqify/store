-- hotel-link-only-ROLLBACK.sql: undoes hotel-link-only-forward.sql (2026-12-11).
-- Puts dine_bill_order back word for word and brings back the three pick functions
-- exactly as hotel-dine-forward.sql made them. Built by scratchpad hotel/make-linkonly.cjs.

begin;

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

create or replace function public.dine_places(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when public.dine_store_open(p_slug)
          and coalesce((select st.config ->> 'dineIn' from public.stores st where st.slug = p_slug), '') <> 'false'
              then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'area', t.area, 'kind', t.kind)
                                              order by t.kind = 'room', t.sort, t.label)
                               from public.dine_tables t where t.store_slug = p_slug and t.active), '[]'::jsonb)
              else '[]'::jsonb end
$fn$;

create or replace function public.dine_order_pick(p_slug text, p_table_id uuid, p_items jsonb, p_note text, p_name text, p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  t       record;
  v_sid   uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '');
  v_name  text := nullif(left(btrim(coalesce(p_name, '')), 40), '');
  v_phone text := public.dine_phone(p_phone);
begin
  if not (public.dine_store_open(p_slug)
          and coalesce((select st.config ->> 'dineIn' from public.stores st where st.slug = p_slug), '') <> 'false') then
    raise exception 'This restaurant is not taking table orders now.' using errcode = 'P0001';
  end if;
  select * into t from public.dine_tables x where x.id = p_table_id and x.store_slug = p_slug and x.active;
  if not found then
    raise exception 'Pick your table or room again.' using errcode = 'P0002';
  end if;
  if v_name is null then
    raise exception 'Please type your name.' using errcode = '22023';
  end if;
  if v_phone is null then
    raise exception 'Please type a 10-digit WhatsApp number.' using errcode = '22023';
  end if;
  if (select count(*) from public.dine_rounds r join public.dine_sessions s on s.id = r.session_id
       where s.table_id = t.id and s.status = 'open' and r.status = 'held') >= 3 then
    raise exception 'This % already has orders waiting for the staff. Please ask a waiter.', case t.kind when 'room' then 'room' else 'table' end
      using errcode = 'P0001';
  end if;
  perform public.dine_sync_paid(p_slug);
  v_sid := public.dine_add_round(t.id, p_items, p_note, v_name, v_phone, false);
  update public.dine_rounds
     set status = 'held', pick_token = v_token, pick_name = v_name, pick_phone = v_phone
   where id = (select r.id from public.dine_rounds r where r.session_id = v_sid order by r.round_no desc limit 1);
  perform public.dine_bill_resync(v_sid);
  return jsonb_build_object('token', v_token, 'label', t.label, 'area', t.area, 'kind', t.kind);
end;
$fn$;

create or replace function public.dine_pick_status(p_slug text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'status', case r.status when 'held' then 'waiting' when 'cancelled' then 'cancelled' else 'ok' end,
           'label', t.label, 'area', t.area, 'kind', t.kind,
           'code', case when r.status in ('new', 'cooking', 'ready', 'served') and t.active then t.code end)
    from public.dine_rounds r
    join public.dine_sessions s on s.id = r.session_id
    join public.dine_tables t on t.id = s.table_id
   where r.pick_token = p_token and r.store_slug = p_slug and char_length(coalesce(p_token, '')) = 32
$fn$;

revoke all on function public.dine_places(text) from public;
revoke all on function public.dine_order_pick(text, uuid, jsonb, text, text, text) from public;
revoke all on function public.dine_pick_status(text, text) from public;
grant execute on function public.dine_places(text) to anon, authenticated, service_role;
grant execute on function public.dine_order_pick(text, uuid, jsonb, text, text, text) to anon, authenticated, service_role;
grant execute on function public.dine_pick_status(text, text) to anon, authenticated, service_role;

commit;
