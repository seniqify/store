-- ===========================================================================
--  Team leads see their own people  --  FORWARD
--  (Admin runs people and money, part 3; founder, 2026-12-07: "make it all
--  complete".)
--
--  A team lead (an executive marked Team lead in Admin › Sales team) can read
--  the day, attendance, leave, day changes, training and test results of the
--  people who report to them (directly or through someone who does). They see
--  only; their manager still decides leave, days and sign-off.
--  Also: training test attempts follow the department (part 2 missed that
--  table: a department manager could read every attempt).
--
--    1. Helpers: sales_is_team_lead, sales_leads_person.
--    2. Row security: sales_attendance_read, sales_leave_read, sales_day_changes_read, sales_training_read, sales_exam_attempts_read, sales_quiz_attempts_read.
--    3. sales_work_days: a team lead gets their own rows and their people's.
--
--  Needs: crm-department-scope-forward.sql (part 2), crm-training-v3-forward.sql.
--  Order: this -> crm-team-lead-verify.sql. Undo: crm-team-lead-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
-- A team lead (set in Admin › Sales team): an executive who leads others.
create or replace function public.sales_is_team_lead()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.sales_staff s
                  where s.user_id = auth.uid() and s.active and s.deleted_at is null and s.team_lead and s.role <> 'manager')
$fn$;

-- This person reports to the signed-in team lead, directly or through
-- someone who does (up to six steps). Never yourself.
create or replace function public.sales_leads_person(p_staff uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  with recursive up (boss, depth) as (
    select s.reports_to, 1 from public.sales_staff s where s.user_id = p_staff
    union all
    select s.reports_to, up.depth + 1 from up join public.sales_staff s on s.user_id = up.boss
     where up.depth < 6
  )
  select p_staff is not null and p_staff <> auth.uid() and public.sales_is_team_lead()
         and exists (select 1 from up where up.boss = auth.uid())
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Row security (each copied from the file named, with the team lead added)
-- ---------------------------------------------------------------------------
-- from crm-department-scope-forward.sql
drop policy if exists sales_attendance_read on public.sales_attendance;
create policy sales_attendance_read on public.sales_attendance
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid())
         or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- from crm-department-scope-forward.sql
drop policy if exists sales_leave_read on public.sales_leave;
create policy sales_leave_read on public.sales_leave
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid())
         or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- from crm-department-scope-forward.sql
drop policy if exists sales_day_changes_read on public.sales_day_changes;
create policy sales_day_changes_read on public.sales_day_changes
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid())
         or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- from crm-department-scope-forward.sql
drop policy if exists sales_training_read on public.sales_training;
create policy sales_training_read on public.sales_training
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid() or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- from crm-department-scope-forward.sql
drop policy if exists sales_exam_attempts_read on public.sales_exam_attempts;
create policy sales_exam_attempts_read on public.sales_exam_attempts
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid() or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- from crm-training-v3-forward.sql
drop policy if exists sales_quiz_attempts_read on public.sales_quiz_attempts;
create policy sales_quiz_attempts_read on public.sales_quiz_attempts
  for select to authenticated using (public.sales_manages(staff_id) or staff_id = auth.uid() or ((select public.sales_is_team_lead()) and public.sales_leads_person(staff_id)));

-- ---------------------------------------------------------------------------
-- 3. Work days (from crm-department-scope-forward.sql)
-- ---------------------------------------------------------------------------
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
  v_lead boolean := public.sales_is_team_lead();
begin
  if not v_all and not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'bad period' using errcode = '22023';
  end if;
  -- A team lead: their own rows and their people's.
  if v_lead and not v_all then
    return query select * from public.sales_work_rows(null, p_from, p_to) w
     where w.staff_id = auth.uid() or public.sales_leads_person(w.staff_id);
    return;
  end if;
  return query select * from public.sales_work_rows(case when v_all then null else auth.uid() end, p_from, p_to) w
   where not v_all or v_role = 'service_role' or public.sales_manages(w.staff_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_is_team_lead() from public, anon;
grant execute on function public.sales_is_team_lead() to authenticated;
revoke all on function public.sales_leads_person(uuid) from public, anon;
grant execute on function public.sales_leads_person(uuid) to authenticated;

commit;
