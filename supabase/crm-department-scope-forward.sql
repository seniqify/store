-- ===========================================================================
--  Managers see only their own department  --  FORWARD
--  (Admin runs people and money, part 2; founder, 2026-12-07: "a department's
--  manager sees only their own department".)
--
--  A manager with a department (set in Admin › Sales team) now sees and acts
--  only on the people of that department, the leads given to them, and leads
--  given to nobody yet (Ads & leads: also the leads their people added or
--  checked). A manager with no department sees everyone, exactly as before;
--  so nothing changes until a manager is given a department.
--  The team's shared rules (Settings, holidays, auto-assign, saved reports)
--  are changed only by a manager of every department; an Ads & leads manager
--  keeps ad spend and lead sources.
--
--    1. Helpers: sales_my_department, sales_is_wide_manager, sales_manages,
--       sales_manages_lead, sales_manages_folder.
--    2. Row security: every "sales_is_manager()" rule on people's data,
--       leads and files becomes "manages this person / lead / folder".
--    3. Functions: the same check in sales_assign, sales_auto_assign, sales_day_set, sales_lead_feed, sales_leave_book, sales_leave_cancel, sales_leave_decide, sales_pending_wins, sales_report_data, sales_review, sales_scoreboard, sales_signoff, sales_team_pay_status, sales_verify_lead, sales_win_review, sales_work_days.
--
--  Needs: sales-crm parts 1-6, salary, crm-profile, crm-leave-salary,
--  admin-people-money (sales_staff.department).
--  Order: this -> crm-department-scope-verify.sql. Undo: crm-department-scope-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
-- The signed-in manager's department; null for a manager of every department
-- and for everyone who is not a manager.
create or replace function public.sales_my_department()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select s.department from public.sales_staff s
   where s.user_id = auth.uid() and s.active and s.deleted_at is null and s.role = 'manager'
$fn$;

-- A manager of every department (no department): sees the whole team, as before.
create or replace function public.sales_is_wide_manager()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.sales_staff s
                  where s.user_id = auth.uid() and s.active and s.deleted_at is null and s.role = 'manager' and s.department is null)
$fn$;

-- The signed-in manager may see and act on this person: everyone for a
-- manager of every department; for a department manager, the people of that
-- department (and themselves). False for anyone who is not a manager.
create or replace function public.sales_manages(p_staff uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select p_staff is not null and exists (
    select 1 from public.sales_staff me
     where me.user_id = auth.uid() and me.active and me.deleted_at is null and me.role = 'manager'
       and (me.department is null or p_staff = me.user_id
            or exists (select 1 from public.sales_staff s where s.user_id = p_staff and s.department = me.department)))
$fn$;

-- The signed-in manager may see and act on this lead: every lead for a manager
-- of every department; for a department manager, leads given to nobody yet
-- and leads of their people (Ads & leads: also leads their people added or checked).
create or replace function public.sales_manages_lead(p_assigned uuid, p_created uuid, p_verified uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.sales_staff me
     where me.user_id = auth.uid() and me.active and me.deleted_at is null and me.role = 'manager'
       and (me.department is null or p_assigned is null or p_assigned = me.user_id
            or exists (select 1 from public.sales_staff s where s.user_id = p_assigned and s.department = me.department)
            or (me.department = 'ads'
                and exists (select 1 from public.sales_staff s where s.user_id in (p_created, p_verified) and s.department = 'ads'))))
$fn$;

-- A file in a person's own folder (the path starts with their id).
create or replace function public.sales_manages_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when split_part(coalesce(p_name, ''), '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then public.sales_manages(split_part(p_name, '/', 1)::uuid)
              else public.sales_is_wide_manager() end
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Row security
-- ---------------------------------------------------------------------------
drop policy if exists sales_activities_read on public.sales_activities;
create policy sales_activities_read on public.sales_activities
  for select to authenticated
  using ((select public.sales_is_wide_manager())
         or public.sales_manages(staff_id)
         or (public.sales_is_manager() and exists (select 1 from public.sales_leads l where l.id = sales_activities.lead_id
                                                   and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by)))
         or (public.sales_is_staff() and (staff_id = auth.uid()
             or exists (select 1 from public.sales_leads l where l.id = sales_activities.lead_id and l.assigned_to = auth.uid()))));

drop policy if exists sales_activities_add on public.sales_activities;
create policy sales_activities_add on public.sales_activities
  for insert to authenticated
  with check (public.sales_is_staff() and staff_id = auth.uid()
              and ((public.sales_is_manager() and (lead_id is null or exists (select 1 from public.sales_leads l where l.id = sales_activities.lead_id
                                                                                and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))))
                   or exists (select 1 from public.sales_leads l where l.id = sales_activities.lead_id and l.assigned_to = auth.uid())));

drop policy if exists sales_activities_remove on public.sales_activities;
create policy sales_activities_remove on public.sales_activities
  for delete to authenticated
  using ((select public.sales_is_wide_manager()) or public.sales_manages(staff_id));

drop policy if exists sales_activities_review on public.sales_activities;
create policy sales_activities_review on public.sales_activities
  for update to authenticated
  using ((select public.sales_is_wide_manager()) or public.sales_manages(staff_id))
  with check ((select public.sales_is_wide_manager()) or public.sales_manages(staff_id));

drop policy if exists sales_attendance_read on public.sales_attendance;
create policy sales_attendance_read on public.sales_attendance
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

drop policy if exists sales_day_changes_read on public.sales_day_changes;
create policy sales_day_changes_read on public.sales_day_changes
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

drop policy if exists sales_leave_read on public.sales_leave;
create policy sales_leave_read on public.sales_leave
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

drop policy if exists sales_incentives_read on public.sales_incentives;
create policy sales_incentives_read on public.sales_incentives
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

drop policy if exists sales_exam_attempts_read on public.sales_exam_attempts;
create policy sales_exam_attempts_read on public.sales_exam_attempts
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid());

drop policy if exists sales_training_read on public.sales_training;
create policy sales_training_read on public.sales_training
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid());

drop policy if exists sales_holidays_add on public.sales_holidays;
create policy sales_holidays_add on public.sales_holidays
  for insert to authenticated
  with check ((select public.sales_is_wide_manager()));

drop policy if exists sales_holidays_remove on public.sales_holidays;
create policy sales_holidays_remove on public.sales_holidays
  for delete to authenticated
  using ((select public.sales_is_wide_manager()));

drop policy if exists sales_lead_events_read on public.sales_lead_events;
create policy sales_lead_events_read on public.sales_lead_events
  for select to authenticated
  using ((select public.sales_is_wide_manager()) or public.sales_is_ads() or public.sales_my_department() = 'ads'
         or (public.sales_is_manager() and exists (select 1 from public.sales_leads l where l.id = sales_lead_events.lead_id
                                                   and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))));

drop policy if exists sales_leads_read on public.sales_leads;
create policy sales_leads_read on public.sales_leads
  for select to authenticated
  using (public.sales_manages_lead(assigned_to, created_by, verified_by)
         or (public.sales_is_staff() and assigned_to = auth.uid())
         or (public.sales_is_ads() and (source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                                        or created_by = auth.uid() or verified_by = auth.uid())));

drop policy if exists sales_leads_add on public.sales_leads;
create policy sales_leads_add on public.sales_leads
  for insert to authenticated
  with check (public.sales_manages_lead(assigned_to, created_by, verified_by)
              or (public.sales_is_staff() and not public.sales_is_ads() and assigned_to = auth.uid())
              or (public.sales_is_ads() and assigned_to is null));

drop policy if exists sales_leads_edit on public.sales_leads;
create policy sales_leads_edit on public.sales_leads
  for update to authenticated
  using (public.sales_manages_lead(assigned_to, created_by, verified_by) or (public.sales_is_staff() and assigned_to = auth.uid()))
  with check (public.sales_manages_lead(assigned_to, created_by, verified_by) or (public.sales_is_staff() and assigned_to = auth.uid()));

drop policy if exists sales_leads_remove on public.sales_leads;
create policy sales_leads_remove on public.sales_leads
  for delete to authenticated
  using (public.sales_manages_lead(assigned_to, created_by, verified_by));

drop policy if exists sales_reports_read on public.sales_reports;
create policy sales_reports_read on public.sales_reports
  for select to authenticated
  using ((select public.sales_is_wide_manager()));

drop policy if exists sales_settings_add on public.sales_settings;
create policy sales_settings_add on public.sales_settings
  for insert to authenticated
  with check (((select public.sales_is_wide_manager()) and key <> 'incentive')
              or (public.sales_is_ads() and key = 'ad_spend')
              or (public.sales_my_department() = 'ads' and key in ('ad_spend', 'lead_sources')));

drop policy if exists sales_settings_edit on public.sales_settings;
create policy sales_settings_edit on public.sales_settings
  for update to authenticated
  using (((select public.sales_is_wide_manager()) and key <> 'incentive')
         or (public.sales_is_ads() and key = 'ad_spend')
         or (public.sales_my_department() = 'ads' and key in ('ad_spend', 'lead_sources')))
  with check (((select public.sales_is_wide_manager()) and key <> 'incentive')
              or (public.sales_is_ads() and key = 'ad_spend')
              or (public.sales_my_department() = 'ads' and key in ('ad_spend', 'lead_sources')));

drop policy if exists sales_staff_manage on public.sales_staff;
create policy sales_staff_manage on public.sales_staff
  for update to authenticated
  using (public.sales_manages(user_id))
  with check (public.sales_manages(user_id));

drop policy if exists sales_private_read on public.sales_staff_private;
create policy sales_private_read on public.sales_staff_private
  for select to authenticated
  using (public.sales_manages(user_id) or user_id = auth.uid());

drop policy if exists sales_private_add on public.sales_staff_private;
create policy sales_private_add on public.sales_staff_private
  for insert to authenticated
  with check (public.sales_manages(user_id));

drop policy if exists sales_private_edit on public.sales_staff_private;
create policy sales_private_edit on public.sales_staff_private
  for update to authenticated
  using (public.sales_manages(user_id))
  with check (public.sales_manages(user_id));

drop policy if exists sales_docs_view on storage.objects;
create policy sales_docs_view on storage.objects
  for select to authenticated
  using (bucket_id = 'sales-docs'
         and (public.sales_manages_folder(name)
              or (public.sales_is_staff() and (storage.foldername(name))[1] = auth.uid()::text)));

drop policy if exists sales_docs_upload on storage.objects;
create policy sales_docs_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sales-docs' and public.sales_manages_folder(name));

drop policy if exists sales_docs_remove on storage.objects;
create policy sales_docs_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'sales-docs' and public.sales_manages_folder(name));

drop policy if exists sales_visits_view on storage.objects;
create policy sales_visits_view on storage.objects
  for select to authenticated
  using (bucket_id = 'sales-visits'
         and (public.sales_manages_folder(name)
              or (public.sales_is_staff() and (storage.foldername(name))[1] = auth.uid()::text)));

-- ---------------------------------------------------------------------------
-- 3. Functions (each copied from the file named above it, with the check added)
-- ---------------------------------------------------------------------------
-- from sales-crm-forward.sql
create or replace function public.sales_assign(p_leads uuid[], p_to uuid)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_n integer;
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager can assign' using errcode = '42501';
  end if;
  if p_to is not null and not public.sales_manages(p_to) then
    raise exception 'you can give leads only to people in your department' using errcode = '42501';
  end if;
  if p_to is not null and not exists (select 1 from public.sales_staff s where s.user_id = p_to and s.active) then
    raise exception 'no such person' using errcode = '22023';
  end if;
  with moved as (
    update public.sales_leads set assigned_to = p_to
     where id = any (p_leads) and assigned_to is distinct from p_to
    returning id
  )
  insert into public.sales_activities (lead_id, staff_id, kind, outcome)
  select id, auth.uid(), 'assign', coalesce(p_to::text, 'nobody') from moved;
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;

-- from sales-crm-part5-forward.sql
create or replace function public.sales_auto_assign(p_leads uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_lead record;
  v_pick uuid;
  v_n    integer := 0;
  v_mgr  boolean := public.sales_is_manager();
begin
  if not (v_mgr or public.sales_is_ads()) then
    raise exception 'only a manager can assign' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_leads), 0) > 5000 then
    raise exception 'too many leads at once' using errcode = '22023';
  end if;
  for v_lead in
    select l.id, l.city, l.area from public.sales_leads l
     where l.id = any (p_leads) and l.assigned_to is null and l.stage not in ('won', 'lost')
       and (v_mgr or (l.verify_status = 'verified' and (l.verified_by = auth.uid() or l.created_by = auth.uid())))
     order by l.created_at, l.id
  loop
    v_pick := public.sales_pick_owner(concat_ws(' ', v_lead.city, v_lead.area));
    continue when v_pick is null or (v_mgr and not public.sales_manages(v_pick));
    update public.sales_leads set assigned_to = v_pick where id = v_lead.id;
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (v_lead.id, auth.uid(), 'assign', v_pick::text, 'Given out by the auto-assign rules');
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$fn$;

-- from crm-leave-salary-forward.sql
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
  if not public.sales_manages(p_staff) then
    raise exception 'only their manager changes a day' using errcode = '42501';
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

-- from sales-crm-part5-forward.sql
create or replace function public.sales_lead_feed(p_since timestamptz)
returns table (
  id uuid, created_at timestamptz, source text, outcome text, name text, phone text, campaign text, form text,
  lead_id uuid, shop_name text, assigned_to uuid, stage text, first_touch_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
begin
  if not (public.sales_is_manager() or public.sales_is_ads()) then
    raise exception 'only a manager can see lead sources' using errcode = '42501';
  end if;
  return query
  select e.id, e.created_at, e.source, e.outcome, e.name, e.phone, e.campaign, e.form, e.lead_id,
         l.shop_name, l.assigned_to, l.stage,
         (select min(a.created_at) from public.sales_activities a
           where a.lead_id = e.lead_id and a.kind in ('call', 'visit') and a.created_at >= e.created_at)
    from public.sales_lead_events e
    left join public.sales_leads l on l.id = e.lead_id
   where e.created_at >= coalesce(p_since, now() - interval '31 days')
     and (public.sales_is_ads() or public.sales_is_wide_manager() or public.sales_my_department() = 'ads'
          or (l.id is not null and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by)))
   order by e.created_at desc
   limit 500;
end;
$fn$;

-- from crm-leave-salary-forward.sql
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
  v_wide  boolean := public.sales_is_wide_manager() or public.admin_can('salary');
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
    if p_user is not null and not (v_wide or public.sales_manages(p_user)) then
      raise exception 'only people in your department' using errcode = '42501';
    end if;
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
       where (v_who is null or s.user_id = v_who) and (v_wide or s.user_id = v_me or public.sales_manages(s.user_id))), '[]'::jsonb),
    'leaves', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'staff_id', l.staff_id, 'from_day', l.from_day, 'to_day', l.to_day,
               'half', l.half, 'status', l.status) order by l.from_day)
        from public.sales_leave l
       where l.status = 'approved' and l.to_day >= v_from and (v_who is null or l.staff_id = v_who)
         and (v_wide or l.staff_id = v_me or public.sales_manages(l.staff_id))), '[]'::jsonb),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', h.day, 'name', h.name) order by h.day)
                            from public.sales_holidays h where h.day >= v_from), '[]'::jsonb),
    'comp', case when coalesce((v_set->>'off_comp')::boolean, true) = false then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('staff_id', w.staff_id, 'day', w.day, 'level', w.level) order by w.day)
        from public.sales_work_rows(v_who, v_cfrom, v_today - 1) w
        join public.sales_staff s on s.user_id = w.staff_id
       where w.level in ('full', 'half')
         and (v_wide or w.staff_id = v_me or public.sales_manages(w.staff_id))
         and (extract(dow from w.day)::integer = s.weekly_off
              or exists (select 1 from public.sales_holidays h where h.day = w.day))), '[]'::jsonb) end
  );
end;
$fn$;

-- from crm-leave-salary-forward.sql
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
  elsif public.sales_manages(r.staff_id) then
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

-- from crm-leave-salary-forward.sql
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
  if not public.sales_manages(r.staff_id) then
    raise exception 'only their manager decides this leave' using errcode = '42501';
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

-- from sales-crm-part3-forward.sql
create or replace function public.sales_pending_wins()
returns table (lead_id uuid, shop_name text, staff_id uuid, won_at timestamptz, won_plan text, won_amount integer, signed_up boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager can see this' using errcode = '42501';
  end if;
  return query
  select distinct on (l.id) l.id, l.shop_name, a.staff_id, a.created_at, l.won_plan, l.won_amount, l.signed_up
    from public.sales_leads l
    join public.sales_activities a on a.lead_id = l.id and a.kind = 'stage' and a.outcome = 'won' and a.staff_id is not null
   where l.stage = 'won' and l.won_proof is null and public.sales_manages(a.staff_id)
   order by l.id, a.created_at desc;
end;
$fn$;

-- from sales-crm-part6-forward.sql
create or replace function public.sales_report_data(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_lo   timestamptz;
  v_hi   timestamptz;
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_out  jsonb;
  v_wide boolean;
begin
  if not (public.sales_is_manager() or v_role = 'service_role') then
    raise exception 'only a manager can see reports' using errcode = '42501';
  end if;
  v_wide := v_role = 'service_role' or public.sales_is_wide_manager();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'bad period' using errcode = '22023';
  end if;
  v_lo := (p_from::timestamp at time zone 'Asia/Kolkata');
  v_hi := ((p_to + 1)::timestamp at time zone 'Asia/Kolkata');
  with a as (
    select x.* from public.sales_activities x
     where x.created_at >= v_lo and x.created_at < v_hi and x.review is distinct from 'rejected'
  ), people as (
    select s.user_id, s.name, s.role,
           (select count(*) from a where a.staff_id = s.user_id and a.kind = 'call') as calls,
           (select count(*) from a where a.staff_id = s.user_id and a.kind = 'call' and coalesce(a.outcome, '') not in ('no_answer', 'wrong_number')) as answered,
           (select count(*) from a where a.staff_id = s.user_id and a.kind = 'visit') as visits,
           (select count(*) from a where a.staff_id = s.user_id and ((a.kind = 'call' and a.outcome = 'demo') or (a.kind = 'visit' and a.outcome in ('owner_demo', 'staff_demo')))) as demos,
           (select count(distinct a.lead_id) from a join public.sales_leads l on l.id = a.lead_id
             where a.staff_id = s.user_id and a.kind = 'stage' and a.outcome = 'won' and l.stage = 'won' and l.won_proof is not null) as paid,
           public.sales_days_worked(s.user_id, p_from, p_to) as days_in,
           (select coalesce(sum(w.active_min), 0) from public.sales_work_rows(s.user_id, p_from, p_to) w) as active_min,
           (select coalesce(sum(w.quiet_min), 0) from public.sales_work_rows(s.user_id, p_from, p_to) w) as quiet_min,
           (select w.level from public.sales_work_rows(s.user_id, p_to, p_to) w) as level,
           (select min(t.first_seen_at) from public.sales_attendance t where t.staff_id = s.user_id and t.day = p_to) as first_login,
           (select coalesce(sum(i.incentive), 0) from public.sales_incentives i where i.staff_id = s.user_id and i.status in ('earned', 'paid')
             and i.decided_at >= v_lo and i.decided_at < v_hi) as incentive_earned,
           (select count(*) from public.sales_leads l where l.assigned_to = s.user_id and l.stage not in ('won', 'lost')
             and l.next_action_at < (public.sales_today()::timestamp at time zone 'Asia/Kolkata')) as late
      from public.sales_staff s where s.active and s.role <> 'manager' and (v_wide or public.sales_manages(s.user_id))
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'calls', coalesce(sum(calls), 0), 'answered', coalesce(sum(answered), 0), 'visits', coalesce(sum(visits), 0),
    'demos', coalesce(sum(demos), 0), 'paid', coalesce(sum(paid), 0),
    'collected', (select coalesce(sum(l.won_amount), 0) from public.sales_leads l where l.won_proof is not null and l.won_proof_at >= v_lo and l.won_proof_at < v_hi
                   and (v_wide or public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))),
    'incentive_earned', coalesce(sum(incentive_earned), 0),
    'late', coalesce(sum(late), 0),
    'new_leads', (select count(*) from public.sales_leads l where l.created_at >= v_lo and l.created_at < v_hi
                   and (v_wide or public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))),
    'ad_leads', (select count(*) from public.sales_leads l where l.created_at >= v_lo and l.created_at < v_hi
                  and l.source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                  and (v_wide or public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))),
    'not_called', (select count(*) from public.sales_leads l where l.stage = 'new' and l.last_activity_at is null
                    and l.assigned_to is not null and l.created_at < v_hi
                    and (v_wide or public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))),
    'staff', count(*), 'days', p_to - p_from + 1,
    'idle_min', (select case when coalesce(r->>'idle_alert_min', '') ~ '^[0-9]{1,3}$' then (r->>'idle_alert_min')::integer else 60 end
                   from public.sales_work_rule() r),
    'people', coalesce(jsonb_agg(jsonb_build_object(
       'name', name, 'role', role, 'calls', calls, 'answered', answered, 'visits', visits, 'demos', demos, 'paid', paid,
       'days_in', days_in, 'first_login', first_login, 'active_min', active_min, 'quiet_min', quiet_min, 'level', level, 'incentive_earned', incentive_earned, 'late', late) order by paid desc, calls + visits desc), '[]'::jsonb)
  ) into v_out from people;
  return v_out;
end;
$fn$;

-- from sales-crm-part2-forward.sql
create or replace function public.sales_review(p_activity uuid, p_review text)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager can check visits' using errcode = '42501';
  end if;
  if p_review is not null and p_review not in ('ok', 'rejected') then
    raise exception 'bad review' using errcode = '22023';
  end if;
  update public.sales_activities
     set review = p_review,
         reviewed_by = case when p_review is null then null else auth.uid() end,
         reviewed_at = case when p_review is null then null else now() end
   where id = p_activity and kind = 'visit' and public.sales_manages(staff_id);
  if not found then
    raise exception 'visit not found' using errcode = 'P0002';
  end if;
end;
$fn$;

-- from sales-crm-part6-forward.sql
create or replace function public.sales_scoreboard(p_from date, p_to date)
returns table (
  user_id uuid, name text, role text, targets jsonb, daily_target integer, monthly_target integer,
  calls integer, answered integer, answered_noted integer, talk_sec bigint,
  visits integer, visits_owner integer, visits_noted integer,
  demos integer, won integer, pending_wins integer, money bigint, new_leads integer, days_present integer,
  open_followups integer, late_followups integer,
  checked integer, checked_ad integer, checked_fast integer, verified_total integer, verified_demo integer, verified_paid integer
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
declare
  v_lo    timestamptz;
  v_hi    timestamptz;
  v_today timestamptz := (public.sales_today()::timestamp at time zone 'Asia/Kolkata');
begin
  if not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'bad period' using errcode = '22023';
  end if;
  v_lo := (p_from::timestamp at time zone 'Asia/Kolkata');
  v_hi := ((p_to + 1)::timestamp at time zone 'Asia/Kolkata');

  return query
  with a as (
    select x.staff_id, x.lead_id, x.kind, x.outcome, x.note, x.duration_sec, x.created_at
      from public.sales_activities x
     where x.created_at >= v_lo and x.created_at < v_hi
       and x.staff_id is not null
       and x.review is distinct from 'rejected'
  ),
  w as (
    select distinct on (a.lead_id) a.lead_id, a.staff_id, l.won_proof, l.won_amount
      from a join public.sales_leads l on l.id = a.lead_id
     where a.kind = 'stage' and a.outcome = 'won' and l.stage = 'won'
     order by a.lead_id, a.created_at desc
  ),
  v as (
    select l.verified_by, l.source, l.stage, l.won_proof, l.verified_at, l.created_at
      from public.sales_leads l
     where l.verify_status = 'verified' and l.verified_at >= v_lo and l.verified_at < v_hi
  )
  select s.user_id, s.name, s.role, s.targets, s.daily_target, s.monthly_target,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'call')::integer,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'call'
                                  and coalesce(a.outcome, '') not in ('no_answer', 'wrong_number'))::integer,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'call'
                                  and coalesce(a.outcome, '') not in ('no_answer', 'wrong_number')
                                  and a.note is not null)::integer,
         (select coalesce(sum(a.duration_sec), 0) from a where a.staff_id = s.user_id and a.kind = 'call')::bigint,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'visit')::integer,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'visit'
                                  and split_part(coalesce(a.outcome, ''), '_', 1) = 'owner')::integer,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'visit' and a.note is not null)::integer,
         (select count(*) from a where a.staff_id = s.user_id
                                  and ((a.kind = 'call' and a.outcome = 'demo')
                                       or (a.kind = 'visit' and a.outcome in ('owner_demo', 'staff_demo'))))::integer,
         (select count(*) from w where w.staff_id = s.user_id and w.won_proof is not null)::integer,
         (select count(*) from w where w.staff_id = s.user_id and w.won_proof is null)::integer,
         (select coalesce(sum(w.won_amount), 0) from w where w.staff_id = s.user_id and w.won_proof is not null)::bigint,
         (select count(*) from public.sales_leads l
           where l.created_by = s.user_id and l.created_at >= v_lo and l.created_at < v_hi)::integer,
         public.sales_days_worked(s.user_id, p_from, p_to),
         (select count(*) from public.sales_leads l
           where l.assigned_to = s.user_id and l.stage not in ('won', 'lost') and l.next_action_at is not null)::integer,
         (select count(*) from public.sales_leads l
           where l.assigned_to = s.user_id and l.stage not in ('won', 'lost') and l.next_action_at < v_today)::integer,
         (select count(*) from a where a.staff_id = s.user_id and a.kind = 'system' and left(coalesce(a.outcome, ''), 8) = 'checked_')::integer,
         (select count(*) from v where v.verified_by = s.user_id and v.source in ('facebook', 'instagram', 'google', 'website', 'whatsapp'))::integer,
         (select count(*) from v where v.verified_by = s.user_id and v.source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                                  and v.verified_at <= public.sales_callable_at(v.created_at) + interval '30 minutes')::integer,
         (select count(*) from v where v.verified_by = s.user_id)::integer,
         (select count(*) from v where v.verified_by = s.user_id and v.stage in ('demo', 'interested', 'won'))::integer,
         (select count(*) from v where v.verified_by = s.user_id and v.stage = 'won' and v.won_proof is not null)::integer
    from public.sales_staff s
   where s.active and s.role <> 'manager'
     and (not public.sales_is_manager() or public.sales_manages(s.user_id))
   order by s.name;
end;
$fn$;

-- from sales-crm-part5-forward.sql
create or replace function public.sales_signoff(p_staff uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_manages(p_staff) then
    raise exception 'only their manager can sign them off' using errcode = '42501';
  end if;
  update public.sales_staff
     set signed_off_at = case when p_on then now() else null end,
         signed_off_by = case when p_on then auth.uid() else null end
   where user_id = p_staff and (not p_on or qualified_at is not null);
  if not found then
    raise exception 'they need to pass the exam first' using errcode = 'P0001';
  end if;
end;
$fn$;

-- from crm-profile-forward.sql
create or replace function public.sales_team_pay_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_manager() then
    raise exception 'managers only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'joined_on', p.joined_on, 'employee_no', p.employee_no,
             'has_salary', p.user_id is not null,
             'has_bank', coalesce(p.bank_account is not null or p.upi is not null or p.pay_to is not null, false)))
      from public.sales_staff s left join public.payroll_people p on p.user_id = s.user_id
     where s.deleted_at is null and public.sales_manages(s.user_id)), '[]'::jsonb);
end;
$fn$;

-- from sales-crm-part5-forward.sql
create or replace function public.sales_verify_lead(p_lead uuid, p_status text, p_note text default null, p_fix jsonb default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_lead   record;
  v_reason text;
  v_fix    jsonb := case when jsonb_typeof(p_fix) = 'object' then p_fix else '{}'::jsonb end;
begin
  if not (public.sales_is_ads() or public.sales_is_manager()) then
    raise exception 'only the Ads & leads team or a manager can check leads' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('verified', 'spam', 'duplicate', 'wrong_number', 'not_business') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  select l.id, l.stage, l.source, l.created_by, l.verified_by, l.assigned_to into v_lead from public.sales_leads l where l.id = p_lead for update;
  if not found then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;
  if not public.sales_manages_lead(v_lead.assigned_to, v_lead.created_by, v_lead.verified_by)
     and not (public.sales_is_ads()
              and coalesce(v_lead.source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                           or v_lead.created_by = auth.uid() or v_lead.verified_by = auth.uid(), false)) then
    raise exception 'not a lead you can check' using errcode = '42501';
  end if;
  v_reason := case p_status when 'spam' then 'Spam' when 'duplicate' then 'Duplicate' when 'wrong_number' then 'Wrong number'
                            when 'not_business' then 'Not a business' end;

  update public.sales_leads l
     set verify_status  = p_status,
         verified_by    = auth.uid(),
         verified_at    = now(),
         verify_note    = left(nullif(btrim(coalesce(p_note, '')), ''), 300),
         shop_name      = case when p_status = 'verified' and length(btrim(coalesce(v_fix->>'shop_name', ''))) between 1 and 120
                               then btrim(v_fix->>'shop_name') else l.shop_name end,
         owner_name     = case when p_status = 'verified' and v_fix ? 'owner_name' then left(nullif(btrim(v_fix->>'owner_name'), ''), 80) else l.owner_name end,
         business_type  = case when p_status = 'verified' and v_fix ? 'business_type' then left(nullif(btrim(v_fix->>'business_type'), ''), 60) else l.business_type end,
         city           = case when p_status = 'verified' and v_fix ? 'city' then left(nullif(btrim(v_fix->>'city'), ''), 80) else l.city end,
         area           = case when p_status = 'verified' and v_fix ? 'area' then left(nullif(btrim(v_fix->>'area'), ''), 120) else l.area end,
         stage          = case when p_status <> 'verified' and l.stage <> 'won' then 'lost' else l.stage end,
         lost_reason    = case when p_status <> 'verified' and l.stage <> 'won' then v_reason else l.lost_reason end,
         next_action_at = case when p_status <> 'verified' and l.stage <> 'won' then null else l.next_action_at end,
         next_action    = case when p_status <> 'verified' and l.stage <> 'won' then null else l.next_action end
   where l.id = p_lead;

  insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
  values (p_lead, auth.uid(), 'system', 'checked_' || p_status,
          left(coalesce(v_reason, 'Checked: a real person and a real business')
               || coalesce(' - ' || nullif(btrim(coalesce(p_note, '')), ''), ''), 2000));
end;
$fn$;

-- from sales-crm-part5-forward.sql
create or replace function public.sales_win_review(p_lead uuid, p_ok boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_staff uuid;
  v_lead  record;
begin
  if not public.sales_is_manager() then
    raise exception 'only a manager can approve wins' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sales_leads l where l.id = p_lead
                  and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by)) then
    raise exception 'only their manager approves this win' using errcode = '42501';
  end if;
  if p_ok then
    update public.sales_leads set won_proof = 'manager', won_proof_at = now(), won_proof_by = auth.uid()
     where id = p_lead and stage = 'won' and won_proof is null
    returning won_plan, won_amount, verify_status, verified_by into v_lead;
    if not found then
      raise exception 'no win waiting for proof' using errcode = 'P0002';
    end if;
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (p_lead, auth.uid(), 'system', 'win_approved', 'Win approved by the manager');
    select a.staff_id into v_staff from public.sales_activities a
     where a.lead_id = p_lead and a.kind = 'stage' and a.outcome = 'won' and a.staff_id is not null
     order by a.created_at desc limit 1;
    perform public.sales_incentive_add(p_lead, v_staff, coalesce(v_lead.won_plan, 'monthly'), coalesce(v_lead.won_amount, 1499), 'approved', now());
    if v_lead.verify_status = 'verified' and v_lead.verified_by is not null
       and exists (select 1 from public.sales_staff s where s.user_id = v_lead.verified_by and s.role = 'ads') then
      perform public.sales_incentive_add(p_lead, v_lead.verified_by, coalesce(v_lead.won_plan, 'monthly'), coalesce(v_lead.won_amount, 1499), 'verified', now());
    end if;
  else
    update public.sales_leads set stage = 'interested', won_plan = null, won_amount = null
     where id = p_lead and stage = 'won' and won_proof is null;
    if not found then
      raise exception 'no win waiting for proof' using errcode = 'P0002';
    end if;
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (p_lead, auth.uid(), 'system', 'win_rejected', 'Not counted as a win yet: no payment seen');
  end if;
end;
$fn$;

-- from sales-crm-part6-forward.sql
create or replace function public.sales_work_days(p_from date, p_to date)
returns table (staff_id uuid, day date, actions integer, calls integer, visits integer, checks integer, added integer,
               active_min integer, quiet_min integer, first_work_at timestamptz, last_work_at timestamptz, last_visit_at timestamptz,
               longest_gap_min integer, gap_from timestamptz, gap_to timestamptz,
               visit_gap_min integer, visit_gap_from timestamptz, visit_gap_to timestamptz, level text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_all  boolean := public.sales_is_manager() or v_role = 'service_role';
begin
  if not v_all and not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'bad period' using errcode = '22023';
  end if;
  return query select * from public.sales_work_rows(case when v_all then null else auth.uid() end, p_from, p_to) w
   where not v_all or v_role = 'service_role' or public.sales_manages(w.staff_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_my_department() from public, anon;
grant execute on function public.sales_my_department() to authenticated;
revoke all on function public.sales_is_wide_manager() from public, anon;
grant execute on function public.sales_is_wide_manager() to authenticated;
revoke all on function public.sales_manages(uuid) from public, anon;
grant execute on function public.sales_manages(uuid) to authenticated;
revoke all on function public.sales_manages_lead(uuid, uuid, uuid) from public, anon;
grant execute on function public.sales_manages_lead(uuid, uuid, uuid) to authenticated;
revoke all on function public.sales_manages_folder(text) from public, anon;
grant execute on function public.sales_manages_folder(text) to authenticated;

commit;
