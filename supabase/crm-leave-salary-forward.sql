-- ===========================================================================
--  Sales CRM: leave v2 and salary rules  --  FORWARD
--
--  The founder (2026-12-03): "how can they apply for paid leave, how can they
--  ask for leave, how will it be approved, is something missing", then
--  "the salary gets updated as per their leaves, holidays, late or their
--  login time, check that as well". Mockup: claude.ai/artifact/CrfiZrxxxGYfnqzGVTRxjE
--
--    1. Leave: half days, a reason when the manager says no, cancelling (the
--       person while it waits or before it starts; a manager with a reason).
--       Only through checked functions (sales_leave_ask / _decide / _cancel);
--       the app can no longer write the table directly.
--    2. Rules (Admin > Salary setup): how many days back leave can be asked
--       (leave_back_days, 7), half-day leave on or off, and off_comp: real
--       work on a weekly off or a holiday gives a paid day off back.
--    3. A month whose salary is approved or paid is closed for that person:
--       no new leave there, no approving, no cancelling, no attendance change.
--    4. Attendance by hand (sales_day_set): a reason is needed and every change
--       is kept (sales_day_changes). "Leave" is no longer a hand mark. Nobody
--       changes their own day or decides their own leave.
--    5. payroll_people.left_on, the last working day (admin_payroll_left_save):
--       pay stops after it and the last month still gets its salary.
--    6. sales_leave_book(): everything paid leave needs, so the CRM and Admin
--       work out the same balance: rules, joining and leaving days, approved
--       payslips' leave left, approved leave, holidays, days worked off.
--    7. admin_payroll_inputs: leave halves and ids, the first real work of the
--       day (late is judged from it), and people who left this month.
--
--  Needs: sales-crm parts 1-6, salary-forward.sql, crm-profile-forward.sql.
--  Order: this -> crm-leave-salary-verify.sql. Undo: crm-leave-salary-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Leave: halves, notes, cancelled
-- ---------------------------------------------------------------------------
alter table public.sales_leave add column if not exists half text;
alter table public.sales_leave add column if not exists decide_note text;
alter table public.sales_leave add column if not exists cancelled_by uuid;
alter table public.sales_leave add column if not exists cancelled_at timestamptz;
alter table public.sales_leave add column if not exists cancel_note text;

alter table public.sales_leave drop constraint if exists sales_leave_status_check;
alter table public.sales_leave add constraint sales_leave_status_check
  check (status in ('pending', 'approved', 'rejected', 'cancelled'));
alter table public.sales_leave drop constraint if exists sales_leave_half_check;
alter table public.sales_leave add constraint sales_leave_half_check
  check (half is null or (half in ('first', 'second') and from_day = to_day));
alter table public.sales_leave drop constraint if exists sales_leave_notes_check;
alter table public.sales_leave add constraint sales_leave_notes_check
  check ((decide_note is null or length(decide_note) <= 300) and (cancel_note is null or length(cancel_note) <= 300));

-- The app reads leave; every change goes through the functions in section 4.
drop policy if exists sales_leave_ask on public.sales_leave;
drop policy if exists sales_leave_decide on public.sales_leave;
revoke insert, update, delete on public.sales_leave from authenticated;

-- ---------------------------------------------------------------------------
-- 2. Attendance by hand: kept with a reason
-- ---------------------------------------------------------------------------
create table if not exists public.sales_day_changes (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references public.sales_staff (user_id) on delete cascade,
  day        date not null,
  old_status text,
  new_status text,
  note       text not null check (length(note) between 3 and 300),
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index if not exists sales_day_changes_idx on public.sales_day_changes (staff_id, day);

alter table public.sales_day_changes enable row level security;
revoke all on public.sales_day_changes from public, anon, authenticated;
grant select on public.sales_day_changes to authenticated;

drop policy if exists sales_day_changes_read on public.sales_day_changes;
create policy sales_day_changes_read on public.sales_day_changes
  for select to authenticated
  using (public.sales_is_manager() or (public.sales_is_staff() and staff_id = auth.uid()));

-- Managers no longer write attendance rows directly (sales_day_set does).
drop policy if exists sales_attendance_manage on public.sales_attendance;
drop policy if exists sales_attendance_mark on public.sales_attendance;
revoke insert, update, delete on public.sales_attendance from authenticated;

-- ---------------------------------------------------------------------------
-- 3. Rules and the last working day
-- ---------------------------------------------------------------------------
alter table public.payroll_people add column if not exists left_on date;
alter table public.payroll_people drop constraint if exists payroll_people_left_check;
alter table public.payroll_people add constraint payroll_people_left_check check (left_on is null or left_on >= joined_on);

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
    'company_name', '', 'company_address', '', 'whatsapp_on', true,
    'leave_back_days', 7, 'half_day_leave', true, 'off_comp', true)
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
  foreach k in array array['pay_day', 'lock_day', 'paid_leave', 'leave_carry_max', 'travel_per_km', 'travel_cap', 'road_factor', 'leave_back_days'] loop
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
         or (k = 'road_factor' and (n < 1 or n > 2))
         or (k = 'leave_back_days' and (n < 0 or n > 31 or n <> trunc(n))) then
        raise exception '% is out of range', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, case when k in ('travel_per_km', 'road_factor') then to_jsonb(n) else to_jsonb(trunc(n)::integer) end);
    end if;
  end loop;
  foreach k in array array['sunday_before', 'late_cut', 'travel_visit_days_only', 'whatsapp_on', 'half_day_leave', 'off_comp'] loop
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

-- The first month in from..to whose salary is approved or paid for this person (null: none).
create or replace function public.sales_month_closed(p_user uuid, p_from date, p_to date)
returns date
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select min(s.month) from public.payroll_slips s
   where s.user_id = p_user and s.status in ('approved', 'paid')
     and s.month between date_trunc('month', p_from)::date and date_trunc('month', p_to)::date
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Leave: ask, decide, cancel
-- ---------------------------------------------------------------------------
create or replace function public.sales_leave_ask(p_from date, p_to date, p_half text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_me     uuid := auth.uid();
  v_set    jsonb := public.payroll_settings_get();
  v_today  date := public.sales_today();
  v_back   integer := coalesce((v_set->>'leave_back_days')::integer, 7);
  v_half   text := nullif(btrim(coalesce(p_half, '')), '');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_to     date := p_to;
  v_closed date;
  v_id     uuid;
begin
  if v_me is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_from is null then
    raise exception 'pick the first day' using errcode = '22023';
  end if;
  if v_half is not null then
    if v_half not in ('first', 'second') then
      raise exception 'pick the first or the second half' using errcode = '22023';
    end if;
    if coalesce((v_set->>'half_day_leave')::boolean, true) = false then
      raise exception 'half-day leave is switched off' using errcode = '22023';
    end if;
    v_to := p_from;
  end if;
  if v_to is null or v_to < p_from then
    raise exception 'the last day is before the first' using errcode = '22023';
  end if;
  if v_to - p_from > 60 then
    raise exception 'at most 61 days at a time' using errcode = '22023';
  end if;
  if p_from < v_today - v_back then
    raise exception 'leave can be asked at most % days back', v_back using errcode = '22023';
  end if;
  if v_to > v_today + 366 then
    raise exception 'at most a year ahead' using errcode = '22023';
  end if;
  if length(v_reason) < 3 then
    raise exception 'write a short reason' using errcode = '22023';
  end if;
  if length(v_reason) > 300 then
    raise exception 'the reason is too long (300 letters at most)' using errcode = '22023';
  end if;
  v_closed := public.sales_month_closed(v_me, p_from, v_to);
  if v_closed is not null then
    raise exception '% salary is already approved, so its days cannot change. Ask your manager.', to_char(v_closed, 'FMMonth')
      using errcode = '22023';
  end if;
  if exists (select 1 from public.sales_leave l
              where l.staff_id = v_me and l.status in ('pending', 'approved')
                and l.from_day <= v_to and l.to_day >= p_from
                and not (v_half is not null and l.half is not null and l.half <> v_half)) then
    raise exception 'you already asked for leave on these days' using errcode = '22023';
  end if;
  insert into public.sales_leave (staff_id, from_day, to_day, half, reason, status)
  values (v_me, p_from, v_to, v_half, v_reason, 'pending')
  returning id into v_id;
  return v_id;
end;
$fn$;

create or replace function public.sales_leave_decide(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        public.sales_leave%rowtype;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_closed date;
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager decides leave' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'approve or not' using errcode = '22023';
  end if;
  select * into r from public.sales_leave l where l.id = p_id for update;
  if not found then
    raise exception 'leave request not found' using errcode = 'P0002';
  end if;
  if r.staff_id = auth.uid() then
    raise exception 'nobody decides their own leave' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'this request was already %',
      case r.status when 'approved' then 'approved' when 'rejected' then 'not approved' else 'cancelled' end
      using errcode = '22023';
  end if;
  if not p_approve and length(coalesce(v_note, '')) < 3 then
    raise exception 'write why, the person sees it' using errcode = '22023';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'the note is too long (300 letters at most)' using errcode = '22023';
  end if;
  if p_approve then
    v_closed := public.sales_month_closed(r.staff_id, r.from_day, r.to_day);
    if v_closed is not null then
      raise exception '% salary is already approved, so its days cannot change.', to_char(v_closed, 'FMMonth')
        using errcode = '22023';
    end if;
  end if;
  update public.sales_leave
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decide_note = v_note
   where id = p_id;
end;
$fn$;

create or replace function public.sales_leave_cancel(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        public.sales_leave%rowtype;
  v_me     uuid := auth.uid();
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_closed date;
begin
  if v_me is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  select * into r from public.sales_leave l where l.id = p_id for update;
  if not found then
    raise exception 'leave request not found' using errcode = 'P0002';
  end if;
  if r.status not in ('pending', 'approved') then
    raise exception 'this request is already closed' using errcode = '22023';
  end if;
  if r.staff_id = v_me then
    if r.status = 'approved' and r.from_day <= public.sales_today() then
      raise exception 'this leave has started; ask your manager to change it' using errcode = '42501';
    end if;
  elsif public.sales_is_manager() then
    if r.status = 'approved' and length(coalesce(v_note, '')) < 3 then
      raise exception 'write why, the person sees it' using errcode = '22023';
    end if;
  else
    raise exception 'only the person or a manager can cancel this' using errcode = '42501';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'the note is too long (300 letters at most)' using errcode = '22023';
  end if;
  if r.status = 'approved' then
    v_closed := public.sales_month_closed(r.staff_id, r.from_day, r.to_day);
    if v_closed is not null then
      raise exception '% salary is already approved, so its days cannot change.', to_char(v_closed, 'FMMonth')
        using errcode = '22023';
    end if;
  end if;
  update public.sales_leave
     set status = 'cancelled', cancelled_by = v_me, cancelled_at = now(), cancel_note = v_note
   where id = p_id;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. A day changed by hand: a manager, never their own, with a reason, kept
-- ---------------------------------------------------------------------------
create or replace function public.sales_day_set(p_staff uuid, p_day date, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_note   text := btrim(coalesce(p_note, ''));
  v_old    text;
  v_closed date;
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager changes a day' using errcode = '42501';
  end if;
  if p_staff is null or p_staff = auth.uid() then
    raise exception 'nobody changes their own day' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sales_staff s where s.user_id = p_staff) then
    raise exception 'not on the sales team' using errcode = 'P0002';
  end if;
  if p_day is null or p_day > public.sales_today() then
    raise exception 'pick a day that has come' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('present', 'late', 'half', 'absent') then
    raise exception 'pick present, late, half day or absent' using errcode = '22023';
  end if;
  if length(v_note) < 3 then
    raise exception 'write why (it is kept)' using errcode = '22023';
  end if;
  if length(v_note) > 300 then
    raise exception 'the reason is too long (300 letters at most)' using errcode = '22023';
  end if;
  v_closed := public.sales_month_closed(p_staff, p_day, p_day);
  if v_closed is not null then
    raise exception '% salary is already approved, so its days cannot change.', to_char(v_closed, 'FMMonth')
      using errcode = '22023';
  end if;
  select a.status_override into v_old from public.sales_attendance a where a.staff_id = p_staff and a.day = p_day;
  if p_status is null and v_old is null then
    raise exception 'this day has no mark by hand' using errcode = '22023';
  end if;
  insert into public.sales_attendance (staff_id, day, status_override, note)
  values (p_staff, p_day, p_status, v_note)
  on conflict (staff_id, day) do update set status_override = excluded.status_override, note = excluded.note;
  insert into public.sales_day_changes (staff_id, day, old_status, new_status, note, changed_by)
  values (p_staff, p_day, v_old, p_status, v_note, auth.uid());
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. The last working day (Owner, logged)
-- ---------------------------------------------------------------------------
create or replace function public.admin_payroll_left_save(p_user uuid, p_left date, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  pp     public.payroll_people%rowtype;
  v_name text;
begin
  perform public.admin_require('salary_approve');
  select * into pp from public.payroll_people x where x.user_id = p_user;
  if not found then
    raise exception 'set their salary first' using errcode = 'P0002';
  end if;
  select s.name into v_name from public.sales_staff s where s.user_id = p_user;
  if p_left is not null and (p_left < pp.joined_on or p_left > public.sales_today() + 92) then
    raise exception 'the last working day must be on or after joining, and within 3 months' using errcode = '22023';
  end if;
  if p_left is not null and exists (select 1 from public.payroll_slips s
                                      where s.user_id = p_user and s.status in ('approved', 'paid')
                                        and s.month > date_trunc('month', p_left)::date) then
    raise exception 'a salary after that day is already approved' using errcode = '22023';
  end if;
  update public.payroll_people set left_on = p_left, updated_at = now(), updated_by = auth.uid() where user_id = p_user;
  perform public.admin_log('salary_person', 'salary', coalesce(v_name, 'someone'),
    jsonb_build_object('left_on', pp.left_on), jsonb_build_object('left_on', p_left), p_reason);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. What paid leave needs, for the CRM and Admin alike (no money in it).
--    Managers and Owner/Finance: everyone (or one person); others: themselves.
-- ---------------------------------------------------------------------------
create or replace function public.sales_leave_book(p_user uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_me    uuid := auth.uid();
  v_all   boolean := public.sales_is_manager() or public.admin_can('salary');
  v_set   jsonb := public.payroll_settings_get();
  v_today date := public.sales_today();
  v_from  date := greatest(date '2024-01-01', (date_trunc('month', public.sales_today()) - interval '13 months')::date);
  v_cfrom date := greatest(date '2024-01-01', (date_trunc('month', public.sales_today()) - interval '4 months')::date);
  v_who   uuid;
begin
  if not v_all then
    if v_me is null or not public.sales_is_staff() then
      raise exception 'not on the sales team' using errcode = '42501';
    end if;
    if p_user is not null and p_user <> v_me then
      raise exception 'only your own leave' using errcode = '42501';
    end if;
    v_who := v_me;
  else
    v_who := p_user;
  end if;
  return jsonb_build_object(
    'today', v_today,
    'rules', jsonb_build_object('paid_leave', v_set->'paid_leave', 'leave_carry_max', v_set->'leave_carry_max',
               'leave_back_days', v_set->'leave_back_days', 'half_day_leave', v_set->'half_day_leave',
               'off_comp', v_set->'off_comp', 'day_rate', v_set->'day_rate'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'weekly_off', s.weekly_off, 'created_at', s.created_at,
               'joined_on', p.joined_on, 'left_on', p.left_on,
               'slips', coalesce((select jsonb_agg(jsonb_build_object('month', x.month, 'left', x.days->'leave_left') order by x.month)
                                    from public.payroll_slips x
                                   where x.user_id = s.user_id and x.status in ('approved', 'paid') and x.month >= v_from), '[]'::jsonb)))
        from public.sales_staff s left join public.payroll_people p on p.user_id = s.user_id
       where v_who is null or s.user_id = v_who), '[]'::jsonb),
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'staff_id', l.staff_id, 'from_day', l.from_day, 'to_day', l.to_day,
               'half', l.half, 'status', l.status) order by l.from_day)
        from public.sales_leave l
       where l.status = 'approved' and l.to_day >= v_from and (v_who is null or l.staff_id = v_who)), '[]'::jsonb),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', h.day, 'name', h.name) order by h.day)
                            from public.sales_holidays h where h.day >= v_from), '[]'::jsonb),
    'comp', case when coalesce((v_set->>'off_comp')::boolean, true) = false then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', w.staff_id, 'day', w.day, 'level', w.level) order by w.day)
        from public.sales_work_rows(v_who, v_cfrom, v_today - 1) w
        join public.sales_staff s on s.user_id = w.staff_id
       where w.level in ('full', 'half')
         and (extract(dow from w.day)::integer = s.weekly_off
              or exists (select 1 from public.sales_holidays h where h.day = w.day))), '[]'::jsonb) end
  );
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. The month's salary inputs: leave halves and ids, first real work, leavers
--    (salary-forward.sql's function with those three additions)
-- ---------------------------------------------------------------------------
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
          or exists (select 1 from public.payroll_people p where p.user_id = s.user_id and p.left_on >= v_from)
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
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'staff_id', l.staff_id, 'from_day', l.from_day, 'to_day', l.to_day,
                                                            'half', l.half, 'status', l.status))
                          from public.sales_leave l where l.status = 'approved' and l.from_day <= v_to and l.to_day >= v_from), '[]'::jsonb),
    'works', case when v_from > v_today then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', w.staff_id, 'day', w.day, 'level', w.level, 'active_min', w.active_min,
                                          'first_work_at', w.first_work_at))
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

-- ---------------------------------------------------------------------------
-- 9. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_month_closed(uuid, date, date) from public, anon, authenticated;
revoke all on function public.payroll_settings_get() from public, anon, authenticated;
revoke all on function public.payroll_settings_clean(jsonb) from public, anon, authenticated;
revoke all on function public.sales_leave_ask(date, date, text, text) from public, anon;
revoke all on function public.sales_leave_decide(uuid, boolean, text) from public, anon;
revoke all on function public.sales_leave_cancel(uuid, text) from public, anon;
revoke all on function public.sales_day_set(uuid, date, text, text) from public, anon;
revoke all on function public.admin_payroll_left_save(uuid, date, text) from public, anon;
revoke all on function public.sales_leave_book(uuid) from public, anon;
revoke all on function public.admin_payroll_inputs(date) from public, anon;
grant execute on function public.sales_leave_ask(date, date, text, text) to authenticated;
grant execute on function public.sales_leave_decide(uuid, boolean, text) to authenticated;
grant execute on function public.sales_leave_cancel(uuid, text) to authenticated;
grant execute on function public.sales_day_set(uuid, date, text, text) to authenticated;
grant execute on function public.admin_payroll_left_save(uuid, date, text) to authenticated;
grant execute on function public.sales_leave_book(uuid) to authenticated;
grant execute on function public.admin_payroll_inputs(date) to authenticated;

commit;
