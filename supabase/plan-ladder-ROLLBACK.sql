-- ===========================================================================
--  Plan ladder + packages (2026-12)  --  ROLLBACK (puts the three functions back word for word; drops what was added)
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

drop trigger if exists orders_plan_paused_guard on public.orders;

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
     and public.review_ask_fresh(o.id)
     and not public.whatsapp_opted_out(o.store_slug, o.customer_phone)
   order by o.delivered_at
   limit greatest(1, least(coalesce(p_limit, 100), 500))
$function$;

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
  v_yearly boolean := coalesce(p_expires - p_starts > interval '200 days', false);
  v_at     timestamptz := coalesce(p_at, now());
  v_ref    uuid;
  v_credit uuid;
  v_basis  text;
  v_amount integer := case when coalesce(p_expires - p_starts > interval '200 days', false) then 14999 else 1499 end;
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
          case when v_yearly then 'Paid the yearly PocketLink plan. Payment verified.' else 'Paid the monthly PocketLink plan. Payment verified.' end);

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

drop function if exists public.orders_plan_paused_guard();
drop function if exists public.store_plan_limited(jsonb, timestamptz);
drop function if exists public.store_plan_paused(jsonb, timestamptz);

commit;
