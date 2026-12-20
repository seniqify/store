-- =============================================================================
--  Advance payment, part 2  --  ROLLBACK
--  Puts back part 1's insert guard and sweep and main's get_order_by_token,
--  and removes the owner's ask, the reminder functions and their schedule.
--  The new columns are KEPT (advance_refunded / advance_refund_ref record real
--  refunds); they are harmless to part 1.
-- =============================================================================
begin;

select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-advance-remind';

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

revoke all on function public.advance_sweep(timestamptz) from public, anon, authenticated;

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
begin
  select * into o from public.orders where confirm_token = p_token limit 1;
  if not found then
    return json_build_object('ok', false, 'reason', 'invalid');
  end if;

  select config into cfg from public.stores where slug = o.store_slug;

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
      -- Short human reference — the same first-5-of-id the buyer already saw on
      -- the order-placed screen, so the two agree.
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
      'confirmedAt',    o.customer_confirmed_at
    )
  );
end;
$$;

grant execute on function public.get_order_by_token(uuid) to anon, authenticated;

drop function if exists public.order_advance_ask(text, text, uuid, numeric, text);
drop function if exists public.advance_reminders_due(integer, timestamptz);
drop function if exists public.advance_remind_claim(uuid);
drop function if exists public.advance_remind_finish(uuid, boolean, text);
delete from public.automation_secrets where name = 'advance-remind';

commit;
