-- crm-manager-log-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Sales CRM part 8 (2026-12-10): a manager marks a late day present; Admin sees what managers did.

select 'manager log function is there, runs as its owner, fixed search path' as check_name,
       case when exists (select 1 from pg_proc where oid = 'public.admin_manager_log(date, date, uuid, text)'::regprocedure
                           and prosecdef and proconfig::text like '%search_path=public, pg_temp%') then 'PASS' else 'FAIL' end as result
union all
select 'only signed-in people can call it (and it checks Admin rights inside)',
       case when not has_function_privilege('anon', 'public.admin_manager_log(date, date, uuid, text)', 'execute')
             and has_function_privilege('authenticated', 'public.admin_manager_log(date, date, uuid, text)', 'execute')
             and position('admin_can(''people'')' in pg_get_functiondef('public.admin_manager_log(date, date, uuid, text)'::regprocedure)) > 0
             and position('admin_can(''salary'')' in pg_get_functiondef('public.admin_manager_log(date, date, uuid, text)'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end
union all
select 'the day-change log cannot be edited or deleted from the CRM',
       case when not has_table_privilege('authenticated', 'public.sales_day_changes', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_day_changes', 'update')
             and not has_table_privilege('authenticated', 'public.sales_day_changes', 'delete')
             and not has_table_privilege('anon', 'public.sales_day_changes', 'select') then 'PASS' else 'FAIL' end
union all
select 'days and leave change only through the functions that log them',
       case when not has_table_privilege('authenticated', 'public.sales_attendance', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_attendance', 'update')
             and not has_table_privilege('authenticated', 'public.sales_attendance', 'delete')
             and not has_table_privilege('authenticated', 'public.sales_leave', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_leave', 'update')
             and not has_table_privilege('authenticated', 'public.sales_leave', 'delete') then 'PASS' else 'FAIL' end
union all
select 'marking a day still needs a manager, a reason, and never their own day',
       case when position('sales_manages(p_staff)' in pg_get_functiondef('public.sales_day_set(uuid, date, text, text)'::regprocedure)) > 0
             and position('nobody changes their own day' in pg_get_functiondef('public.sales_day_set(uuid, date, text, text)'::regprocedure)) > 0
             and position('write why' in pg_get_functiondef('public.sales_day_set(uuid, date, text, text)'::regprocedure)) > 0
             and position('insert into public.sales_day_changes' in pg_get_functiondef('public.sales_day_set(uuid, date, text, text)'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end;
