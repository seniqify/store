-- crm-multi-dept-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Sales CRM part 10 (2026-12-10): a manager can run more than one department.

select 'managers can have departments, kept tidy by a check' as check_name,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'departments')
             and exists (select 1 from pg_constraint where conname = 'sales_staff_departments_check') then 'PASS' else 'FAIL' end as result
union all
select 'a manager acts on every department they run',
       case when position('me.departments' in pg_get_functiondef('public.sales_manages(uuid)'::regprocedure)) > 0
             and position('me.departments' in pg_get_functiondef('public.sales_manages_lead(uuid, uuid, uuid)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'Ads & leads rules ask "runs Ads & leads", not "the one department"',
       case when (select count(*) from pg_policies where policyname in ('sales_lead_events_read', 'sales_settings_add', 'sales_settings_edit')
                    and (coalesce(qual, '') || coalesce(with_check, '')) like '%sales_runs_dept%') = 3
             and (select count(*) from pg_policies where (coalesce(qual, '') || coalesce(with_check, '')) like '%sales_my_department%') = 0
             and position('sales_runs_dept' in pg_get_functiondef('public.sales_lead_feed(timestamp with time zone)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'only Admin (people) sets departments',
       case when position('admin_require(''people'')' in pg_get_functiondef('public.admin_sales_manager_departments(uuid, text[], text)'::regprocedure)) > 0
             and not has_function_privilege('anon', 'public.admin_sales_manager_departments(uuid, text[], text)', 'execute')
             and position('new.departments' in pg_get_functiondef('public.sales_staff_guard()'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'one department (or every) resets the list; bosses and requests know all departments',
       case when position('departments = null' in pg_get_functiondef('public.admin_sales_person_set(uuid, text, text, boolean, uuid, text)'::regprocedure)) > 0
             and position('m.departments' in pg_get_functiondef('public.admin_sales_person_set(uuid, text, text, boolean, uuid, text)'::regprocedure)) > 0
             and position('me.departments' in pg_get_functiondef('public.sales_request_person(text, text, text, text, text, uuid, date, text)'::regprocedure)) > 0
             and position('''departments''' in pg_get_functiondef('public.admin_sales_team()'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'every manager''s departments are tidy',
       case when not exists (select 1 from public.sales_staff where departments is not null and (role <> 'manager' or department is distinct from departments[1])) then 'PASS' else 'FAIL' end;
