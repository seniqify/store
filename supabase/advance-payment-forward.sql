-- =============================================================================
--  Advance payment, part 1  --  FORWARD
--  Founder-approved mockup, 20 December 2026 (canvas TsDgAbNRCBYGxUw6esrYU9).
--
--  A customer pays a part now, through the shop's OWN Razorpay, and the rest on
--  delivery. Money never passes through PocketLink.
--
--  An advance order is a cash-on-delivery order (payment_method 'cod') that
--  also carries:
--    advance_due      the advance the shop's rule asks (set HERE, never by a browser)
--    advance_paid     what Razorpay confirmed (set by payments-verify only)
--    advance_paid_at, advance_ref (the Razorpay payment id)
--    advance_reasons  why the rule asked it, for the owner
--  So everything built for COD keeps working: the courier collects the balance.
--
--  The shop's settings live in stores.config -> payments -> advance (saved by the
--  owner through update_store_config). Only a shop with LIVE Razorpay can ask an
--  advance, the same rule as turning COD off.
--
--  What this adds:
--    1. the five order columns
--    2. advance_rule()        -- must this order pay an advance, how much, why
--                               (internal: it reads the shop's order history)
--    3. advance_quote()       -- what checkout may know before the order exists
--    4. orders_advance_guard  -- BEFORE INSERT: sets advance_due only when the
--                               customer chose the advance AND the rule asks it;
--                               clears every advance column a browser sent
--    5. order_advance_waive() -- the owner's "Accept as COD" (PIN-checked)
--    6. advance_sweep()       -- an advance unpaid after the shop's hours:
--                               cancel, or keep it as COD (schedule file)
--
--  Never blocks an order: if the rule fails, the order is saved as plain COD.
--  Run once in the SQL editor; safe to run again. Then advance-payment-verify.sql
--  (every row PASS), then advance-payment-schedule.sql.
-- =============================================================================

begin;

do $preflight$
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null then
    raise exception 'preflight: public.verify_store_pin(text,text) is missing - nothing changed';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'orders'
         and column_name in ('id', 'store_slug', 'status', 'payment_method', 'paid', 'total', 'customer_phone',
                             'destination', 'pincode', 'shipment_outcome', 'shipment_status', 'awb', 'notes', 'created_at')) <> 14 then
    raise exception 'preflight: public.orders is missing a column the advance rule reads - nothing changed';
  end if;
end;
$preflight$;

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------
alter table public.orders
  add column if not exists advance_due     numeric(12, 2),
  add column if not exists advance_paid    numeric(12, 2),
  add column if not exists advance_paid_at timestamptz,
  add column if not exists advance_ref     text,
  add column if not exists advance_reasons text[];

comment on column public.orders.advance_due is
  'Advance payment: the part to pay now, set by orders_advance_guard from the shop''s rule (never by a browser). Null = no advance.';
comment on column public.orders.advance_paid is
  'Advance payment: what Razorpay confirmed (payments-verify). The courier collects total - advance_paid.';

-- A checkout may say "I chose the advance" (any advance_due > 0); the guard
-- below replaces the amount with the rule's own. Harmless where the table
-- grant already covers every column.
grant insert (advance_due) on public.orders to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. The rule. Mirrors shared/advance.mjs (advanceAmount) and the "High return
--    risk" checks of src/utils/rtoRisk.js; tests keep them equal.
-- -----------------------------------------------------------------------------
create or replace function public.advance_rule(
  p_slug text, p_phone text, p_total numeric, p_destination text, p_pincode text, p_exclude uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg      jsonb;
  v_pay      jsonb;
  a          jsonb;
  v_mode     text;
  v_total    numeric := round(coalesce(p_total, 0));
  v_p10      text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_pin      text := left(regexp_replace(coalesce(p_pincode, ''), '\D', '', 'g'), 6);
  v_earlier  integer := 0;
  v_returned integer := 0;
  v_delivered integer := 0;
  v_street   text;
  v_reasons  text[] := '{}';
  v_type     text;
  v_raw      numeric;
  v_amount   numeric;
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  v_pay := coalesce(v_cfg -> 'payments', '{}'::jsonb);
  a := coalesce(v_pay -> 'advance', '{}'::jsonb);
  if coalesce(a ->> 'on', '') <> 'true'
     or coalesce(v_pay ->> 'razorpay', '') <> 'true'
     or lower(coalesce(v_pay ->> 'mode', '')) = 'test'
     or v_total < 1
     or coalesce(p_destination, '') ~* '(pickup|takeaway)' then
    return jsonb_build_object('ask', false);
  end if;

  v_mode := coalesce(a ->> 'mode', 'smart');

  if v_mode = 'all' then
    v_reasons := array['all'];
  elsif v_mode = 'above' then
    if v_total >= coalesce(nullif(a ->> 'above', '')::numeric, 2000) then v_reasons := array['above']; end if;
  else
    -- This number's real orders at this shop. An order still waiting for its
    -- advance, or an online order never paid, is not a real order yet.
    if v_p10 ~ '^\d{10}$' then
      select count(*),
             count(*) filter (where o.shipment_outcome = 'returned' or coalesce(o.shipment_status, '') ~* '\m(rto|returned|refus)'),
             count(*) filter (where o.shipment_outcome = 'delivered' or o.status = 'delivered')
        into v_earlier, v_returned, v_delivered
        from public.orders o
       where o.store_slug = p_slug
         and right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10) = v_p10
         and coalesce(o.status, '') not in ('abandoned', 'cancelled')
         and not (coalesce(o.advance_due, 0) > 0 and coalesce(o.advance_paid, 0) <= 0 and o.paid is not true)
         and not (lower(coalesce(o.payment_method, '')) = 'online' and o.paid is not true and coalesce(o.payment_ref, '') = '')
         and (p_exclude is null or o.id <> p_exclude);
    end if;
    -- A trusted customer (2+ delivered, none came back) is never asked.
    if v_delivered >= 2 and v_returned = 0 then
      return jsonb_build_object('ask', false, 'trusted', true);
    end if;

    if coalesce(a -> 'checks' ->> 'refused', '') <> 'false' and v_returned > 0 then
      v_reasons := array_append(v_reasons, 'refused');
    end if;
    if coalesce(a -> 'checks' ->> 'firstBig', '') <> 'false' and v_earlier = 0
       and v_total > coalesce(nullif(a ->> 'firstBigAbove', '')::numeric, 1000) then
      v_reasons := array_append(v_reasons, 'firstBig');
    end if;
    if coalesce(a -> 'checks' ->> 'address', '') <> 'false' and coalesce(p_destination, '') <> '' then
      -- The street part of "<street>, <City> - <pincode>" (rtoRisk.js streetOf).
      v_street := regexp_replace(p_destination, '\s*-\s*\d{6}\s*$', '');
      if position(',' in v_street) > 0
         and length(v_street) - position(',' in reverse(v_street)) > 0 then
        -- cut at the LAST comma (its 0-based index), as streetOf does
        v_street := left(v_street, length(v_street) - position(',' in reverse(v_street)));
      end if;
      if v_street !~ '\d' then v_reasons := array_append(v_reasons, 'address'); end if;
    end if;
    if coalesce(a -> 'checks' ->> 'big', '') <> 'false'
       and v_total > coalesce(nullif(a ->> 'bigAbove', '')::numeric, 5000) then
      v_reasons := array_append(v_reasons, 'big');
    end if;
    if coalesce(a -> 'checks' ->> 'pincode', '') <> 'false' and v_pin ~ '^\d{6}$'
       and (select count(*) from public.orders o
             where o.store_slug = p_slug and o.pincode = v_pin
               and (o.shipment_outcome = 'returned' or coalesce(o.shipment_status, '') ~* '\m(rto|returned|refus)')) >= 2 then
      v_reasons := array_append(v_reasons, 'pincode');
    end if;
  end if;

  if cardinality(v_reasons) = 0 then
    return jsonb_build_object('ask', false);
  end if;

  -- The amount: never below 99, never above 2,000, never more than the order.
  v_type := coalesce(a ->> 'amountType', 'fixed');
  if v_type = 'pct' then
    v_raw := v_total * least(greatest(coalesce(nullif(a ->> 'pct', '')::numeric, 10), 1), 50) / 100;
  elsif v_type = 'ship' then
    v_raw := coalesce(nullif(v_cfg -> 'cart' ->> 'shippingCharge', '')::numeric, 0)
           + coalesce(nullif(v_cfg -> 'cart' ->> 'codCharge', '')::numeric, 0);
  else
    v_raw := coalesce(nullif(a ->> 'fixed', '')::numeric, 200);
  end if;
  v_amount := least(least(greatest(round(v_raw), 99), 2000), v_total);

  return jsonb_build_object(
    'ask', true,
    'amount', v_amount,
    'reasons', to_jsonb(v_reasons),
    'codAllowed', coalesce(a ->> 'riskyCod', 'hide') = 'allow');
end;
$fn$;

comment on function public.advance_rule(text, text, numeric, text, text, uuid) is
  'Advance payment: must this order pay an advance, how much and why ({ask, amount, reasons, codAllowed} or {ask:false[, trusted]}). Internal: reads the shop''s order history.';

revoke all on function public.advance_rule(text, text, numeric, text, text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. What checkout may know before the order exists. Anything learnt from the
--    number's past orders reads only as 'history'.
-- -----------------------------------------------------------------------------
create or replace function public.advance_quote(
  p_slug text, p_phone text, p_total numeric, p_destination text, p_pincode text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  r jsonb;
  v_reasons text[];
begin
  begin
    r := public.advance_rule(p_slug, p_phone, p_total, p_destination, p_pincode, null);
  exception when others then
    return jsonb_build_object('ask', false);
  end;
  if coalesce((r ->> 'ask')::boolean, false) is not true then
    return jsonb_build_object('ask', false);
  end if;
  v_reasons := array(select jsonb_array_elements_text(r -> 'reasons'));
  return jsonb_build_object(
    'ask', true,
    'amount', (r ->> 'amount')::numeric,
    'codAllowed', coalesce((r ->> 'codAllowed')::boolean, false),
    'reason', case
      when 'address' = any(v_reasons) then 'address'
      when 'big' = any(v_reasons) or 'above' = any(v_reasons) then 'value'
      when 'pincode' = any(v_reasons) then 'pincode'
      when 'all' = any(v_reasons) then 'all'
      else 'history' end);
end;
$fn$;

comment on function public.advance_quote(text, text, numeric, text, text) is
  'Advance payment, for checkout: {ask, amount, codAllowed, reason} with reason address|value|pincode|all|history (past orders never named), or {ask:false}.';

revoke all on function public.advance_quote(text, text, numeric, text, text) from public;
grant execute on function public.advance_quote(text, text, numeric, text, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. On every new order: no browser can record an advance as paid, and the
--    advance is the RULE's, only when the customer chose to pay one.
-- -----------------------------------------------------------------------------
create or replace function public.orders_advance_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        jsonb;
  v_chose  boolean := coalesce(new.advance_due, 0) > 0;
begin
  new.advance_paid    := null;
  new.advance_paid_at := null;
  new.advance_ref     := null;
  new.advance_due     := null;
  new.advance_reasons := null;
  if not v_chose or lower(coalesce(new.payment_method, '')) <> 'cod' or coalesce(new.status, 'new') <> 'new' then
    return new;
  end if;
  begin
    r := public.advance_rule(new.store_slug, new.customer_phone, new.total, new.destination, new.pincode, new.id);
    if coalesce((r ->> 'ask')::boolean, false) then
      new.advance_due     := (r ->> 'amount')::numeric;
      new.advance_reasons := array(select jsonb_array_elements_text(r -> 'reasons'));
    end if;
  exception when others then
    -- Never block an order: it goes in as plain cash on delivery.
    new.advance_due := null;
    new.advance_reasons := null;
    raise warning 'orders_advance_guard skipped: %', sqlerrm;
  end;
  return new;
end;
$fn$;

drop trigger if exists orders_advance_guard on public.orders;
create trigger orders_advance_guard
  before insert on public.orders
  for each row execute function public.orders_advance_guard();

-- -----------------------------------------------------------------------------
-- 5. The owner's "Accept as COD": an advance not paid yet is dropped.
-- -----------------------------------------------------------------------------
create or replace function public.order_advance_waive(p_slug text, p_hashed_pin text, p_order_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return false;
  end if;
  update public.orders o
     set advance_due = null,
         advance_reasons = null,
         notes = concat_ws(' · ', nullif(o.notes, ''), 'Advance not taken: accepted as cash on delivery')
   where o.id = p_order_id
     and o.store_slug = p_slug
     and coalesce(o.advance_due, 0) > 0
     and coalesce(o.advance_paid, 0) <= 0
     and o.paid is not true
     and o.awb is null
     and lower(coalesce(o.status, '')) not in ('cancelled', 'abandoned', 'delivered');
  return found;
end;
$fn$;

comment on function public.order_advance_waive(text, text, uuid) is
  'PIN-checked: an order still waiting for its advance goes ahead as plain cash on delivery. Returns whether it changed.';

revoke all on function public.order_advance_waive(text, text, uuid) from public;
grant execute on function public.order_advance_waive(text, text, uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. An advance still unpaid after the shop's hours (default 6): cancel the
--    order, or keep it as cash on delivery -- the shop's setting. For the
--    schedule (every 15 minutes); p_now is for tests.
-- -----------------------------------------------------------------------------
create or replace function public.advance_sweep(p_now timestamptz default now())
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cancelled integer := 0;
  v_kept      integer := 0;
begin
  with due as (
    select o.id,
           coalesce(s.config -> 'payments' -> 'advance' -> 'unpaid' ->> 'after', 'cancel') as after_
      from public.orders o
      join public.stores s on s.slug = o.store_slug
     where coalesce(o.advance_due, 0) > 0
       and coalesce(o.advance_paid, 0) <= 0
       and o.paid is not true          -- paid in full some other way: never touched
       and o.status = 'new'
       and o.awb is null
       and o.created_at < p_now - make_interval(hours => least(greatest(coalesce(
             case when (s.config -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours') ~ '^\d{1,3}$'
                  then (s.config -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours')::integer end, 6), 1), 72))
  ), cancelled as (
    update public.orders o
       set status = 'cancelled',
           notes = concat_ws(' · ', nullif(o.notes, ''), 'Cancelled: the advance was not paid in time')
      from due
     where o.id = due.id and due.after_ <> 'cod'
    returning o.id
  ), kept as (
    update public.orders o
       set advance_due = null,
           advance_reasons = null,
           notes = concat_ws(' · ', nullif(o.notes, ''), 'Advance not paid: kept as cash on delivery')
      from due
     where o.id = due.id and due.after_ = 'cod'
    returning o.id
  )
  select (select count(*) from cancelled), (select count(*) from kept) into v_cancelled, v_kept;
  return v_cancelled + v_kept;
end;
$fn$;

comment on function public.advance_sweep(timestamptz) is
  'Advance payment: orders whose advance is still unpaid after the shop''s hours are cancelled or kept as COD (shop setting). Schedule only.';

revoke all on function public.advance_sweep(timestamptz) from public, anon, authenticated;

commit;
