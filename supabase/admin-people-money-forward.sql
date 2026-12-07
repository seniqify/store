-- ===========================================================================
--  Admin runs people and money (part 1)  --  FORWARD
--
--  The founder (2026-12-07): "remove the salary control and incentive control
--  from CRM as manager and add it to ADMIN, only admins should be taking care of
--  salary, incentive, expense approval and also the advance request ... a add
--  button ... created only from admin, which person is assigned to whom ...
--  remove that add person directly from manager, he can request". Mockup:
--  claude.ai/artifact/TUZTGmnjhyPyXjoS5ChfTP. Departments: Calling, Field,
--  Ads & leads (founder's choice).
--
--    1. sales_staff.department ('calling' | 'field' | 'ads'; empty only for a
--       company-wide manager) and team_lead. Department, role, team lead,
--       reports to and on/off change only from Admin (admin_can('people')),
--       the service role or the database's own functions (sales_staff_guard).
--    2. sales_requests: a manager asks for a new person; anyone asks for an
--       advance or claims an expense (bill photo in the private bucket
--       sales-bills). Only Admin decides (admin_requests / admin_request_decide).
--       An approved advance is a payroll_advances row; an approved expense a
--       payroll_expenses row, paid back on the next salary as an 'expense' line.
--    3. Incentives: confirmed, cancelled and their rule only in Admin
--       (admin_incentives, admin_incentive_decide, admin_incentive_rule_save).
--       The CRM's sales_incentive_set refuses; CRM managers can no longer write
--       the 'incentive' setting.
--    4. admin_sales_team / admin_sales_person_set: the team by department, and
--       moving someone, changing their role or who they report to.
--
--  Needs: sales-crm parts 1-6, salary-forward.sql, crm-profile-forward.sql,
--  admin-crm-people-forward.sql, crm-leave-salary-forward.sql.
--  Order: this -> admin-people-money-verify.sql. Undo: admin-people-money-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Departments, team leads, and who may change them
-- ---------------------------------------------------------------------------
alter table public.sales_staff add column if not exists department text;
alter table public.sales_staff add column if not exists team_lead boolean not null default false;
alter table public.sales_staff drop constraint if exists sales_staff_department_check;
alter table public.sales_staff add constraint sales_staff_department_check
  check (department is null or department in ('calling', 'field', 'ads'));

-- Everyone already in the CRM goes to the department of their role.
update public.sales_staff
   set department = case role when 'caller' then 'calling' when 'field' then 'field' when 'ads' then 'ads' end
 where department is null and role in ('caller', 'field', 'ads');

-- Department, role, team lead, reports to and on/off: Admin only. Runs as the
-- caller (not SECURITY DEFINER), so the database's own functions and the
-- service role pass, and an app login passes only when admin_can('people').
create or replace function public.sales_staff_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if (new.role, new.department, new.team_lead, new.reports_to, new.active)
     is not distinct from (old.role, old.department, old.team_lead, old.reports_to, old.active) then
    return new;
  end if;
  if current_user not in ('authenticated', 'anon') or public.admin_can('people') then
    return new;
  end if;
  raise exception 'Department, role, who they report to and switching people off are changed in Admin.' using errcode = '42501';
end;
$fn$;

drop trigger if exists sales_staff_guard on public.sales_staff;
create trigger sales_staff_guard
  before update on public.sales_staff
  for each row execute function public.sales_staff_guard();

-- ---------------------------------------------------------------------------
-- 2. Requests to Admin, and the bills bucket
-- ---------------------------------------------------------------------------
create table if not exists public.sales_requests (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('person', 'advance', 'expense')),
  staff_id    uuid not null references public.sales_staff (user_id) on delete cascade,
  details     jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and length(details::text) <= 4000),
  amount      integer check (amount is null or amount between 1 and 1000000),
  bill_path   text check (bill_path is null or length(bill_path) <= 300),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by  uuid,
  decided_at  timestamptz,
  decide_note text check (decide_note is null or length(decide_note) <= 300),
  result      jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists sales_requests_wait_idx on public.sales_requests (status, kind, created_at);
create index if not exists sales_requests_staff_idx on public.sales_requests (staff_id, created_at desc);

alter table public.sales_requests enable row level security;
revoke all on public.sales_requests from public, anon, authenticated;
grant select on public.sales_requests to authenticated;

drop policy if exists sales_requests_mine on public.sales_requests;
create policy sales_requests_mine on public.sales_requests
  for select to authenticated
  using (public.sales_is_staff() and staff_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sales-bills', 'sales-bills', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists sales_bills_add on storage.objects;
create policy sales_bills_add on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sales-bills' and public.sales_is_staff() and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists sales_bills_view on storage.objects;
create policy sales_bills_view on storage.objects
  for select to authenticated
  using (bucket_id = 'sales-bills'
         and ((public.sales_is_staff() and (storage.foldername(name))[1] = auth.uid()::text)
              or public.admin_can('salary')));

-- Approved expenses, paid back on the next salary (an 'expense' line with its id).
create table if not exists public.payroll_expenses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  request_id  uuid unique references public.sales_requests (id) on delete set null,
  amount      integer not null check (amount between 1 and 1000000),
  day         date not null,
  category    text not null check (length(category) between 1 and 20),
  note        text check (note is null or length(note) <= 200),
  approved_by uuid,
  approved_at timestamptz not null default now()
);
create index if not exists payroll_expenses_user_idx on public.payroll_expenses (user_id, day);
alter table public.payroll_expenses enable row level security;
revoke all on public.payroll_expenses from public, anon, authenticated;

-- Paid back already: an approved or paid salary has a line for it.
create or replace function public.payroll_expense_taken(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.payroll_slips s, jsonb_array_elements(s.lines) l
                  where s.status in ('approved', 'paid') and l->>'kind' = 'expense' and l->>'expense_id' = p_id::text)
$fn$;

-- ---------------------------------------------------------------------------
-- 3. The CRM side: ask
-- ---------------------------------------------------------------------------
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
  v_dept := coalesce(me.department, nullif(btrim(coalesce(p_department, '')), ''));
  if v_dept is null or v_dept not in ('calling', 'field', 'ads') then
    raise exception 'pick the department' using errcode = '22023';
  end if;
  if me.department is not null and p_department is not null and p_department <> me.department then
    raise exception 'you can ask only for your own department' using errcode = '42501';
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
          and ((s.role = 'manager' and (s.department is null or s.department = v_dept)) or (s.team_lead and s.department = v_dept))) then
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

create or replace function public.sales_request_advance(p_amount integer, p_months integer, p_why text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_why text := btrim(coalesce(p_why, ''));
  v_id  uuid;
begin
  if auth.uid() is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_amount is null or p_amount < 100 or p_amount > 100000 then
    raise exception 'an advance is between Rs 100 and Rs 1,00,000' using errcode = '22023';
  end if;
  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'pay it back over 1 to 12 months' using errcode = '22023';
  end if;
  if length(v_why) < 3 or length(v_why) > 200 then
    raise exception 'write what it is for' using errcode = '22023';
  end if;
  if exists (select 1 from public.sales_requests r where r.staff_id = auth.uid() and r.kind = 'advance' and r.status = 'pending') then
    raise exception 'you already have an advance request waiting' using errcode = '22023';
  end if;
  insert into public.sales_requests (kind, staff_id, amount, details)
  values ('advance', auth.uid(), p_amount, jsonb_build_object('months', p_months, 'per_month', ceil(p_amount::numeric / p_months)::integer, 'why', v_why))
  returning id into v_id;
  return v_id;
end;
$fn$;

create or replace function public.sales_request_expense(p_category text, p_amount integer, p_day date, p_note text, p_bill text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id   uuid;
begin
  if auth.uid() is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if coalesce(p_category, '') not in ('fuel', 'phone', 'printing', 'travel', 'other') then
    raise exception 'pick what it was for' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 50000 then
    raise exception 'an expense is between Rs 1 and Rs 50,000' using errcode = '22023';
  end if;
  if p_day is null or p_day > public.sales_today() or p_day < public.sales_today() - 60 then
    raise exception 'pick the day, within the last 60 days' using errcode = '22023';
  end if;
  if length(coalesce(v_note, '')) > 200 or (p_category = 'other' and length(coalesce(v_note, '')) < 3) then
    raise exception 'write a short note (what it was)' using errcode = '22023';
  end if;
  if coalesce(p_bill, '') = '' or split_part(p_bill, '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'sales-bills' and o.name = p_bill) then
    raise exception 'add a photo of the bill' using errcode = '22023';
  end if;
  insert into public.sales_requests (kind, staff_id, amount, bill_path, details)
  values ('expense', auth.uid(), p_amount, p_bill, jsonb_build_object('category', p_category, 'day', p_day, 'note', v_note))
  returning id into v_id;
  return v_id;
end;
$fn$;

create or replace function public.sales_request_cancel(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.sales_requests set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
   where id = p_id and staff_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'only your own request that is still waiting can be cancelled' using errcode = '22023';
  end if;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Admin: the team, requests, incentives, expenses
-- ---------------------------------------------------------------------------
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
               'department', s.department, 'team_lead', s.team_lead, 'reports_to', s.reports_to, 'active', s.active,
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
          and ((m.role = 'manager' and (m.department is null or m.department = v_dept or v_dept is null))
               or (m.team_lead and m.department = v_dept))
          and m.reports_to is distinct from p_user)) then
    raise exception 'they can report only to a manager or team lead of their department' using errcode = '22023';
  end if;
  if s.role = 'manager' and p_role <> 'manager' and s.active
     and not exists (select 1 from public.sales_staff x where x.role = 'manager' and x.active and x.deleted_at is null and x.user_id <> p_user) then
    raise exception 'the CRM needs at least one active manager' using errcode = '42501';
  end if;
  update public.sales_staff
     set role = p_role, department = v_dept, team_lead = v_lead, reports_to = p_reports_to
   where user_id = p_user;
  perform public.admin_log('crm_person_changed', 'sales_staff', s.name,
    jsonb_build_object('role', s.role, 'department', s.department, 'team_lead', s.team_lead, 'reports_to', s.reports_to),
    jsonb_build_object('role', p_role, 'department', v_dept, 'team_lead', v_lead, 'reports_to', p_reports_to), p_reason);
end;
$fn$;

create or replace function public.admin_requests(p_done boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_people boolean := public.admin_can('people');
  v_money  boolean := public.admin_can('salary');
begin
  if not (v_people or v_money) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x order by x->>'pending' desc, x->>'created_at' desc)
      from (select jsonb_build_object(
                     'id', r.id, 'kind', r.kind, 'status', r.status, 'pending', (r.status = 'pending')::text, 'details', r.details,
                     'amount', r.amount, 'bill_path', r.bill_path, 'created_at', r.created_at, 'decided_at', r.decided_at,
                     'decide_note', r.decide_note, 'result', r.result,
                     'decided_by_name', coalesce((select t.name from public.admin_team t where t.user_id = r.decided_by),
                                                 (select z.name from public.sales_staff z where z.user_id = r.decided_by)),
                     'staff_id', r.staff_id, 'name', s.name, 'role', s.role, 'department', s.department,
                     'reports_to_name', (select z.name from public.sales_staff z where z.user_id::text = r.details->>'reports_to'),
                     'salary', (select p.base_monthly from public.payroll_people p where p.user_id = r.staff_id and v_money),
                     'advance_left', case when v_money then (select coalesce(sum(a.amount - public.payroll_advance_taken(a.id)), 0)
                                                               from public.payroll_advances a where a.user_id = r.staff_id) end) x
              from public.sales_requests r join public.sales_staff s on s.user_id = r.staff_id
             where ((r.kind = 'person' and v_people) or (r.kind <> 'person' and v_money))
               and (r.status = 'pending' or (p_done and r.created_at > now() - interval '90 days'))
             order by r.created_at desc
             limit 300) q), '[]'::jsonb);
end;
$fn$;

create or replace function public.admin_request_decide(p_id uuid, p_approve boolean, p_note text,
                                                       p_amount integer default null, p_months integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        record;
  v_name   text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_amount integer;
  v_months integer;
  v_per    integer;
  v_id     uuid;
  v_result jsonb;
begin
  select * into r from public.sales_requests x where x.id = p_id for update;
  if not found then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  perform public.admin_require(case r.kind when 'person' then 'people' else 'salary' end);
  if r.status <> 'pending' then
    raise exception 'this request was already decided' using errcode = '22023';
  end if;
  if p_approve is null then
    raise exception 'approve or not' using errcode = '22023';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'the note is too long' using errcode = '22023';
  end if;
  select s.name into v_name from public.sales_staff s where s.user_id = r.staff_id;
  if not p_approve then
    if length(coalesce(v_note, '')) < 3 then
      raise exception 'write why, the person sees it' using errcode = '22023';
    end if;
    update public.sales_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decide_note = v_note where id = p_id;
    perform public.admin_log('request_rejected', 'sales_request', coalesce(v_name, 'someone'),
      jsonb_build_object('kind', r.kind, 'amount', r.amount), null, v_note);
    return jsonb_build_object('status', 'rejected');
  end if;
  if r.kind = 'person' then
    raise exception 'approve a new person by adding them (Sales team then Add person)' using errcode = '22023';
  end if;
  v_amount := coalesce(p_amount, r.amount);
  if v_amount is null or v_amount < 1 or (r.kind = 'expense' and v_amount > r.amount) or v_amount > 1000000 then
    raise exception 'check the amount' using errcode = '22023';
  end if;
  if r.kind = 'advance' then
    v_months := coalesce(p_months, (r.details->>'months')::integer, 1);
    if v_months < 1 or v_months > 12 then
      raise exception 'pay it back over 1 to 12 months' using errcode = '22023';
    end if;
    v_per := ceil(v_amount::numeric / v_months)::integer;
    v_id := public.admin_payroll_advance_add(r.staff_id, v_amount, public.sales_today(), v_per,
              left('Asked in the CRM: ' || coalesce(r.details->>'why', ''), 200));
    v_result := jsonb_build_object('advance_id', v_id, 'amount', v_amount, 'per_month', v_per, 'months', v_months);
  else
    insert into public.payroll_expenses (user_id, request_id, amount, day, category, note, approved_by)
    values (r.staff_id, r.id, v_amount, (r.details->>'day')::date, r.details->>'category', left(r.details->>'note', 200), auth.uid())
    returning id into v_id;
    v_result := jsonb_build_object('expense_id', v_id, 'amount', v_amount);
    perform public.admin_log('salary_expense', 'salary', coalesce(v_name, 'someone'), null,
      jsonb_build_object('amount', v_amount, 'day', r.details->>'day', 'category', r.details->>'category'), v_note);
  end if;
  update public.sales_requests
     set status = 'approved', decided_by = auth.uid(), decided_at = now(), decide_note = v_note, result = v_result
   where id = p_id;
  return jsonb_build_object('status', 'approved', 'result', v_result);
end;
$fn$;

-- Approved expenses not yet on an approved or paid salary (Admin › Salary adds them).
create or replace function public.admin_payroll_expenses_open()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('salary');
  -- draft_month: the month whose draft already has it (shown only there).
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'user_id', e.user_id, 'amount', e.amount, 'day', e.day,
                                                        'category', e.category, 'note', e.note,
                                                        'draft_month', (select min(s.month) from public.payroll_slips s, jsonb_array_elements(s.lines) l
                                                                         where s.status = 'draft' and l->>'kind' = 'expense'
                                                                           and l->>'expense_id' = e.id::text)) order by e.day)
                     from public.payroll_expenses e where not public.payroll_expense_taken(e.id)), '[]'::jsonb);
end;
$fn$;

create or replace function public.admin_incentives()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('salary');
  return jsonb_build_object(
    'rule', coalesce((select st.value from public.sales_settings st where st.key = 'incentive'), '{}'::jsonb),
    'can_rule', public.admin_can('salary_approve'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('lead_id', i.lead_id, 'staff_id', i.staff_id, 'name', s.name, 'role', s.role,
               'department', s.department, 'shop', coalesce(ld.shop_name, 'A shop'), 'plan', i.plan, 'paid_amount', i.paid_amount,
               'incentive', i.incentive, 'basis', i.basis, 'won_at', i.won_at, 'due_at', i.due_at, 'status', i.status,
               'decided_at', i.decided_at, 'paid_at', i.paid_at, 'note', i.note,
               'in_salary', public.payroll_incentive_taken(i.lead_id, i.staff_id)) order by i.won_at desc)
        from public.sales_incentives i
        join public.sales_staff s on s.user_id = i.staff_id
        left join public.sales_leads ld on ld.id = i.lead_id
       where i.status in ('waiting', 'check', 'earned') or i.won_at > now() - interval '120 days'), '[]'::jsonb)
  );
end;
$fn$;

create or replace function public.admin_incentive_decide(p_lead uuid, p_staff uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  i      record;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_name text;
begin
  perform public.admin_require('salary');
  if coalesce(p_status, '') not in ('earned', 'cancelled') then
    raise exception 'earned or cancelled' using errcode = '22023';
  end if;
  select * into i from public.sales_incentives x where x.lead_id = p_lead and x.staff_id = p_staff for update;
  if not found then
    raise exception 'incentive not found' using errcode = 'P0002';
  end if;
  if not (i.status in ('check', 'waiting') or (i.status = 'earned' and p_status = 'cancelled')) then
    raise exception 'this incentive can no longer be changed' using errcode = '22023';
  end if;
  if public.payroll_incentive_taken(p_lead, p_staff) then
    raise exception 'it is in an approved salary already' using errcode = '22023';
  end if;
  if p_status = 'cancelled' and length(coalesce(v_note, '')) < 3 then
    raise exception 'write why, the person sees it' using errcode = '22023';
  end if;
  if length(coalesce(v_note, '')) > 300 then
    raise exception 'the note is too long' using errcode = '22023';
  end if;
  update public.sales_incentives
     set status = p_status, decided_at = now(), note = coalesce(v_note, note)
   where lead_id = p_lead and staff_id = p_staff;
  select s.name into v_name from public.sales_staff s where s.user_id = p_staff;
  perform public.admin_log('incentive_decided', 'salary', coalesce(v_name, 'someone'),
    jsonb_build_object('status', i.status, 'amount', i.incentive), jsonb_build_object('status', p_status), v_note);
end;
$fn$;

create or replace function public.admin_incentive_rule_save(p_rule jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old jsonb := coalesce((select st.value from public.sales_settings st where st.key = 'incentive'), '{}'::jsonb);
  v     jsonb := '{}'::jsonb;
  k     text;
  n     numeric;
begin
  perform public.admin_require('salary_approve');
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' then
    raise exception 'bad rule' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a short reason first' using errcode = '22023';
  end if;
  foreach k in array array['monthly', 'yearly', 'slab_after', 'slab_monthly', 'slab_yearly', 'hold_days', 'verifier_monthly', 'verifier_yearly'] loop
    if not (p_rule ? k) then
      raise exception '% is missing', k using errcode = '22023';
    end if;
    if jsonb_typeof(p_rule->k) <> 'number' then
      raise exception '% must be a number', k using errcode = '22023';
    end if;
    n := (p_rule->>k)::numeric;
    if n < 0 or n <> trunc(n) or (k = 'hold_days' and n > 120) or (k = 'slab_after' and n > 1000) or n > 100000 then
      raise exception '% is out of range', k using errcode = '22023';
    end if;
    v := v || jsonb_build_object(k, trunc(n)::integer);
  end loop;
  v := v || jsonb_build_object('per_paid', v->'monthly',
             'slab_monthly', greatest((v->>'slab_monthly')::integer, (v->>'monthly')::integer),
             'slab_yearly', greatest((v->>'slab_yearly')::integer, (v->>'yearly')::integer));
  if p_rule ? 'pay_day' then
    v := v || jsonb_build_object('pay_day', left(btrim(coalesce(p_rule->>'pay_day', '')), 80));
  end if;
  insert into public.sales_settings (key, value, updated_at) values ('incentive', v_old || v, now())
  on conflict (key) do update set value = public.sales_settings.value || v, updated_at = now();
  perform public.admin_log('incentive_rule', 'salary', 'incentive rule', v_old, v_old || v, p_reason);
  return v_old || v;
end;
$fn$;

-- The CRM no longer decides incentives.
create or replace function public.sales_incentive_set(p_lead uuid, p_status text, p_note text default null, p_staff uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  raise exception 'Incentives are confirmed in Admin now.' using errcode = '42501';
end;
$fn$;

-- CRM managers keep every setting except the incentive rule (part 5's rules,
-- with that one key taken out); the Ads & leads executive keeps ad spend.
drop policy if exists sales_settings_add on public.sales_settings;
create policy sales_settings_add on public.sales_settings
  for insert to authenticated
  with check ((public.sales_is_manager() and key <> 'incentive') or (public.sales_is_ads() and key = 'ad_spend'));

drop policy if exists sales_settings_edit on public.sales_settings;
create policy sales_settings_edit on public.sales_settings
  for update to authenticated
  using ((public.sales_is_manager() and key <> 'incentive') or (public.sales_is_ads() and key = 'ad_spend'))
  with check ((public.sales_is_manager() and key <> 'incentive') or (public.sales_is_ads() and key = 'ad_spend'));

-- The Admin log takes the new CRM people actions.
create or replace function public.admin_note(p_need text, p_action text, p_kind text, p_target text, p_after jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require(p_need);
  if p_action not in ('refund', 'password', 'reset_2step', 'person_added', 'purge_photos', 'crm_person_deleted',
                      'crm_person_added', 'crm_person_password') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'purge_photos' and p_need is distinct from 'delete' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action in ('crm_person_deleted', 'crm_person_added', 'crm_person_password') and p_need is distinct from 'people' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  perform public.admin_log(p_action, p_kind, p_target, null, p_after, p_reason);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Salary lines: an approved expense is paid back as an 'expense' line
--    (salary-forward.sql's two functions, with the expense added)
-- ---------------------------------------------------------------------------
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
    if k not in ('base', 'incentive', 'travel', 'advance', 'tax', 'expense') and not (p_manual_ok and k in ('bonus', 'deduction')) then
      raise exception 'a salary line of an unknown kind' using errcode = '22023';
    end if;
    if jsonb_typeof(l->'amount') <> 'number' or (l->>'amount') !~ '^-?[0-9]{1,7}$' then
      raise exception 'a salary line amount must be whole rupees' using errcode = '22023';
    end if;
    a := (l->>'amount')::integer;
    if (k in ('base', 'incentive', 'travel', 'bonus', 'expense') and a < 0) or (k in ('advance', 'tax', 'deduction') and a > 0) then
      raise exception 'a salary line has the wrong sign' using errcode = '22023';
    end if;
    if length(coalesce(l->>'label', '')) > 60 or length(coalesce(l->>'how', '')) > 300 or length(coalesce(l->>'by', '')) > 80 then
      raise exception 'a salary line text is too long' using errcode = '22023';
    end if;
    if k = 'advance' and coalesce(l->>'advance_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'an advance line needs its advance' using errcode = '22023';
    end if;
    if k = 'expense' and coalesce(l->>'expense_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'an expense line needs its expense' using errcode = '22023';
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

    -- Expenses: only approved ones of this person, at their amount, paid back once.
    for l in select x from jsonb_array_elements(v_lines) x where x->>'kind' = 'expense' loop
      if not exists (select 1 from public.payroll_expenses e
                      where e.id = (l->>'expense_id')::uuid and e.user_id = v_user
                        and e.amount = (l->>'amount')::integer and not public.payroll_expense_taken(e.id)) then
        raise exception 'An expense for % does not match an approved one. Reload and make the drafts again.', st.name using errcode = 'P0001';
      end if;
      if exists (select 1 from public.payroll_slips s2, jsonb_array_elements(s2.lines) l2
                  where s2.month <> v_from and s2.status = 'draft' and l2->>'kind' = 'expense' and l2->>'expense_id' = l->>'expense_id') then
        raise exception 'An expense for % is already in another month''s draft. Reload and make the drafts again.', st.name using errcode = 'P0001';
      end if;
    end loop;
    if (select count(*) from jsonb_array_elements(v_lines) x where x->>'kind' = 'expense')
       <> (select count(distinct x->>'expense_id') from jsonb_array_elements(v_lines) x where x->>'kind' = 'expense') then
      raise exception 'An expense for % is in twice.', st.name using errcode = 'P0001';
    end if;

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

-- Approving checks again that each expense is still unpaid (salary-forward.sql's
-- function with the expense check added), so it is never paid back twice.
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
    if exists (select 1 from jsonb_array_elements(s.lines) x
                where x->>'kind' = 'expense'
                  and (public.payroll_expense_taken((x->>'expense_id')::uuid)
                       or not exists (select 1 from public.payroll_expenses e
                                       where e.id = (x->>'expense_id')::uuid and e.user_id = s.user_id))) then
      raise exception 'An expense in the salary of % is paid back already. Make the drafts again.', s.name using errcode = 'P0001';
    end if;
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

-- ---------------------------------------------------------------------------
-- 6. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_staff_guard() from public, anon, authenticated;
revoke all on function public.payroll_expense_taken(uuid) from public, anon, authenticated;
revoke all on function public.payroll_check_lines(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.sales_request_person(text, text, text, text, text, uuid, date, text) from public, anon;
revoke all on function public.sales_request_advance(integer, integer, text) from public, anon;
revoke all on function public.sales_request_expense(text, integer, date, text, text) from public, anon;
revoke all on function public.sales_request_cancel(uuid) from public, anon;
revoke all on function public.admin_sales_team() from public, anon;
revoke all on function public.admin_sales_person_set(uuid, text, text, boolean, uuid, text) from public, anon;
revoke all on function public.admin_requests(boolean) from public, anon;
revoke all on function public.admin_request_decide(uuid, boolean, text, integer, integer) from public, anon;
revoke all on function public.admin_payroll_expenses_open() from public, anon;
revoke all on function public.admin_incentives() from public, anon;
revoke all on function public.admin_incentive_decide(uuid, uuid, text, text) from public, anon;
revoke all on function public.admin_incentive_rule_save(jsonb, text) from public, anon;
revoke all on function public.admin_note(text, text, text, text, jsonb, text) from public, anon;
revoke all on function public.admin_payroll_save_drafts(date, jsonb, text) from public, anon;
revoke all on function public.admin_payroll_approve(date, uuid[], text) from public, anon;
grant execute on function public.sales_request_person(text, text, text, text, text, uuid, date, text) to authenticated;
grant execute on function public.sales_request_advance(integer, integer, text) to authenticated;
grant execute on function public.sales_request_expense(text, integer, date, text, text) to authenticated;
grant execute on function public.sales_request_cancel(uuid) to authenticated;
grant execute on function public.admin_sales_team() to authenticated;
grant execute on function public.admin_sales_person_set(uuid, text, text, boolean, uuid, text) to authenticated;
grant execute on function public.admin_requests(boolean) to authenticated;
grant execute on function public.admin_request_decide(uuid, boolean, text, integer, integer) to authenticated;
grant execute on function public.admin_payroll_expenses_open() to authenticated;
grant execute on function public.admin_incentives() to authenticated;
grant execute on function public.admin_incentive_decide(uuid, uuid, text, text) to authenticated;
grant execute on function public.admin_incentive_rule_save(jsonb, text) to authenticated;
grant execute on function public.admin_note(text, text, text, text, jsonb, text) to authenticated;
grant execute on function public.admin_payroll_save_drafts(date, jsonb, text) to authenticated;
grant execute on function public.admin_payroll_approve(date, uuid[], text) to authenticated;

commit;
