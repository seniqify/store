-- ===========================================================================
--  Sales CRM: leave v2 and salary rules  --  ROLLBACK
--
--  Puts back how leave, attendance marks and the salary inputs worked before
--  crm-leave-salary-forward.sql. Run it only together with going back to the
--  client build before this change: the new screens call functions this drops.
--
--  What it does:
--    - drops sales_leave_ask / _decide / _cancel, sales_day_set,
--      admin_payroll_left_save, sales_leave_book, sales_month_closed;
--    - the app may write sales_leave and sales_attendance directly again
--      (the old policies come back);
--    - payroll_settings_get, payroll_settings_clean and admin_payroll_inputs go
--      back to salary-forward.sql's text; the three new rules are removed.
--
--  What it keeps (harmless to the old screens, and nothing is lost):
--    - sales_leave's new columns: half-day requests read as a full day again,
--      cancelled requests show as "Not approved"; reasons and notes stay;
--    - sales_day_changes (the log of days changed by hand);
--    - payroll_people.left_on (the old screens ignore it).
--  Safe to run twice.
-- ===========================================================================

begin;

drop function if exists public.sales_leave_ask(date, date, text, text);
drop function if exists public.sales_leave_decide(uuid, boolean, text);
drop function if exists public.sales_leave_cancel(uuid, text);
drop function if exists public.sales_day_set(uuid, date, text, text);
drop function if exists public.admin_payroll_left_save(uuid, date, text);
drop function if exists public.sales_leave_book(uuid);
drop function if exists public.sales_month_closed(uuid, date, date);

-- Leave: the old direct writes
grant select, insert, update on public.sales_leave to authenticated;
drop policy if exists sales_leave_ask on public.sales_leave;
create policy sales_leave_ask on public.sales_leave
  for insert to authenticated
  with check (public.sales_is_staff() and staff_id = auth.uid() and status = 'pending');
drop policy if exists sales_leave_decide on public.sales_leave;
create policy sales_leave_decide on public.sales_leave
  for update to authenticated
  using (public.sales_is_manager())
  with check (public.sales_is_manager());

-- Attendance: the old marks by hand
grant select, insert, update on public.sales_attendance to authenticated;
drop policy if exists sales_attendance_manage on public.sales_attendance;
create policy sales_attendance_manage on public.sales_attendance
  for update to authenticated
  using (public.sales_is_manager())
  with check (public.sales_is_manager());
drop policy if exists sales_attendance_mark on public.sales_attendance;
create policy sales_attendance_mark on public.sales_attendance
  for insert to authenticated
  with check (public.sales_is_manager());

-- The rules and the month inputs as salary-forward.sql made them
update public.payroll_settings set value = value - 'leave_back_days' - 'half_day_leave' - 'off_comp' where id;

create or replace function public.payroll_settings_get()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
    'pay_day', 6, 'sunday_before', true, 'lock_day', 2, 'day_rate', 'month_days',
    'paid_leave', 1, 'leave_carry_max', 6, 'late_cut', false, 'nowork_paid_until', '2026-12-31',
    'travel_per_km', 3, 'travel_cap', 150, 'road_factor', 1.3, 'travel_visit_days_only', true,
    'company_name', '', 'company_address', '', 'whatsapp_on', true)
  || coalesce((select s.value from public.payroll_settings s where s.id), '{}'::jsonb)
$fn$;

create or replace function public.payroll_settings_clean(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  v jsonb := '{}'::jsonb;
  k text;
  n numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'bad rules' using errcode = '22023';
  end if;
  foreach k in array array['pay_day', 'lock_day', 'paid_leave', 'leave_carry_max', 'travel_per_km', 'travel_cap', 'road_factor'] loop
    if p ? k then
      if jsonb_typeof(p->k) <> 'number' then
        raise exception '% must be a number', k using errcode = '22023';
      end if;
      n := (p->>k)::numeric;
      if (k = 'pay_day' and (n < 1 or n > 28 or n <> trunc(n)))
         or (k = 'lock_day' and (n < 1 or n > 10 or n <> trunc(n)))
         or (k = 'paid_leave' and (n < 0 or n > 5 or n <> trunc(n)))
         or (k = 'leave_carry_max' and (n < 0 or n > 30 or n <> trunc(n)))
         or (k = 'travel_per_km' and (n < 0 or n > 50))
         or (k = 'travel_cap' and (n < 0 or n > 5000 or n <> trunc(n)))
         or (k = 'road_factor' and (n < 1 or n > 2)) then
        raise exception '% is out of range', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, case when k in ('travel_per_km', 'road_factor') then to_jsonb(n) else to_jsonb(trunc(n)::integer) end);
    end if;
  end loop;
  foreach k in array array['sunday_before', 'late_cut', 'travel_visit_days_only', 'whatsapp_on'] loop
    if p ? k then
      if jsonb_typeof(p->k) <> 'boolean' then
        raise exception '% must be on or off', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, p->k);
    end if;
  end loop;
  if p ? 'day_rate' then
    if coalesce(p->>'day_rate', '') not in ('month_days', '30', 'working') then
      raise exception 'day_rate is not one of the choices' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('day_rate', p->>'day_rate');
  end if;
  if p ? 'nowork_paid_until' then
    if jsonb_typeof(p->'nowork_paid_until') = 'null' then
      v := v || jsonb_build_object('nowork_paid_until', null);
    elsif coalesce(p->>'nowork_paid_until', '') ~ '^\d{4}-\d{2}-\d{2}$' then
      perform (p->>'nowork_paid_until')::date;
      v := v || jsonb_build_object('nowork_paid_until', p->>'nowork_paid_until');
    else
      raise exception 'the trial end must be a date' using errcode = '22023';
    end if;
  end if;
  if p ? 'company_name' then
    if jsonb_typeof(p->'company_name') <> 'string' or length(p->>'company_name') > 120 then
      raise exception 'company name: up to 120 letters' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('company_name', btrim(p->>'company_name'));
  end if;
  if p ? 'company_address' then
    if jsonb_typeof(p->'company_address') <> 'string' or length(p->>'company_address') > 200 then
      raise exception 'company address: up to 200 letters' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('company_address', btrim(p->>'company_address'));
  end if;
  return v;
end;
$fn$;

create or replace function public.admin_payroll_inputs(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to   date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_set  jsonb;
  v_lock date;
  v_today date := public.sales_today();
begin
  perform public.admin_require('salary');
  if p_month is null or v_from < date '2024-01-01' or v_from > v_today + 31 then
    raise exception 'pick a month' using errcode = '22023';
  end if;
  v_set := public.payroll_settings_get();
  v_lock := public.payroll_lock_on(v_from);
  return jsonb_build_object(
    'month', v_from, 'from', v_from, 'to', v_to, 'today', v_today, 'lock_on', v_lock, 'locked', v_today > v_lock,
    'settings', v_set,
    'work_rules', coalesce((select s.value from public.sales_settings s where s.key = 'work'), '{}'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.name, 'role', s.role, 'shift_start', s.shift_start,
               'shift_end', s.shift_end, 'weekly_off', s.weekly_off, 'active', s.active, 'created_at', s.created_at,
               'has_phone', s.phone is not null) order by s.name)
        from public.sales_staff s
       where s.active
          or exists (select 1 from public.payroll_people p where p.user_id = s.user_id and p.active)
          or exists (select 1 from public.payroll_slips x where x.user_id = s.user_id and x.month = v_from)), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(to_jsonb(p) - 'updated_by') from public.payroll_people p), '[]'::jsonb),
    'attendance', coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', a.staff_id, 'day', a.day, 'first_seen_at', a.first_seen_at,
               'last_seen_at', a.last_seen_at, 'day_start_at', a.day_start_at, 'day_end_at', a.day_end_at,
               'status_override', a.status_override, 'start_lat', a.start_lat, 'start_lng', a.start_lng,
               'end_lat', a.end_lat, 'end_lng', a.end_lng))
        from public.sales_attendance a where a.day between v_from and v_to), '[]'::jsonb),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', h.day, 'name', h.name) order by h.day)
                            from public.sales_holidays h where h.day between v_from and v_to), '[]'::jsonb),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('staff_id', l.staff_id, 'from_day', l.from_day, 'to_day', l.to_day, 'status', l.status))
                          from public.sales_leave l where l.status = 'approved' and l.from_day <= v_to and l.to_day >= v_from), '[]'::jsonb),
    'works', case when v_from > v_today then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', w.staff_id, 'day', w.day, 'level', w.level, 'active_min', w.active_min))
        from public.sales_work_rows(null, v_from, least(v_to, v_today)) w), '[]'::jsonb) end,
    'visits', coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', v.staff_id, 'at', v.created_at, 'lat', v.lat, 'lng', v.lng) order by v.created_at)
        from public.sales_activities v
       where v.kind = 'visit' and v.lat is not null and v.lng is not null and v.review is distinct from 'rejected'
         and v.created_at >= (v_from::timestamp at time zone 'Asia/Kolkata')
         and v.created_at <  ((v_to + 1)::timestamp at time zone 'Asia/Kolkata')), '[]'::jsonb),
    'incentives', coalesce((
      select jsonb_agg(jsonb_build_object('lead_id', i.lead_id, 'staff_id', i.staff_id, 'shop', coalesce(ld.shop_name, 'A shop'),
               'plan', i.plan, 'amount', i.incentive, 'won_at', i.won_at, 'due_at', i.due_at, 'decided_at', i.decided_at,
               'status', i.status) order by i.decided_at)
        from public.sales_incentives i left join public.sales_leads ld on ld.id = i.lead_id
       where (i.status = 'earned' and not public.payroll_incentive_taken(i.lead_id, i.staff_id))
          or (i.status = 'cancelled' and i.decided_at >= (v_from::timestamp at time zone 'Asia/Kolkata')
              and i.decided_at < ((v_lock + 1)::timestamp at time zone 'Asia/Kolkata'))), '[]'::jsonb),
    'advances', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'amount', a.amount, 'given_on', a.given_on,
               'per_month', a.per_month, 'note', a.note, 'left', a.amount - public.payroll_advance_taken(a.id)) order by a.given_on)
        from public.payroll_advances a), '[]'::jsonb),
    'leave_left', coalesce((
      select jsonb_object_agg(x.user_id, x.days->'leave_left')
        from (select distinct on (s.user_id) s.user_id, s.days from public.payroll_slips s
               where s.month < v_from and s.status in ('approved', 'paid') order by s.user_id, s.month desc) x), '{}'::jsonb),
    'slips', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object(
                         'approved_by_name', (select t.name from public.admin_team t where t.user_id = x.approved_by),
                         'paid_by_name', (select t.name from public.admin_team t where t.user_id = x.paid_by)) order by x.name)
                         from public.payroll_slips x where x.month = v_from), '[]'::jsonb),
    'past', coalesce((
      select jsonb_agg(jsonb_build_object('month', m.month, 'people', m.n, 'net', m.net, 'paid', m.paid, 'approved', m.approved, 'paid_on', m.paid_on) order by m.month desc)
        from (select s.month, count(*) as n, sum(s.net) as net, count(*) filter (where s.status = 'paid') as paid,
                     count(*) filter (where s.status <> 'draft') as approved, max(s.paid_on) as paid_on
                from public.payroll_slips s where s.month <> v_from group by s.month order by s.month desc limit 12) m), '[]'::jsonb)
  );
end;
$fn$;

revoke all on function public.payroll_settings_get() from public, anon, authenticated;
revoke all on function public.payroll_settings_clean(jsonb) from public, anon, authenticated;
revoke all on function public.admin_payroll_inputs(date) from public, anon;
grant execute on function public.admin_payroll_inputs(date) to authenticated;

commit;
