-- ===========================================================================
--  Admin runs people and money (part 1)  --  ROLLBACK
--
--  Puts back how the CRM worked before admin-people-money-forward.sql. Run it
--  only together with going back to the client build and the sales-staff
--  function before this change: the new screens call functions this drops.
--
--  What it does:
--    - drops the new functions (requests, Admin team, incentives in Admin,
--      open expenses) and the guard on sales_staff;
--    - sales_incentive_set, admin_note, payroll_check_lines and
--      admin_payroll_save_drafts, admin_payroll_approve go back to their earlier text;
--    - CRM managers may write the incentive rule again; the bills bucket's
--      policies are dropped (the bucket and its files stay).
--
--  What it keeps (nothing is lost; the old screens ignore them):
--    - sales_staff.department and team_lead;
--    - sales_requests and payroll_expenses with their rows. An approved
--      expense already on a salary stays on it; a new draft would no longer
--      add expenses.
--  Safe to run twice.
-- ===========================================================================

begin;

drop trigger if exists sales_staff_guard on public.sales_staff;
drop function if exists public.sales_staff_guard();
drop function if exists public.sales_request_person(text, text, text, text, text, uuid, date, text);
drop function if exists public.sales_request_advance(integer, integer, text);
drop function if exists public.sales_request_expense(text, integer, date, text, text);
drop function if exists public.sales_request_cancel(uuid);
drop function if exists public.admin_sales_team();
drop function if exists public.admin_sales_person_set(uuid, text, text, boolean, uuid, text);
drop function if exists public.admin_requests(boolean);
drop function if exists public.admin_request_decide(uuid, boolean, text, integer, integer);
drop function if exists public.admin_payroll_expenses_open();
drop function if exists public.admin_incentives();
drop function if exists public.admin_incentive_decide(uuid, uuid, text, text);
drop function if exists public.admin_incentive_rule_save(jsonb, text);

drop policy if exists sales_bills_add on storage.objects;
drop policy if exists sales_bills_view on storage.objects;

-- Settings as sales-crm-part5-forward.sql made them
drop policy if exists sales_settings_add on public.sales_settings;
create policy sales_settings_add on public.sales_settings
  for insert to authenticated with check (public.sales_is_manager() or (public.sales_is_ads() and key = 'ad_spend'));
drop policy if exists sales_settings_edit on public.sales_settings;
create policy sales_settings_edit on public.sales_settings
  for update to authenticated
  using (public.sales_is_manager() or (public.sales_is_ads() and key = 'ad_spend'))
  with check (public.sales_is_manager() or (public.sales_is_ads() and key = 'ad_spend'));

create or replace function public.sales_incentive_set(p_lead uuid, p_status text, p_note text default null, p_staff uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager can change incentives' using errcode = '42501';
  end if;
  if p_status not in ('earned', 'cancelled', 'paid', 'waiting') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  update public.sales_incentives
     set status = p_status,
         decided_at = case when p_status in ('earned', 'cancelled') then now() else decided_at end,
         paid_at = case when p_status = 'paid' then now() else null end,
         paid_by = case when p_status = 'paid' then auth.uid() else null end,
         note = coalesce(left(nullif(btrim(p_note), ''), 300), note)
   where lead_id = p_lead and (p_staff is null or staff_id = p_staff)
     and (p_status <> 'paid' or status = 'earned');
  if not found then
    raise exception 'incentive not found, or not earned yet' using errcode = 'P0002';
  end if;
end;
$fn$;

create or replace function public.admin_note(p_need text, p_action text, p_kind text, p_target text, p_after jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require(p_need);
  if p_action not in ('refund', 'password', 'reset_2step', 'person_added', 'purge_photos', 'crm_person_deleted') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'purge_photos' and p_need is distinct from 'delete' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'crm_person_deleted' and p_need is distinct from 'people' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  perform public.admin_log(p_action, p_kind, p_target, null, p_after, p_reason);
end;
$fn$;

create or replace function public.payroll_check_lines(p_lines jsonb, p_manual_ok boolean)
returns void
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  l jsonb;
  k text;
  a integer;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 40 then
    raise exception 'bad salary lines' using errcode = '22023';
  end if;
  for l in select x from jsonb_array_elements(p_lines) x loop
    if jsonb_typeof(l) <> 'object' then
      raise exception 'bad salary line' using errcode = '22023';
    end if;
    k := coalesce(l->>'kind', '');
    if k not in ('base', 'incentive', 'travel', 'advance', 'tax') and not (p_manual_ok and k in ('bonus', 'deduction')) then
      raise exception 'a salary line of an unknown kind' using errcode = '22023';
    end if;
    if jsonb_typeof(l->'amount') <> 'number' or (l->>'amount') !~ '^-?[0-9]{1,7}$' then
      raise exception 'a salary line amount must be whole rupees' using errcode = '22023';
    end if;
    a := (l->>'amount')::integer;
    if (k in ('base', 'incentive', 'travel', 'bonus') and a < 0) or (k in ('advance', 'tax', 'deduction') and a > 0) then
      raise exception 'a salary line has the wrong sign' using errcode = '22023';
    end if;
    if length(coalesce(l->>'label', '')) > 60 or length(coalesce(l->>'how', '')) > 300 or length(coalesce(l->>'by', '')) > 80 then
      raise exception 'a salary line text is too long' using errcode = '22023';
    end if;
    if k = 'advance' and coalesce(l->>'advance_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'an advance line needs its advance' using errcode = '22023';
    end if;
  end loop;
end;
$fn$;

create or replace function public.admin_payroll_save_drafts(p_month date, p_slips jsonb, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_from    date := date_trunc('month', p_month)::date;
  v_set     jsonb := public.payroll_settings_get();
  v_lock    date := public.payroll_lock_on(p_month);
  r         jsonb;
  l         jsonb;
  v_user    uuid;
  p         record;
  st        record;
  v_old     record;
  v_lines   jsonb;
  v_keys    jsonb;
  v_inc     jsonb;
  v_inc_n   integer;
  v_inc_sum integer;
  v_left    integer;
  v_e       integer;
  v_d       integer;
  v_saved   integer := 0;
  v_total   integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  perform public.admin_require('salary');
  if p_month is null then
    raise exception 'pick a month' using errcode = '22023';
  end if;
  if public.sales_today() <= v_lock then
    raise exception 'This month locks on %. Drafts can be saved after that.', to_char(v_lock, 'FMDD Mon') using errcode = 'P0001';
  end if;
  if p_slips is null or jsonb_typeof(p_slips) <> 'array' or jsonb_array_length(p_slips) = 0 or jsonb_array_length(p_slips) > 200 then
    raise exception 'nothing to save' using errcode = '22023';
  end if;
  for r in select x from jsonb_array_elements(p_slips) x loop
    if coalesce(r->>'user_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'bad person' using errcode = '22023';
    end if;
    v_user := (r->>'user_id')::uuid;
    select * into st from public.sales_staff s where s.user_id = v_user;
    if not found then
      raise exception 'one person is not on the sales team' using errcode = 'P0002';
    end if;
    select * into p from public.payroll_people pp where pp.user_id = v_user and pp.active;
    if not found then
      raise exception 'No salary is set for %. Add it in Salary setup.', st.name using errcode = 'P0001';
    end if;
    select * into v_old from public.payroll_slips s where s.user_id = v_user and s.month = v_from;
    if found and v_old.status <> 'draft' then
      v_skipped := v_skipped || to_jsonb(st.name);
      continue;
    end if;

    v_lines := r->'lines';
    perform public.payroll_check_lines(v_lines, false);
    if (select count(*) from jsonb_array_elements(v_lines) x where x->>'kind' = 'base') <> 1 then
      raise exception 'one base pay line is needed for %', st.name using errcode = '22023';
    end if;
    if (select (x->>'amount')::integer from jsonb_array_elements(v_lines) x where x->>'kind' = 'base') > p.base_monthly then
      raise exception 'Base pay for % is more than the monthly salary.', st.name using errcode = '22023';
    end if;
    if coalesce((select sum(-(x->>'amount')::integer) from jsonb_array_elements(v_lines) x where x->>'kind' = 'tax'), 0)
       <> public.payroll_tax(p.prof_tax, v_from) then
      raise exception 'Professional Tax for % does not match Salary setup.', st.name using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(v_lines) x where x->>'kind' = 'travel' and (x->>'amount')::integer > 0)
       and (st.role <> 'field'
            or (select sum((x->>'amount')::integer) from jsonb_array_elements(v_lines) x where x->>'kind' = 'travel')
               > (v_set->>'travel_cap')::numeric * 31) then
      raise exception 'Travel for % is not allowed or is above the daily limit.', st.name using errcode = '22023';
    end if;

    -- Incentives: rebuilt here from the CRM, never taken from the browser.
    v_keys := coalesce(r->'incentive_keys', '[]'::jsonb);
    if jsonb_typeof(v_keys) <> 'array' then
      raise exception 'bad incentives' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('lead_id', i.lead_id, 'staff_id', i.staff_id, 'shop', coalesce(ld.shop_name, 'A shop'),
             'plan', i.plan, 'amount', i.incentive, 'won_at', i.won_at, 'due_at', i.due_at, 'decided_at', i.decided_at) order by i.decided_at), '[]'::jsonb),
           count(*), coalesce(sum(i.incentive), 0)
      into v_inc, v_inc_n, v_inc_sum
      from public.sales_incentives i left join public.sales_leads ld on ld.id = i.lead_id
     where i.staff_id = v_user and i.status = 'earned'
       and exists (select 1 from jsonb_array_elements(v_keys) k where k->>'lead_id' = i.lead_id::text)
       and not public.payroll_incentive_taken(i.lead_id, i.staff_id);
    if v_inc_n <> jsonb_array_length(v_keys)
       or v_inc_sum <> coalesce((select sum((x->>'amount')::integer) from jsonb_array_elements(v_lines) x where x->>'kind' = 'incentive'), 0) then
      raise exception 'Incentives for % changed since the page loaded. Reload and make the drafts again.', st.name using errcode = 'P0001';
    end if;

    for l in select x from jsonb_array_elements(v_lines) x where x->>'kind' = 'advance' loop
      select a.amount - public.payroll_advance_taken(a.id) into v_left
        from public.payroll_advances a where a.id = (l->>'advance_id')::uuid and a.user_id = v_user;
      if v_left is null or -(l->>'amount')::integer > v_left then
        raise exception 'An advance line for % is more than what is left of that advance.', st.name using errcode = 'P0001';
      end if;
    end loop;

    -- A bonus or deduction added to the old draft stays.
    if v_old.id is not null then
      v_lines := v_lines || coalesce((select jsonb_agg(x) from jsonb_array_elements(v_old.lines) x where x->>'kind' in ('bonus', 'deduction')), '[]'::jsonb);
    end if;
    select t.earnings, t.deductions into v_e, v_d from public.payroll_totals(v_lines) t;
    if v_e - v_d < 0 then
      raise exception 'Pay for % would be below zero.', st.name using errcode = 'P0001';
    end if;

    insert into public.payroll_slips (user_id, month, name, role, status, base_monthly, days, lines, incentives, earnings, deductions, net, made_at, made_by)
    values (v_user, v_from, st.name, st.role, 'draft', p.base_monthly, coalesce(r->'days', '{}'::jsonb), v_lines, v_inc, v_e, v_d, v_e - v_d, now(), auth.uid())
    on conflict (user_id, month) do update
       set name = excluded.name, role = excluded.role, base_monthly = excluded.base_monthly, days = excluded.days,
           lines = excluded.lines, incentives = excluded.incentives, earnings = excluded.earnings,
           deductions = excluded.deductions, net = excluded.net, made_at = now(), made_by = auth.uid()
     where public.payroll_slips.status = 'draft';
    v_saved := v_saved + 1;
    v_total := v_total + (v_e - v_d);
  end loop;
  perform public.admin_log('salary_drafts', 'salary', to_char(v_from, 'YYYY-MM'), null,
    jsonb_build_object('saved', v_saved, 'total', v_total, 'skipped', v_skipped), p_reason);
  return jsonb_build_object('saved', v_saved, 'total', v_total, 'skipped', v_skipped);
end;
$fn$;

create or replace function public.admin_payroll_approve(p_month date, p_ids uuid[], p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_from date := date_trunc('month', p_month)::date;
  s      record;
  l      jsonb;
  v_left integer;
  n      integer := 0;
  v_sum  integer := 0;
begin
  perform public.admin_require('salary_approve');
  for s in select * from public.payroll_slips x
            where x.month = v_from and x.status = 'draft' and (p_ids is null or x.id = any(p_ids))
            order by x.name for update loop
    if exists (select 1 from jsonb_array_elements(s.incentives) k
                where not exists (select 1 from public.sales_incentives i
                                   where i.lead_id::text = k->>'lead_id' and i.staff_id::text = k->>'staff_id' and i.status = 'earned')
                   or public.payroll_incentive_taken((k->>'lead_id')::uuid, (k->>'staff_id')::uuid)) then
      raise exception 'An incentive in the salary of % changed in the CRM. Make the drafts again.', s.name using errcode = 'P0001';
    end if;
    for l in select x from jsonb_array_elements(s.lines) x where x->>'kind' = 'advance' loop
      select a.amount - public.payroll_advance_taken(a.id) into v_left from public.payroll_advances a where a.id = (l->>'advance_id')::uuid;
      if v_left is null or -(l->>'amount')::integer > v_left then
        raise exception 'An advance in the salary of % changed. Make the drafts again.', s.name using errcode = 'P0001';
      end if;
    end loop;
    update public.payroll_slips set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = s.id;
    n := n + 1;
    v_sum := v_sum + s.net;
  end loop;
  if n = 0 then
    raise exception 'Nothing waiting for approval.' using errcode = 'P0001';
  end if;
  perform public.admin_log('salary_approved', 'salary', to_char(v_from, 'YYYY-MM'), null, jsonb_build_object('count', n, 'total', v_sum), p_reason);
  return n;
end;
$fn$;

drop function if exists public.payroll_expense_taken(uuid);

revoke all on function public.payroll_check_lines(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.admin_payroll_save_drafts(date, jsonb, text) from public, anon;
grant execute on function public.admin_payroll_save_drafts(date, jsonb, text) to authenticated;
revoke all on function public.admin_payroll_approve(date, uuid[], text) from public, anon;
grant execute on function public.admin_payroll_approve(date, uuid[], text) to authenticated;
revoke all on function public.admin_note(text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.admin_note(text, text, text, text, jsonb, text) to authenticated;

commit;
