-- ===========================================================================
--  Plan ladder + packages (2026-12)  --  FORWARD
--
--  Founder, 2026-12-12: a shop that does not renew goes active -> ending ->
--  grace (7 days, everything works) -> limited (to day 30: orders still come in
--  and ship; marketing WhatsApp messages stop) -> paused (the shop takes no new
--  orders). The free plan and shops without an end date are left as they are.
--  The app draws these lines in shared/plan-stage.mjs; this is the database
--  side:
--    1. store_plan_limited / store_plan_paused  (new, same rule)
--    2. orders_plan_paused_guard                (new BEFORE INSERT trigger)
--    3. cart_reminders_due, review_asks_due     (skip limited shops)
--    4. sales_win_from_payment                  (won amount by package length:
--                                                3,999 / 7,499 / 14,999)
--  Order confirmations and shipping updates are not touched.
--  Nobody is closed before 2027-01-14: a plan that ended before the ladder went
--  live (2026-12-15 IST) gets its 30 days from that day.
-- ===========================================================================

begin;

-- Preflight: each live function is exactly the one this replaces (or this
-- file's own version, if it is run twice).
do $pre$
declare v text;
begin
  select md5(replace(p.prosrc, E'\r', '')) into v from pg_proc p where p.oid = to_regprocedure('public.cart_reminders_due(integer, timestamptz)');
  if v is distinct from 'f0cc5503820aaaa0cd6291e3efdc4223' and v is distinct from '4cf73ee4e9ae5ded8e3351008f5f4743' then
    raise exception 'cart_reminders_due is not the expected version (md5 %), stopping', coalesce(v, 'missing');
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v from pg_proc p where p.oid = to_regprocedure('public.review_asks_due(integer, timestamptz)');
  if v is distinct from '410991fb6b9ad10049b251d2ef07a12e' and v is distinct from '8d77b1ae8822c45288e2398e53d2b35f' then
    raise exception 'review_asks_due is not the expected version (md5 %), stopping', coalesce(v, 'missing');
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v from pg_proc p where p.oid = to_regprocedure('public.sales_win_from_payment(text, timestamptz, timestamptz, timestamptz, boolean)');
  if v is distinct from 'e043be2ceb68f5135769a4f2e70c8bec' and v is distinct from '46afe092792bf48635cedc1824ed7c0f' then
    raise exception 'sales_win_from_payment is not the expected version (md5 %), stopping', coalesce(v, 'missing');
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Where a shop is in its plan (the same rule as shared/plan-stage.mjs)
--    limited: a paid plan that ended 7 or more days ago
--    paused:  ended 30 or more days ago, counted from 2026-12-15 (IST) for a
--             plan that ended before the ladder went live
--    The free plan and a shop without an end date are never either.
-- ---------------------------------------------------------------------------
create or replace function public.store_plan_limited(p_cfg jsonb, p_now timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_end timestamptz;
begin
  if coalesce(p_cfg->>'plan', 'free') = 'free' then
    return false;
  end if;
  if coalesce(p_cfg->>'planExpiresAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then
    return false;
  end if;
  begin
    v_end := (p_cfg->>'planExpiresAt')::timestamptz;
  exception when others then
    return false;
  end;
  return v_end + interval '7 days' <= coalesce(p_now, now());
end;
$fn$;

create or replace function public.store_plan_paused(p_cfg jsonb, p_now timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  v_end timestamptz;
begin
  if coalesce(p_cfg->>'plan', 'free') = 'free' then
    return false;
  end if;
  if coalesce(p_cfg->>'planExpiresAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then
    return false;
  end if;
  begin
    v_end := (p_cfg->>'planExpiresAt')::timestamptz;
  exception when others then
    return false;
  end;
  return greatest(v_end, timestamptz '2026-12-15 00:00:00+05:30') + interval '30 days' <= coalesce(p_now, now());
end;
$fn$;

revoke all on function public.store_plan_limited(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.store_plan_paused(jsonb, timestamptz)  from public, anon, authenticated;
grant execute on function public.store_plan_limited(jsonb, timestamptz) to service_role;
grant execute on function public.store_plan_paused(jsonb, timestamptz)  to service_role;

-- ---------------------------------------------------------------------------
-- 2. A paused shop takes no new orders. A separate BEFORE INSERT trigger, so
--    orders_insert_guard is not touched. The shop page already shows "Closed
--    for now"; this stops a page left open, or a direct call.
-- ---------------------------------------------------------------------------
create or replace function public.orders_plan_paused_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if exists (select 1 from public.stores s
              where s.slug = new.store_slug and public.store_plan_paused(s.config)) then
    raise exception 'shop_closed: this shop is not taking orders right now'
      using errcode = 'P0001',
            hint = 'Its PocketLink plan ended more than 30 days ago. It opens again when the owner renews.';
  end if;
  return new;
end;
$fn$;

revoke all on function public.orders_plan_paused_guard() from public, anon, authenticated;

drop trigger if exists orders_plan_paused_guard on public.orders;
create trigger orders_plan_paused_guard
  before insert on public.orders
  for each row
  execute function public.orders_plan_paused_guard();

-- ---------------------------------------------------------------------------
-- 3. Automatic cart reminders and review requests skip limited shops
-- ---------------------------------------------------------------------------
create or replace function public.cart_reminders_due(p_limit integer default 50, p_now timestamptz default now())
returns table (abandoned_order_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select x.id
    from (
      select distinct on (a.store_slug, a.customer_phone) a.id, a.store_slug, a.customer_phone, a.created_at
        from public.orders a
       where lower(coalesce(a.status, '')) = 'abandoned'
         and a.created_at > p_now - interval '24 hours'
         and a.customer_phone ~ '^[6-9][0-9]{9}$'
       order by a.store_slug, a.customer_phone, a.created_at desc, a.id desc
    ) x
    join public.store_message_settings s on s.store_slug = x.store_slug and s.cart_reminders
    join public.stores st on st.slug = x.store_slug and not public.store_plan_limited(st.config, p_now)
    join public.store_wallets w on w.store_slug = x.store_slug
                               and w.balance_paise >= public.wallet_message_price_paise()
   where extract(hour from p_now at time zone 'Asia/Kolkata') >= 9
     and extract(hour from p_now at time zone 'Asia/Kolkata') < 21
     and x.created_at <= p_now - interval '60 minutes'
     and not exists (select 1 from public.cart_reminders r where r.abandoned_order_id = x.id)
     and not exists (select 1 from public.cart_reminders r
                      where r.store_slug = x.store_slug and r.phone = x.customer_phone
                        and r.created_at > p_now - interval '7 days')
     and not exists (select 1 from public.orders o
                      where o.store_slug = x.store_slug and o.customer_phone = x.customer_phone
                        and lower(coalesce(o.status, '')) <> 'abandoned'
                        and o.created_at >= x.created_at)
     and not public.whatsapp_opted_out(x.store_slug, x.customer_phone)
   order by x.created_at
   limit greatest(1, least(coalesce(p_limit, 50), 200))
$function$;

create or replace function public.review_asks_due(p_limit integer default 100, p_now timestamptz default now())
returns table (order_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $function$
  select o.id
    from public.store_message_settings s
    join public.store_wallets w on w.store_slug = s.store_slug
                               and w.balance_paise >= public.review_ask_price_paise()
    join public.stores st on st.slug = s.store_slug
    join public.orders o on o.store_slug = s.store_slug
   where s.review_ask_auto
     and s.review_ask_since is not null
     and extract(hour from p_now at time zone 'Asia/Kolkata') >= 11
     and extract(hour from p_now at time zone 'Asia/Kolkata') < 20
     and o.delivered_at is not null
     and o.delivered_at >= s.review_ask_since
     and o.delivered_at > p_now - interval '30 days'
     and (o.delivered_at at time zone 'Asia/Kolkata')::date + s.review_ask_days
         <= (p_now at time zone 'Asia/Kolkata')::date
     and (case when o.awb is not null then s.review_ask_couriers else s.review_ask_manual end)
     and public.review_ask_ok(o, st.config)
     and not public.store_plan_limited(st.config, p_now)
     and public.review_ask_fresh(o.id)
     and not public.whatsapp_opted_out(o.store_slug, o.customer_phone)
   order by o.delivered_at
   limit greatest(1, least(coalesce(p_limit, 100), 500))
$function$;

-- ---------------------------------------------------------------------------
-- 4. The CRM win records what the package cost
-- ---------------------------------------------------------------------------
create or replace function public.sales_win_from_payment(
  p_slug text, p_starts timestamptz, p_expires timestamptz, p_at timestamptz, p_credit boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_lead   record;
  v_p10    text;
  v_len    interval := coalesce(p_expires - p_starts, interval '0 days');
  v_yearly boolean := v_len > interval '200 days';
  v_at     timestamptz := coalesce(p_at, now());
  v_ref    uuid;
  v_credit uuid;
  v_basis  text;
  -- What the shop paid, from how long the paid term is (2026-12 packages:
  -- 3 months 3,999, 6 months 7,499, 12 months 14,999; a renewing 1,499 monthly).
  v_amount integer := case when v_len > interval '200 days' then 14999
                           when v_len > interval '120 days' then 7499
                           when v_len > interval '60 days' then 3999
                           else 1499 end;
  v_term   text := case when v_len > interval '200 days' then '12 months'
                        when v_len > interval '120 days' then '6 months'
                        when v_len > interval '60 days' then '3 months'
                        else 'monthly' end;
begin
  select l.id, l.won_proof, l.assigned_to, l.verify_status, l.verified_by into v_lead
    from public.sales_leads l where l.store_slug = p_slug order by l.created_at limit 1 for update;
  if not found then
    select right(regexp_replace(coalesce(nullif(s.config->>'ownerPhone', ''), s.config->>'whatsappNumber', ''), '[^0-9]', '', 'g'), 10)
      into v_p10 from public.stores s where s.slug = p_slug;
    if v_p10 is null or length(v_p10) <> 10 then
      return null;
    end if;
    select l.id, l.won_proof, l.assigned_to, l.verify_status, l.verified_by into v_lead from public.sales_leads l where l.phone = v_p10 for update;
    if not found then
      return null;
    end if;
  end if;
  if v_lead.won_proof = 'payment' then
    return v_lead.id;
  end if;

  update public.sales_leads l
     set stage = 'won', won_proof = 'payment', won_proof_at = v_at, won_proof_by = null,
         won_plan = case when v_yearly then 'yearly' else 'monthly' end,
         won_amount = v_amount,
         store_slug = coalesce(l.store_slug, p_slug), signed_up = true,
         next_action_at = null, next_action = null, lost_reason = null
   where l.id = v_lead.id;
  insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
  values (v_lead.id, null, 'system', 'payment_verified',
          case when v_term = 'monthly' then 'Paid the monthly PocketLink plan. Payment verified.'
               else 'Paid the ' || v_term || ' PocketLink package. Payment verified.' end);

  if p_credit then
    select r.staff_id into v_ref from public.sales_referrals r where r.store_slug = p_slug;
    if v_ref is not null and (v_lead.assigned_to is null or v_lead.assigned_to = v_ref) then
      v_credit := v_ref; v_basis := 'link';
      if v_lead.assigned_to is null then
        update public.sales_leads set assigned_to = v_ref where id = v_lead.id;
      end if;
    elsif v_lead.assigned_to is not null
          and exists (select 1 from public.sales_activities a where a.lead_id = v_lead.id and a.staff_id = v_lead.assigned_to
                       and a.kind in ('call', 'visit') and a.created_at <= v_at) then
      v_credit := v_lead.assigned_to; v_basis := 'worked';
    end if;
    if v_credit is not null then
      if not exists (select 1 from public.sales_activities a where a.lead_id = v_lead.id and a.kind = 'stage' and a.outcome = 'won') then
        insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
        values (v_lead.id, v_credit, 'stage', 'won',
                case when v_basis = 'link' then 'Credited: the shop signed up with your link and paid' else 'Credited: the shop paid after your calls or visits' end);
      end if;
      perform public.sales_incentive_add(v_lead.id, v_credit, case when v_yearly then 'yearly' else 'monthly' end, v_amount, v_basis, v_at);
    end if;
    if v_lead.verify_status = 'verified' and v_lead.verified_by is not null
       and exists (select 1 from public.sales_staff s where s.user_id = v_lead.verified_by and s.role = 'ads') then
      perform public.sales_incentive_add(v_lead.id, v_lead.verified_by, case when v_yearly then 'yearly' else 'monthly' end, v_amount, 'verified', v_at);
    end if;
  end if;
  return v_lead.id;
end;
$fn$;

commit;
