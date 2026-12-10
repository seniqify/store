-- crm-multi-dept-forward.sql: run once in the SQL editor (safe to run again).
-- Sales CRM part 10 (2026-12-10): a manager can run more than one department
-- (founder: Nitin runs Calling + Field, not Ads & leads).
-- Built by scratchpad crm10/make-part10.cjs from the files each piece was last defined in.
--
--  sales_staff.departments: the departments a manager runs when more than one.
--  department stays the first of them, so everything that reads one department
--  keeps working; null department is still "every department".
--  sales_manages / sales_manages_lead: a manager acts on the people and leads of
--  any department they run. sales_runs_dept('ads') replaces "my department is
--  Ads & leads" in the lead feed, lead events and the ads settings.
--  admin_sales_manager_departments: Admin (people) sets a manager's departments;
--  admin_sales_person_set resets them (one department or every department), the
--  staff guard keeps them Admin-only, a request for a new person may be for any
--  department the manager runs, and someone may report to a manager of any of them.
--  Order: this -> crm-multi-dept-verify.sql. Undo: crm-multi-dept-ROLLBACK.sql.

begin;

alter table public.sales_staff add column if not exists departments text[];
alter table public.sales_staff drop constraint if exists sales_staff_departments_check;
alter table public.sales_staff add constraint sales_staff_departments_check
  check (departments is null
         or (role = 'manager' and cardinality(departments) between 2 and 3
             and departments <@ array['calling', 'field', 'ads']::text[] and department = departments[1]));

-- The signed-in manager runs this department (one of theirs). A manager of every
-- department is checked separately (sales_is_wide_manager).
create or replace function public.sales_runs_dept(p_dept text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.sales_staff s
                  where s.user_id = auth.uid() and s.active and s.deleted_at is null and s.role = 'manager'
                    and s.department is not null and p_dept = any(coalesce(s.departments, array[s.department])))
$fn$;

-- from crm-department-scope-forward.sql, any department the manager runs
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
            or exists (select 1 from public.sales_staff s where s.user_id = p_staff and s.department = any(coalesce(me.departments, array[me.department])))))
$fn$;

-- from crm-department-scope-forward.sql, any department the manager runs (Ads & leads among them)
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
            or exists (select 1 from public.sales_staff s where s.user_id = p_assigned and s.department = any(coalesce(me.departments, array[me.department])))
            or ('ads' = any(coalesce(me.departments, array[me.department]))
                and exists (select 1 from public.sales_staff s where s.user_id in (p_created, p_verified) and s.department = 'ads'))))
$fn$;

-- from crm-department-scope-forward.sql, sales_runs_dept('ads')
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
     and (public.sales_is_ads() or public.sales_is_wide_manager() or public.sales_runs_dept('ads')
          or (l.id is not null and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by)))
   order by e.created_at desc
   limit 500;
end;
$fn$;

-- from crm-department-scope-forward.sql, sales_runs_dept('ads')
drop policy if exists sales_lead_events_read on public.sales_lead_events;
create policy sales_lead_events_read on public.sales_lead_events
  for select to authenticated
  using ((select public.sales_is_wide_manager()) or public.sales_is_ads() or public.sales_runs_dept('ads')
         or (public.sales_is_manager() and exists (select 1 from public.sales_leads l where l.id = sales_lead_events.lead_id
                                                   and public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by))));

drop policy if exists sales_settings_add on public.sales_settings;
create policy sales_settings_add on public.sales_settings
  for insert to authenticated
  with check (((select public.sales_is_wide_manager()) and key <> 'incentive')
              or (public.sales_is_ads() and key = 'ad_spend')
              or (public.sales_runs_dept('ads') and key in ('ad_spend', 'lead_sources')));

drop policy if exists sales_settings_edit on public.sales_settings;
create policy sales_settings_edit on public.sales_settings
  for update to authenticated
  using (((select public.sales_is_wide_manager()) and key <> 'incentive')
         or (public.sales_is_ads() and key = 'ad_spend')
         or (public.sales_runs_dept('ads') and key in ('ad_spend', 'lead_sources')))
  with check (((select public.sales_is_wide_manager()) and key <> 'incentive')
              or (public.sales_is_ads() and key = 'ad_spend')
              or (public.sales_runs_dept('ads') and key in ('ad_spend', 'lead_sources')));

-- from admin-people-money-forward.sql, departments are Admin-only too
create or replace function public.sales_staff_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if (new.role, new.department, new.departments, new.team_lead, new.reports_to, new.active)
     is not distinct from (old.role, old.department, old.departments, old.team_lead, old.reports_to, old.active) then
    return new;
  end if;
  if current_user not in ('authenticated', 'anon') or public.admin_can('people') then
    return new;
  end if;
  raise exception 'Department, role, who they report to and switching people off are changed in Admin.' using errcode = '42501';
end;
$fn$;

-- from admin-people-money-forward.sql, one department (or every) resets the list; a boss of any of their departments
create or replace function public.admin_sales_person_set(p_user uuid, p_department text, p_role text, p_team_lead boolean,
                                                         p_reports_to uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  s      record;
  v_dept text := nullif(btrim(coalesce(p_department, '')), '');
  v_lead boolean := coalesce(p_team_lead, false);
begin
  perform public.admin_require('people');
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a short reason first' using errcode = '22023';
  end if;
  select * into s from public.sales_staff x where x.user_id = p_user and x.deleted_at is null for update;
  if not found then
    raise exception 'this person is not in the CRM' using errcode = 'P0002';
  end if;
  if coalesce(p_role, '') not in ('manager', 'caller', 'field', 'ads') then
    raise exception 'pick a role' using errcode = '22023';
  end if;
  if v_dept is not null and v_dept not in ('calling', 'field', 'ads') then
    raise exception 'pick a department' using errcode = '22023';
  end if;
  if p_role <> 'manager' and v_dept is distinct from (case p_role when 'caller' then 'calling' when 'field' then 'field' else 'ads' end) then
    raise exception 'a % works in the % department', p_role, case p_role when 'caller' then 'Calling' when 'field' then 'Field' else 'Ads & leads' end
      using errcode = '22023';
  end if;
  if p_role = 'manager' and v_lead then
    raise exception 'a manager is not also a team lead' using errcode = '22023';
  end if;
  if p_reports_to is not null and (p_reports_to = p_user or not exists (
       select 1 from public.sales_staff m
        where m.user_id = p_reports_to and m.active and m.deleted_at is null
          and ((m.role = 'manager' and (m.department is null or v_dept = any(coalesce(m.departments, array[m.department])) or v_dept is null))
               or (m.team_lead and m.department = v_dept))
          and m.reports_to is distinct from p_user)) then
    raise exception 'they can report only to a manager or team lead of their department' using errcode = '22023';
  end if;
  if s.role = 'manager' and p_role <> 'manager' and s.active
     and not exists (select 1 from public.sales_staff x where x.role = 'manager' and x.active and x.deleted_at is null and x.user_id <> p_user) then
    raise exception 'the CRM needs at least one active manager' using errcode = '42501';
  end if;
  update public.sales_staff
     set role = p_role, department = v_dept, departments = null, team_lead = v_lead, reports_to = p_reports_to
   where user_id = p_user;
  perform public.admin_log('crm_person_changed', 'sales_staff', s.name,
    jsonb_build_object('role', s.role, 'department', s.department, 'departments', s.departments, 'team_lead', s.team_lead, 'reports_to', s.reports_to),
    jsonb_build_object('role', p_role, 'department', v_dept, 'team_lead', v_lead, 'reports_to', p_reports_to), p_reason);
end;
$fn$;

-- Admin sets the departments a manager runs (two or three; one = admin_sales_person_set).
create or replace function public.admin_sales_manager_departments(p_user uuid, p_departments text[], p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  s      record;
  v_list text[];
begin
  perform public.admin_require('people');
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a short reason first' using errcode = '22023';
  end if;
  select * into s from public.sales_staff x where x.user_id = p_user and x.deleted_at is null for update;
  if not found then
    raise exception 'this person is not in the CRM' using errcode = 'P0002';
  end if;
  if s.role <> 'manager' then
    raise exception 'only a manager runs departments' using errcode = '22023';
  end if;
  select array_agg(d order by n) into v_list
    from (select d, min(n) as n from unnest(p_departments) with ordinality as t(d, n) where d is not null group by d) x;
  if v_list is null or not (v_list <@ array['calling', 'field', 'ads']::text[]) then
    raise exception 'pick the departments (Calling, Field, Ads & leads)' using errcode = '22023';
  end if;
  update public.sales_staff
     set department = v_list[1], departments = case when cardinality(v_list) > 1 then v_list else null end
   where user_id = p_user;
  perform public.admin_log('crm_person_changed', 'sales_staff', s.name,
    jsonb_build_object('department', s.department, 'departments', s.departments),
    jsonb_build_object('department', v_list[1], 'departments', v_list), p_reason);
end;
$fn$;

-- from admin-people-money-forward.sql, any department the manager runs
create or replace function public.sales_request_person(p_name text, p_phone text, p_email text, p_level text,
                                                       p_department text, p_reports_to uuid, p_start date, p_why text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  me      record;
  v_dept  text;
  v_name  text := btrim(coalesce(p_name, ''));
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_why   text := btrim(coalesce(p_why, ''));
  v_id    uuid;
begin
  select * into me from public.sales_staff s where s.user_id = auth.uid() and s.active and s.deleted_at is null;
  if not found or me.role <> 'manager' then
    raise exception 'only a manager can ask for a new person' using errcode = '42501';
  end if;
  v_dept := coalesce(nullif(btrim(coalesce(p_department, '')), ''), me.department);
  if v_dept is null or v_dept not in ('calling', 'field', 'ads') then
    raise exception 'pick the department' using errcode = '22023';
  end if;
  if me.department is not null and v_dept <> all(coalesce(me.departments, array[me.department])) then
    raise exception 'you can ask only for your own departments' using errcode = '42501';
  end if;
  if length(v_name) < 2 or length(v_name) > 80 then
    raise exception 'write their full name' using errcode = '22023';
  end if;
  if length(v_phone) <> 10 then
    raise exception 'write their 10-digit mobile number' using errcode = '22023';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(v_email) > 120 then
    raise exception 'write a real email address for their login' using errcode = '22023';
  end if;
  if coalesce(p_level, '') not in ('executive', 'lead') then
    raise exception 'pick executive or team lead' using errcode = '22023';
  end if;
  if p_start is not null and (p_start < public.sales_today() - 7 or p_start > public.sales_today() + 120) then
    raise exception 'pick a start day within the next four months' using errcode = '22023';
  end if;
  if p_reports_to is not null and not exists (
       select 1 from public.sales_staff s
        where s.user_id = p_reports_to and s.active and s.deleted_at is null
          and ((s.role = 'manager' and (s.department is null or v_dept = any(coalesce(s.departments, array[s.department])))) or (s.team_lead and s.department = v_dept))) then
    raise exception 'they can report only to a manager or team lead of that department' using errcode = '22023';
  end if;
  if length(v_why) < 3 or length(v_why) > 300 then
    raise exception 'write why you need them' using errcode = '22023';
  end if;
  if exists (select 1 from public.sales_staff s left join auth.users u on u.id = s.user_id
              where s.deleted_at is null and (lower(coalesce(s.email, '')) = v_email or lower(coalesce(u.email, '')) = v_email)) then
    raise exception 'this email is already in the CRM' using errcode = '22023';
  end if;
  if exists (select 1 from public.sales_requests r where r.kind = 'person' and r.status = 'pending'
              and (r.details->>'email' = v_email or r.details->>'phone' = v_phone)) then
    raise exception 'someone already asked for this person' using errcode = '22023';
  end if;
  insert into public.sales_requests (kind, staff_id, details)
  values ('person', me.user_id, jsonb_build_object('name', v_name, 'phone', v_phone, 'email', v_email, 'level', p_level,
          'department', v_dept, 'reports_to', p_reports_to, 'start_on', p_start, 'why', v_why))
  returning id into v_id;
  return v_id;
end;
$fn$;

-- from admin-people-money-forward.sql, with departments
create or replace function public.admin_sales_team()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not (public.admin_can('people') or public.admin_can('salary')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_change', public.admin_can('people'),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.name, 'email', s.email, 'role', s.role,
               'department', s.department, 'departments', s.departments, 'team_lead', s.team_lead, 'reports_to', s.reports_to, 'active', s.active,
               'area', s.area, 'created_at', s.created_at, 'must_train', s.must_train, 'qualified_at', s.qualified_at,
               'must_change_password', s.must_change_password, 'joined_on', p.joined_on,
               'last_seen_at', (select max(a.last_seen_at) from public.sales_attendance a where a.staff_id = s.user_id))
             order by s.name)
        from public.sales_staff s left join public.payroll_people p on p.user_id = s.user_id
       where s.deleted_at is null), '[]'::jsonb),
    'waiting', (select count(*) from public.sales_requests r
                 where r.status = 'pending'
                   and ((r.kind = 'person' and public.admin_can('people')) or (r.kind <> 'person' and public.admin_can('salary'))))
  );
end;
$fn$;

revoke all on function public.sales_runs_dept(text) from public, anon;
grant execute on function public.sales_runs_dept(text) to authenticated;
revoke all on function public.admin_sales_manager_departments(uuid, text[], text) from public, anon;
grant execute on function public.admin_sales_manager_departments(uuid, text[], text) to authenticated;

commit;
