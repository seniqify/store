-- ===========================================================================
--  Shops that pay before they sign up  --  FORWARD (founder, 2026-12-19)
--
--  SK95 paid Rs 7,499 at 2:45 pm and created its shop at 2:51 pm. The CRM only
--  noticed payments from shops that already existed, so it said "no payment
--  seen", and the invoice (saved before the shop existed) had no shop name.
--
--   1. sales_capture_signup: a new shop with a server-recorded plan payment
--      from the same phone (pl_invoices, no shop yet) becomes a payment win, and
--      the invoice is linked to the shop and issued with its name.
--   2. pl_invoice_record: a plan paid before the shop exists waits for it.
--   3. pl_invoices_issue_unclaimed: issues those after a day if no shop came
--      (site-meta-style schedule: signup-paid-first-schedule.sql).
--
--  Stops without changing anything if either function differs from what main
--  has. Safe to run again. Undo: signup-paid-first-ROLLBACK.sql
-- ===========================================================================
begin;

do $pre$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = to_regprocedure('public.sales_capture_signup()')) not in ('3ea805609425a7c36e84b8e808bbfb77', '2c6d158e4272a33d0ec8d157f5cb48cb') then
    raise exception 'sales_capture_signup is not the expected version';
  end if;
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = to_regprocedure('public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text)')) not in ('375098cff17a43dd8ea911432a1cdee6', '6fc37d38c43aefe66d9e4db2ca78bf28') then
    raise exception 'pl_invoice_record is not the expected version';
  end if;
end $pre$;

create or replace function public.sales_capture_signup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_p10   text;
  v_id    uuid;
  v_new   boolean;
  v_pick  uuid;
  v_city  text;
  v_code  text;
  v_ref   uuid;
  v_refnm text;
  v_owner uuid;
  v_busy  boolean;
  v_inv   record;
begin
  begin
    v_p10 := right(regexp_replace(coalesce(nullif(new.config->>'ownerPhone', ''), new.config->>'whatsappNumber', ''), '[^0-9]', '', 'g'), 10);
    v_code := upper(btrim(coalesce(new.config->>'salesRef', '')));
    if v_code ~ '^[A-Z0-9]{4,10}$' then
      select s.user_id, s.name into v_ref, v_refnm from public.sales_staff s where s.ref_code = v_code and s.active;
      if v_ref is not null then
        insert into public.sales_referrals (store_slug, staff_id, code) values (new.slug, v_ref, v_code)
        on conflict (store_slug) do nothing;
      end if;
    end if;
    if length(v_p10) <> 10 or v_p10 !~ '^[6-9]' or v_p10 = '9000000000' then
      return new;
    end if;
    v_city := left(nullif(btrim(new.config->>'city'), ''), 80);

    insert into public.sales_leads (shop_name, phone, business_type, city, source, source_detail, signed_up, store_slug)
    values (left(coalesce(nullif(btrim(new.config->>'businessName'), ''), new.slug), 120), v_p10,
            left(nullif(btrim(new.config->>'businessType'), ''), 60), v_city,
            'signup', case when v_ref is not null then left('Signed up with the link of ' || v_refnm, 200) else 'Signed up on PocketLink' end,
            true, new.slug)
    on conflict (phone) do update
       set signed_up     = true,
           stage         = case when sales_leads.stage = 'lost' then 'interested' else sales_leads.stage end,
           store_slug    = coalesce(sales_leads.store_slug, excluded.store_slug),
           shop_name     = case when sales_leads.source = 'pending_signup' and sales_leads.shop_name = 'Sign-up not finished'
                                then excluded.shop_name else sales_leads.shop_name end,
           city          = coalesce(sales_leads.city, excluded.city),
           business_type = coalesce(sales_leads.business_type, excluded.business_type)
    returning id, (xmax = 0), assigned_to into v_id, v_new, v_owner;

    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (v_id, null, 'system', 'signed_up',
            case when v_ref is not null then left('Signed up on PocketLink with the link of ' || v_refnm, 2000) else 'Signed up on PocketLink' end);

    if v_ref is not null then
      v_busy := v_owner is not null and v_owner <> v_ref and exists (
        select 1 from public.sales_activities a
         where a.lead_id = v_id and a.staff_id = v_owner and a.kind in ('call', 'visit') and a.created_at > now() - interval '14 days');
      if not v_busy and v_owner is distinct from v_ref then
        update public.sales_leads set assigned_to = v_ref where id = v_id;
        insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
        values (v_id, null, 'assign', v_ref::text, 'Given to the person whose link the shop used');
      elsif v_busy then
        insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
        values (v_id, null, 'system', 'link_conflict',
                left('Used the link of ' || v_refnm || ', but the lead stays with its owner, who worked it in the last 14 days', 2000));
      end if;
    elsif v_new then
      v_pick := public.sales_pick_owner(v_city);
      if v_pick is not null then
        update public.sales_leads set assigned_to = v_pick where id = v_id and assigned_to is null;
        insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
        values (v_id, null, 'assign', v_pick::text, 'Given out by the auto-assign rules');
      end if;
    end if;
  exception when others then
    raise warning 'sales_capture_signup skipped: %', sqlerrm;
  end;

  -- A shop that paid BEFORE it existed (the usual path from an ad or a sales
  -- visit). The proof is the payment PocketLink's server recorded from Razorpay
  -- with the same phone and no shop yet; its term comes from that record, never
  -- from what the browser wrote into the shop. Its invoice gets the shop's name.
  -- Never blocks a sign-up. (2026-12-19: SK95 paid at 2:45 pm, signed up at 2:51
  -- pm, and the CRM said "no payment seen".)
  begin
    if length(coalesce(v_p10, '')) = 10 then
      select i.id, i.paid_at, i.period_from, i.period_to, i.status into v_inv
        from public.pl_invoices i
       where i.kind = 'plan' and i.store_slug is null and i.buyer_phone = v_p10
         and i.paid_at > now() - interval '30 days'
       order by i.paid_at desc
       limit 1
       for update;
      if found then
        update public.pl_invoices set store_slug = new.slug where id = v_inv.id;
        if v_inv.period_from is not null and v_inv.period_to is not null then
          perform public.sales_win_from_payment(new.slug, v_inv.period_from::timestamptz, v_inv.period_to::timestamptz, v_inv.paid_at, true);
        end if;
        if v_inv.status = 'waiting' then
          perform public.pl_invoice_issue(v_inv.id);
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'sales_capture_signup (paid first) skipped: %', sqlerrm;
  end;
  return new;
end;
$fn$;

create or replace function public.pl_invoice_record(
  p_payment_id text, p_account text, p_slug text, p_kind text, p_description text,
  p_amount_paise integer, p_paid_at timestamptz, p_method text, p_ref text,
  p_period_from date, p_period_to date, p_buyer_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id     uuid;
  v_status text;
  v_first  boolean;
  v_no     text;
begin
  if coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]+$' then
    raise exception 'pl_invoice_record: a Razorpay payment id is required' using errcode = '22023';
  end if;
  if p_kind not in ('plan', 'coins') or coalesce(p_amount_paise, 0) <= 0 then
    raise exception 'pl_invoice_record: bad kind or amount' using errcode = '22023';
  end if;
  select s.invoice_first_account into v_first from public.pl_seller s where s.id;
  v_status := case when p_account = 'pocketlink' or coalesce(v_first, false) then 'waiting' else 'skipped' end;

  insert into public.pl_invoices (payment_id, account, store_slug, buyer_phone, kind, description, period_from, period_to,
                                  amount_paise, paid_at, pay_method, ref, status)
  values (p_payment_id, coalesce(p_account, 'first'), nullif(p_slug, ''), nullif(right(regexp_replace(coalesce(p_buyer_phone, ''), '[^0-9]', '', 'g'), 10), ''),
          p_kind, left(p_description, 200), p_period_from, p_period_to, p_amount_paise, coalesce(p_paid_at, now()),
          left(p_method, 40), left(p_ref, 80), v_status)
  on conflict (payment_id) do nothing
  returning id into v_id;

  if v_id is null then
    select i.status, i.invoice_no into v_status, v_no from public.pl_invoices i where i.payment_id = p_payment_id;
    return jsonb_build_object('recorded', false, 'status', v_status, 'invoice_no', v_no);
  end if;
  -- A plan paid before the shop exists waits for it, so the invoice carries the
  -- shop's name (sales_capture_signup issues it; pl_invoices_issue_unclaimed
  -- after a day if no shop ever comes).
  if v_status = 'waiting' and not (p_kind = 'plan' and nullif(p_slug, '') is null) then
    v_no := public.pl_invoice_issue(v_id);
  end if;
  return jsonb_build_object('recorded', true, 'status', case when v_no is not null then 'issued' else v_status end, 'invoice_no', v_no);
end;
$fn$;

create or replace function public.pl_invoices_issue_unclaimed()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r   record;
  v_n integer := 0;
begin
  for r in select i.id from public.pl_invoices i
            where i.status = 'waiting' and i.kind = 'plan' and i.store_slug is null and i.paid_at < now() - interval '1 day'
            order by i.paid_at
  loop
    if public.pl_invoice_issue(r.id) is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$fn$;
revoke all on function public.pl_invoices_issue_unclaimed() from public, anon, authenticated;
grant execute on function public.pl_invoices_issue_unclaimed() to service_role;

commit;
