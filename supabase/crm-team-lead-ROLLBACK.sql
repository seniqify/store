-- ===========================================================================
--  Team leads see their own people  --  ROLLBACK
--
--  Team leads see only themselves again: the rules and sales_work_days go
--  back to their earlier text (copied byte for byte from the files named),
--  then the helpers are dropped. Nothing is deleted.
--  Safe to run twice.
-- ===========================================================================

begin;

-- from crm-department-scope-forward.sql
drop policy if exists sales_attendance_read on public.sales_attendance;
create policy sales_attendance_read on public.sales_attendance
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

-- from crm-department-scope-forward.sql
drop policy if exists sales_leave_read on public.sales_leave;
create policy sales_leave_read on public.sales_leave
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

-- from crm-department-scope-forward.sql
drop policy if exists sales_day_changes_read on public.sales_day_changes;
create policy sales_day_changes_read on public.sales_day_changes
  for select to authenticated
  using (public.sales_manages(staff_id) or (public.sales_is_staff() and staff_id = auth.uid()));

-- from crm-department-scope-forward.sql
drop policy if exists sales_training_read on public.sales_training;
create policy sales_training_read on public.sales_training
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid());

-- from crm-department-scope-forward.sql
drop policy if exists sales_exam_attempts_read on public.sales_exam_attempts;
create policy sales_exam_attempts_read on public.sales_exam_attempts
  for select to authenticated
  using (public.sales_manages(staff_id) or staff_id = auth.uid());

-- from crm-training-v3-forward.sql
drop policy if exists sales_quiz_attempts_read on public.sales_quiz_attempts;
create policy sales_quiz_attempts_read on public.sales_quiz_attempts
  for select to authenticated using (public.sales_is_manager() or staff_id = auth.uid());

-- from crm-department-scope-forward.sql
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

drop function if exists public.sales_leads_person(uuid);
drop function if exists public.sales_is_team_lead();

commit;
