-- hotel-link-only-forward.sql: run once in the SQL editor (safe to run again).
-- Hotels (2026-12-11, after hotel-dine-forward.sql): customers order only from
-- their table's or room's own link (NFC card / QR), never by picking a place on
-- the shop page. Built by scratchpad hotel/make-linkonly.cjs.
--
--  - dine_places, dine_order_pick, dine_pick_status are removed (nothing calls
--    them; anyone could have listed the places and sent held orders).
--  - dine_bill_order: a room's paid bill reads "Room 101 · Room service" in
--    Orders (guest "Room 101 guest", note "Room bill …"); tables unchanged.
--  Kept: rooms (dine_tables.kind), their links, "Room 101" on every screen.
--  Order: this -> hotel-link-only-verify.sql. Undo: hotel-link-only-ROLLBACK.sql.

begin;

drop function if exists public.dine_places(text);
drop function if exists public.dine_order_pick(text, uuid, jsonb, text, text, text);
drop function if exists public.dine_pick_status(text, text);

-- from restaurant-forward.sql, rooms read as rooms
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

commit;
