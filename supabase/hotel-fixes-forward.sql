-- =============================================================================
--  Hotel and restaurant: the 12 things that did not work  --  FORWARD
--  2026-12-24. Run ONCE in the Supabase SQL editor, then hotel-fixes-verify.sql.
--  Safe to run again. Undo: hotel-fixes-ROLLBACK.sql.
--
--   1. Tables ring everywhere in Manage (dine_alerts, new) and on the owner's
--      phone (dine_push, new; alert kinds 'table' and 'call', on by default).
--   2. A table's bill is no longer announced as "New order, Cash on delivery":
--      orders_push_events says "Table 5 paid" for an online payment, else nothing.
--   3. "A waiter is coming" only after somebody at the restaurant said so
--      (dine_tables.waiter_coming_at).
--   4. The kitchen no longer cooks online orders nobody paid for.
--   5. A table nobody cleared: after 8 hours its unpaid bill is put aside
--      (dine_sessions 'left', "Unsettled bills") and new guests get their own;
--      after 12 hours old tickets are served on the board and the kitchen alike.
--   6. Stock goes down when the kitchen gets the order (dine_rounds_stock), not
--      when the table pays, and more than what is left is refused.
--   7. The kitchen moves an online order along in Orders and on the customer's
--      page (dine_kitchen_order, get_order_by_token).
--   8. (The kitchen's "no internet" warning is in the page.)
--   9. A wrong Cash / UPI / Card, or "paid" by mistake, can be corrected
--      (dine_bill_fix, new).
--  10. A moved room stays "Room 102 . Room service" in Orders.
--  11. A very big order, or one from a number whose last bill was never paid,
--      waits for a waiter's OK.
--  12. (The main page in the guest's language is in the page.)
--
--  Built by a script from the functions already in this folder: every line not
--  mentioned above is word for word the live one, and the preflight checks that.
--  No browser gets a new table right: RLS and grants stay as they are.
--
--  Older files hold the OLDER bodies (restaurant-, hotel-dine-, hotel-link-only-,
--  push-alerts- and advance-part2-forward.sql): running one of them again would
--  bring the old behaviour back.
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
      ('public.dine_sync_paid(text)',                                'a8d927b4c1ef5b030fa4a389fe633479', 'a66b53ccbf7e46724dd3687a49cdffa1'),
      ('public.dine_add_round(uuid,jsonb,text,text,text,boolean)',   '593f2e4b8e79ad6cf0ed79d2d7464608', '6ffc5dbe66abd420327fb1645eec8e29'),
      ('public.dine_call(text,text,text)',                           'c959864d8087ed0bed577a30fdedda0b', 'd2e1dea52adec16603f1c9fb897b9c75'),
      ('public.dine_paid(text,text,uuid,text,numeric)',              '8092475ec8cbb8b75fde0b6af7103f8a', '6e854e141f2e6740bdbdd8be407410bc'),
      ('public.dine_clear(text,text,uuid,boolean)',                  '178ee5fbe1a655079bc583d883c8e5f0', '09bc44eb8537ea3f31f4b3672eb4318f'),
      ('public.dine_alert_done(text,text,uuid,text)',                '40c6d77f00f25241b11b12d89fb3ea87', 'f5ce9e98dbc7ba4d991c3d6f7ccefeb5'),
      ('public.dine_move(text,text,uuid,uuid)',                      '014a7e7d6523607b6a8b61c35124e196', '6a54f69d23cbd0f86a13ca3805289e10'),
      ('public.dine_kitchen_order(text,text,uuid,text)',             'f1be06880b731817642e24aa25c45daa', '65d60a673677633460c6945d642b4e2a'),
      ('public.dine_table_json(uuid)',                               'eb2f3adf4199797bfd22b34350609de1', '5eafe28f8e2679410a5445141973dc9a'),
      ('public.dine_board_json(text)',                               '04c2dc20de3de9fa4175d623e35aaad2', 'ad0c5d955429852fda653d118e3d1dd8'),
      ('public.dine_kitchen(text,text)',                             '1d73250a71b78063e05abd7adb1a815b', 'b6ef7c11579323c926e543087496a056'),
      ('public.dine_round_set(text,text,uuid,text)',                 '076e8e1883dc968cb5bae69e570040f6', '7c1081c7cc5ab429398c6080d1fd8b4d'),
      ('public.dine_bill_order(uuid,text)',                          '89742e05bf087fb0c0e2b533c4e8aac2', '6cd90bf7fabed6141e2915c64b8f3e3e'),
      ('public.push_alert_on(jsonb,text)',                           '8659b630162550da2e955057917df7ad', '8bdcb34a46c52bb01c320eb9d851797e'),
      ('public.orders_push_events()',                                '9ca928e18aed559ad89d47c219dc2710', 'e634c7d9ddebd5f298f7a6c7706bca4a'),
      ('public.get_order_by_token(uuid)',                            'd48c5a64e65d9a7f9e8a7057ce26f0e0', 'dbdcc92b8e4e72607addaef650de69a8')
    ) v(sig, old_md5, new_md5)
  loop
    select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure(f.sig);
    if v_md5 is null or v_md5 not in (f.old_md5, f.new_md5) then
      raise exception 'preflight: % is not the reviewed version (md5 %) -- nothing changed', f.sig, v_md5;
    end if;
  end loop;
  -- A table's bill row goes in without dishes and gets them in the next
  -- statement. That is only right while the stock trigger reads inserts alone.
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.orders'::regclass and t.tgname = 'trg_decrement_stock'
               and not t.tgisinternal and (t.tgtype & 16) <> 0) then
    raise exception 'preflight: trg_decrement_stock also runs on update -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Columns, one more status, two small indexes
-- -----------------------------------------------------------------------------
alter table public.dine_tables add column if not exists waiter_coming_at timestamptz;
alter table public.dine_rounds add column if not exists stock_taken boolean not null default false;
alter table public.dine_sessions drop constraint if exists dine_sessions_status;
alter table public.dine_sessions add constraint dine_sessions_status check (status in ('open', 'paid', 'closed', 'cancelled', 'left'));
create index if not exists dine_rounds_waiting_idx on public.dine_rounds (store_slug, created_at) where status in ('held', 'new', 'cooking', 'ready');
create index if not exists dine_sessions_open_idx on public.dine_sessions (store_slug) where status in ('open', 'paid', 'left');

-- -----------------------------------------------------------------------------
-- 2. New functions
-- -----------------------------------------------------------------------------
-- What a dish leaves in stock. p_sign -1 takes, +1 gives back. A shop that
-- counts none of these dishes is not locked or written at all.
create or replace function public.dine_stock_move(p_slug text, p_items jsonb, p_sign integer, p_force boolean default false)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg jsonb;
  v_new numeric;
  r     record;
begin
  if not exists (
    select 1
      from public.stores s,
           jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p,
           jsonb_array_elements(p_items) i
     where s.slug = p_slug and p.value ->> 'id' = i.value ->> 'productId'
       and (p.value ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$') then
    return;
  end if;
  select s.config into v_cfg from public.stores s where s.slug = p_slug for no key update;
  for r in
    select (x.n - 1)::integer as idx, x.value ->> 'name' as name, (x.value ->> 'stock')::numeric as stock, z.qty
      from jsonb_array_elements(v_cfg -> 'products') with ordinality x(value, n)
      join (select i.value ->> 'productId' as pid, sum((i.value ->> 'qty')::integer) as qty
              from jsonb_array_elements(p_items) i group by 1) z on z.pid = x.value ->> 'id'
     where (x.value ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$'
  loop
    if p_sign < 0 and not p_force and r.qty > r.stock then
      if r.stock < 1 then
        raise exception '% is sold out.', r.name using errcode = 'P0001';
      end if;
      raise exception 'Only % left of %.', trunc(r.stock)::integer, r.name using errcode = 'P0001';
    end if;
    v_new := greatest(r.stock + p_sign * r.qty, 0);
    v_cfg := jsonb_set(v_cfg, array['products', r.idx::text, 'stock'], to_jsonb(v_new));
    if p_sign < 0 and v_new <= 3 and r.stock > 3 then
      begin
        perform public.push_enqueue(p_slug, 'owner', null, 'stock',
          case when v_new <= 0 then 'Sold out: ' else 'Running out: ' end || left(r.name, 40),
          case when v_new <= 0 then 'Add stock in Menu to keep selling it.' else 'Only ' || trunc(v_new)::integer || ' left. Add stock in Menu.' end,
          '/' || p_slug || '/manage?tab=products', 'stock-' || md5(r.name), '{}'::jsonb);
      exception when others then
        raise warning 'dine_stock_move push: %', sqlerrm;
      end;
    end if;
  end loop;
  update public.stores set config = v_cfg where slug = p_slug;
end;
$fn$;

-- A dish leaves the stock when the kitchen gets the order, not when the table
-- pays an hour later. Cancelled before it was made, it goes back.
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

-- The owner's phone rings for a table: 'waiter', 'bill' or 'order'. An alert
-- that cannot be sent never stops a guest's order.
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

-- What needs somebody at the tables now, small enough to ask every 10 seconds
-- from any screen of Manage: calls, bills and orders waiting for an OK
-- ('waiting'), what guests ordered in the last 15 minutes ('orders'), how far
-- the kitchen is with each online order ('kitchen'), and unsettled bills.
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

-- Put a counter mistake right. p_action:
--   'cash' | 'upi' | 'card'  how a bill already marked paid was really paid
--   'unpaid'                 "paid" was pressed by mistake: the table is open again
--   'cancel'                 an unsettled bill nobody will ever pay
-- A bill paid online is the payment company's record and is never changed here.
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

revoke all on function public.dine_stock_move(text, jsonb, integer, boolean) from public, anon, authenticated;
revoke all on function public.dine_rounds_stock() from public, anon, authenticated;
revoke all on function public.dine_push(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.dine_alerts(text, text) from public, anon, authenticated;
revoke all on function public.dine_bill_fix(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.dine_alerts(text, text) to anon, authenticated, service_role;
grant execute on function public.dine_bill_fix(text, text, uuid, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Orders from before this file: a bill already in Orders took its stock then.
--    An open table without one takes it now (never below 0, never refused).
-- -----------------------------------------------------------------------------
do $stock$
declare
  r record;
begin
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.dine_rounds'::regclass and t.tgname = 'dine_rounds_stock') then
    return;   -- a second run: the trigger has been doing this since the first
  end if;
  for r in
    select x.id, x.store_slug, x.items, s.status as session_status, s.bill_order_id
      from public.dine_rounds x join public.dine_sessions s on s.id = x.session_id
     where x.status in ('new', 'cooking', 'ready', 'served') and not x.stock_taken
     order by x.created_at
  loop
    if r.session_status = 'open' and r.bill_order_id is null then
      perform public.dine_stock_move(r.store_slug, r.items, -1, true);
    end if;
    update public.dine_rounds set stock_taken = true where id = r.id;
  end loop;
end
$stock$;

drop trigger if exists dine_rounds_stock on public.dine_rounds;
create trigger dine_rounds_stock
  before insert or update of status on public.dine_rounds
  for each row execute function public.dine_rounds_stock();

-- -----------------------------------------------------------------------------
-- 4. The functions that change. Same names, signatures, owners and grants.
-- -----------------------------------------------------------------------------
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
                      'waiterCalledAt', t.waiter_called_at, 'waiterComingAt', t.waiter_coming_at, 'billAskedAt', t.bill_asked_at,
                      'session', (select public.dine_session_json(s.id, true) from public.dine_sessions s
                                   where s.table_id = t.id and s.status in ('open', 'paid') limit 1))
                    order by t.sort, t.label)
               from public.dine_tables t
              where t.store_slug = p_slug and t.active), '[]'::jsonb),
           -- Guests who left without paying, or a table nobody closed.
           'unsettled', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', z.id, 'label', z.label, 'area', z.area, 'kind', z.kind, 'guestName', z.guest_name,
                      'guestPhone', z.guest_phone, 'openedAt', z.opened_at, 'billNo', z.bill_no, 'billToken', z.bill_token,
                      'lines', public.dine_bill_lines(z.id), 'total', public.dine_totals(z.id) -> 'total')
                    order by z.opened_at desc)
               from (select s.id, s.guest_name, s.guest_phone, s.opened_at, s.bill_no, s.bill_token, t.label, t.area, t.kind
                       from public.dine_sessions s
                       join public.dine_tables t on t.id = s.table_id
                      where s.store_slug = p_slug and s.status = 'left'
                      order by s.opened_at desc limit 50) z), '[]'::jsonb),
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
    -- The bill knows its row before the row exists, so the order alerts can tell
    -- a table's bill from an online order.
    update public.dine_sessions set bill_order_id = v_id where id = p_session_id;
    -- Dishes go in with the next statement: they left the stock when they were
    -- ordered (dine_rounds_stock), and trg_decrement_stock reads only inserts.
    insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode,
                               payment_method, notes, items, item_count, subtotal, tax, shipping,
                               packaging, cod_fee, total, status)
    values (v_id, s.store_slug, v_name, coalesce(s.guest_phone, ''),
            case v_kind when 'room' then 'Room ' || v_label || ' ' || chr(183) || ' Room service'
                        else 'Table ' || v_label || ' ' || chr(183) || ' Dine-in' end, '',
            p_method, v_notes, '[]'::jsonb, v_count, (v_tot ->> 'subtotal')::numeric, (v_tot ->> 'gst')::numeric,
            0, 0, 0, (v_tot ->> 'total')::numeric, 'new');
    -- orders_insert_guard made it 'new'; the food was served, so it is delivered.
    update public.orders set status = 'delivered', items = v_lines where id = v_id;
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
           destination    = case v_kind when 'room' then 'Room ' || v_label || ' ' || chr(183) || ' Room service'
                                        else 'Table ' || v_label || ' ' || chr(183) || ' Dine-in' end,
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
    when p_kind in ('order', 'paid', 'confirm', 'back', 'summary', 'table', 'call')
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
  v_place  text;
  v_food   boolean;
begin
  if NEW.status = 'abandoned' or coalesce(NEW.total, 0) <= 0 then return NEW; end if;
  -- No device for this shop or its customers: nothing to say (one index probe).
  if not exists (select 1 from public.push_subscriptions where store_slug = NEW.store_slug) then return NEW; end if;

  -- An alert must never stop an order being saved: any error is logged and
  -- the order goes through untouched.
  begin
  -- A restaurant table's bill is not an online order: the table's own alerts
  -- (dine_push) already rang when they ordered. Only "paid from the phone" is news.
  select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label into v_place
    from public.dine_sessions s join public.dine_tables t on t.id = s.table_id
   where s.bill_order_id = NEW.id;
  if v_place is not null then
    if TG_OP = 'UPDATE' and OLD.paid is not true and NEW.paid is true and NEW.paid_via in ('razorpay', 'payment_link') then
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        v_place || ' paid' || v_dot || public.push_inr(NEW.total), 'Paid online from their phone.',
        '/' || NEW.store_slug || '/manage?tab=tables', 'paid-' || NEW.id, '{}'::jsonb);
    end if;
    return NEW;
  end if;
  select coalesce(nullif(config ->> 'businessName', ''), slug), coalesce(config ->> 'businessType', '') = 'restaurant'
    into v_shop, v_food from public.stores where slug = NEW.store_slug;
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
      case when v_food then 'Out for delivery' else 'Order shipped' end, 'Your order from ' || v_shop || ' is on its way.', v_trk, 'c-' || NEW.id, v_cicon);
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
      -- A restaurant: what the kitchen says (new, cooking, ready, served).
      'food',           coalesce(cfg->>'businessType', '') = 'restaurant',
      'takeaway',       coalesce(o.destination, '') ~* '(takeaway|pickup)',
      'kitchen',        (select m.status from public.dine_kitchen_marks m where m.order_id = o.id),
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

commit;
