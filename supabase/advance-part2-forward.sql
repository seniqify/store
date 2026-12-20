-- =============================================================================
--  Advance payment, part 2  --  FORWARD
--  (part 1: advance-payment-forward.sql, live 20 December 2026)
--
--  1. The owner asks an advance on an EXISTING cash-on-delivery order
--     (order_advance_ask, PIN-checked) and sends the link from their own
--     WhatsApp. The link is the buyer's order page (/order/<token>), where the
--     advance is paid through the shop's own Razorpay.
--  2. The buyer's order page can pay a waiting advance: get_order_by_token now
--     says how much is due, and whether it can be paid there.
--  3. One WhatsApp reminder per order, 30 minutes after the advance was asked
--     (advance_reminders_due / advance_remind_claim / advance_remind_finish, for
--     the advance-remind function on a 15-minute schedule). Free for the shop.
--     Sent only once the template secret is set; until then nothing goes out.
--  4. Refunds: the payments-refund function refunds a CANCELLED order's advance
--     through the shop's Razorpay, once; the columns below record it.
--  5. The 6-hour clock now runs from when the advance was ASKED (an owner may
--     ask days after the order), and an owner's own choice for that order wins.
--
--  Run once in the SQL editor; safe to run again. Then advance-part2-verify.sql
--  (every row PASS), then advance-part2-schedule.sql.
-- =============================================================================

begin;

do $preflight$
declare
  v_md5 text;
begin
  if to_regprocedure('public.advance_rule(text,text,numeric,text,text,uuid)') is null then
    raise exception 'preflight: advance payment part 1 is not applied - nothing changed';
  end if;
  if to_regclass('public.automation_secrets') is null then
    raise exception 'preflight: public.automation_secrets is missing - nothing changed';
  end if;
  -- Each function this replaces must be exactly main's (or this file's own, on a re-run).
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure('public.orders_advance_guard()');
  if v_md5 is null or v_md5 not in ('ca65caf5e2bcc92db463b31190b2ac2a', '992bf47b8033182494d8a7f3f4090e48') then
    raise exception 'preflight: orders_advance_guard is not the version main has (md5 %) - nothing changed', v_md5;
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure('public.advance_sweep(timestamptz)');
  if v_md5 is null or v_md5 not in ('86be4e1a89372941fccca9f69c523e29', 'ced7a1aeaf4c5094e27c46033ff62203') then
    raise exception 'preflight: advance_sweep is not the version main has (md5 %) - nothing changed', v_md5;
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure('public.get_order_by_token(uuid)');
  if v_md5 is null or v_md5 not in ('753b419e877777301d55b5ad06d229b0', 'd48c5a64e65d9a7f9e8a7057ce26f0e0') then
    raise exception 'preflight: get_order_by_token is not the version main has (md5 %) - nothing changed', v_md5;
  end if;
end;
$preflight$;

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------
alter table public.orders
  add column if not exists advance_asked_at     timestamptz,
  add column if not exists advance_unpaid       text,
  add column if not exists advance_reminded_at  timestamptz,
  add column if not exists advance_remind_status text,
  add column if not exists advance_refunded     numeric(12, 2),
  add column if not exists advance_refunded_at  timestamptz,
  add column if not exists advance_refund_ref   text;

comment on column public.orders.advance_asked_at is
  'Advance payment: when the advance was asked (checkout or the owner). The unpaid clock and the reminder run from here.';
comment on column public.orders.advance_unpaid is
  'Advance payment: this order''s own choice when the advance is not paid in time (cancel | cod); null = the shop''s setting.';

-- -----------------------------------------------------------------------------
-- 2. The insert guard: as part 1, and it stamps when the advance was asked.
--    Nothing a browser sends about asking, reminding or refunding is kept.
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
  new.advance_paid          := null;
  new.advance_paid_at       := null;
  new.advance_ref           := null;
  new.advance_due           := null;
  new.advance_reasons       := null;
  new.advance_asked_at      := null;
  new.advance_unpaid        := null;
  new.advance_reminded_at   := null;
  new.advance_remind_status := null;
  new.advance_refunded      := null;
  new.advance_refunded_at   := null;
  new.advance_refund_ref    := null;
  if not v_chose or lower(coalesce(new.payment_method, '')) <> 'cod' or coalesce(new.status, 'new') <> 'new' then
    return new;
  end if;
  begin
    r := public.advance_rule(new.store_slug, new.customer_phone, new.total, new.destination, new.pincode, new.id);
    if coalesce((r ->> 'ask')::boolean, false) then
      new.advance_due      := (r ->> 'amount')::numeric;
      new.advance_reasons  := array(select jsonb_array_elements_text(r -> 'reasons'));
      new.advance_asked_at := now();
    end if;
  exception when others then
    new.advance_due := null;
    new.advance_reasons := null;
    new.advance_asked_at := null;
    raise warning 'orders_advance_guard skipped: %', sqlerrm;
  end;
  return new;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. The owner asks an advance on an existing COD order (PIN-checked).
--    Only a cash-on-delivery order not paid, not shipped, not cancelled, with
--    no advance paid yet; only while the shop's Razorpay is live.
--    p_unpaid: cancel | cod (what to do if it is not paid in time).
-- -----------------------------------------------------------------------------
create or replace function public.order_advance_ask(
  p_slug text, p_hashed_pin text, p_order_id uuid, p_amount numeric, p_unpaid text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pay    jsonb;
  v_total  numeric;
  v_amount numeric;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return jsonb_build_object('ok', false, 'reason', 'pin');
  end if;
  select coalesce(s.config -> 'payments', '{}'::jsonb) into v_pay from public.stores s where s.slug = p_slug;
  if coalesce(v_pay ->> 'razorpay', '') <> 'true' or lower(coalesce(v_pay ->> 'mode', '')) = 'test' then
    return jsonb_build_object('ok', false, 'reason', 'no_razorpay');
  end if;
  select o.total into v_total from public.orders o
   where o.id = p_order_id and o.store_slug = p_slug
     and lower(coalesce(o.payment_method, '')) = 'cod'
     and o.paid is not true
     and o.awb is null
     and coalesce(o.advance_paid, 0) <= 0
     and lower(coalesce(o.status, '')) in ('new', 'confirmed');
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  v_amount := least(least(greatest(round(coalesce(p_amount, 0)), 99), 2000), round(v_total));
  if v_amount < 1 then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  update public.orders o
     set advance_due = v_amount,
         advance_reasons = array['owner'],
         advance_asked_at = now(),
         advance_unpaid = case when p_unpaid in ('cancel', 'cod') then p_unpaid end,
         advance_reminded_at = null,
         advance_remind_status = null
   where o.id = p_order_id and o.store_slug = p_slug;
  return jsonb_build_object('ok', true, 'due', v_amount, 'balance', round(v_total) - v_amount);
end;
$fn$;

comment on function public.order_advance_ask(text, text, uuid, numeric, text) is
  'PIN-checked: ask an advance (99 to 2,000, never more than the order) on an unpaid, unshipped COD order. {ok, due, balance} or {ok:false, reason}.';

revoke all on function public.order_advance_ask(text, text, uuid, numeric, text) from public;
grant execute on function public.order_advance_ask(text, text, uuid, numeric, text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. The sweep: from when the advance was asked, and this order's own choice first.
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
           coalesce(o.advance_unpaid, s.config -> 'payments' -> 'advance' -> 'unpaid' ->> 'after', 'cancel') as after_
      from public.orders o
      join public.stores s on s.slug = o.store_slug
     where coalesce(o.advance_due, 0) > 0
       and coalesce(o.advance_paid, 0) <= 0
       and o.paid is not true          -- paid in full some other way: never touched
       and o.status in ('new', 'confirmed')
       and o.awb is null
       and coalesce(o.advance_asked_at, o.created_at) < p_now - make_interval(hours => least(greatest(coalesce(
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
           notes = concat_ws(' · ', nullif(o.notes, ''), 'Advance not paid: kept as cash on delivery, call before you ship')
      from due
     where o.id = due.id and due.after_ = 'cod'
    returning o.id
  )
  select (select count(*) from cancelled), (select count(*) from kept) into v_cancelled, v_kept;
  return v_cancelled + v_kept;
end;
$fn$;

revoke all on function public.advance_sweep(timestamptz) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. The buyer's order page: what is due, and whether it can be paid there.
--    As order-tracking.sql, plus the advance (amounts only; never the reasons).
-- -----------------------------------------------------------------------------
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

grant execute on function public.get_order_by_token(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. The reminder: one per order, 30 minutes after the advance was asked, while
--    it can still be paid. For the advance-remind function (service role only).
-- -----------------------------------------------------------------------------
create or replace function public.advance_reminders_due(p_limit integer default 50, p_now timestamptz default now())
returns table (order_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select o.id
    from public.orders o
    join public.stores s on s.slug = o.store_slug
   where coalesce(o.advance_due, 0) > 0
     and coalesce(o.advance_paid, 0) <= 0
     and o.paid is not true
     and o.advance_reminded_at is null
     and o.status in ('new', 'confirmed')
     and o.awb is null
     and coalesce(o.advance_asked_at, o.created_at) < p_now - interval '30 minutes'
     and coalesce(o.advance_asked_at, o.created_at) > p_now - interval '24 hours'
     and coalesce(s.config -> 'payments' -> 'advance' ->> 'remind', '') <> 'false'
     and coalesce(s.config -> 'payments' ->> 'razorpay', '') = 'true'
     and lower(coalesce(s.config -> 'payments' ->> 'mode', '')) <> 'test'
     and right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10) ~ '^[6-9][0-9]{9}$'
   order by coalesce(o.advance_asked_at, o.created_at)
   limit greatest(1, least(coalesce(p_limit, 50), 200))
$fn$;

-- Claims one (re-checked under a row lock), stamps it so it never goes twice,
-- and hands back the message parts. {ok:false, reason} when it may not go.
create or replace function public.advance_remind_claim(p_order_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  o      public.orders%rowtype;
  cfg    jsonb;
  v_p10  text;
  v_hours integer;
  v_left integer;
  inr    text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if coalesce(o.advance_due, 0) <= 0 or coalesce(o.advance_paid, 0) > 0 or o.paid is true
     or o.advance_reminded_at is not null or o.status not in ('new', 'confirmed') or o.awb is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_due');
  end if;
  v_p10 := right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10);
  if v_p10 !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'reason', 'no_phone'); end if;
  select config into cfg from public.stores where slug = o.store_slug;
  v_hours := least(greatest(coalesce(case when (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours') ~ '^\d{1,3}$'
               then (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours')::integer end, 6), 1), 72);
  v_left := greatest(1, v_hours - floor(extract(epoch from (now() - coalesce(o.advance_asked_at, o.created_at))) / 3600)::integer);
  update public.orders set advance_reminded_at = now(), advance_remind_status = 'sending' where id = o.id;
  return jsonb_build_object(
    'ok', true,
    'receiver', '91' || v_p10,
    'values', jsonb_build_object(
      '1', coalesce(nullif(split_part(trim(coalesce(o.customer_name, '')), ' ', 1), ''), 'there'),
      '2', coalesce(cfg ->> 'businessName', o.store_slug),
      '3', '₹' || to_char(round(o.advance_due), 'FM99,99,99,990'),
      '4', '₹' || to_char(greatest(round(o.total) - round(o.advance_due), 0), 'FM99,99,99,990'),
      '5', v_left::text,
      '6', 'order/' || o.confirm_token::text));
end;
$fn$;

create or replace function public.advance_remind_finish(p_order_id uuid, p_sent boolean, p_error text default null)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $fn$
  update public.orders
     set advance_remind_status = case when p_sent then 'sent' else 'failed: ' || left(coalesce(p_error, ''), 200) end
   where id = p_order_id;
$fn$;

revoke all on function public.advance_reminders_due(integer, timestamptz) from public, anon, authenticated;
revoke all on function public.advance_remind_claim(uuid) from public, anon, authenticated;
revoke all on function public.advance_remind_finish(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.advance_reminders_due(integer, timestamptz) to service_role;
grant execute on function public.advance_remind_claim(uuid) to service_role;
grant execute on function public.advance_remind_finish(uuid, boolean, text) to service_role;

insert into public.automation_secrets (name, secret)
values ('advance-remind', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

commit;
