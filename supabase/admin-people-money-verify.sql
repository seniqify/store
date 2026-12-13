-- ===========================================================================
--  Admin runs people and money (part 1)  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'P1 sales_staff has department and team_lead; everyone but managers has a department' as check_name,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'department')
             and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'team_lead')
             and not exists (select 1 from public.sales_staff where role <> 'manager' and department is null and deleted_at is null)
            then 'PASS' else 'FAIL' end as result
union all
select 'P2 department, role, reports to and on/off are guarded (Admin only)',
       case when exists (select 1 from pg_trigger where tgrelid = 'public.sales_staff'::regclass and tgname = 'sales_staff_guard' and not tgisinternal)
             and not (select prosecdef from pg_proc where oid = 'public.sales_staff_guard()'::regprocedure)
            then 'PASS' else 'FAIL' end
union all
select 'P3 sales_requests: row security on, the app only reads its own',
       case when (select relrowsecurity from pg_class where oid = 'public.sales_requests'::regclass)
             and has_table_privilege('authenticated', 'public.sales_requests', 'select')
             and not has_table_privilege('authenticated', 'public.sales_requests', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_requests', 'update')
             and not has_table_privilege('anon', 'public.sales_requests', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'P4 payroll_expenses is closed to app logins',
       case when (select relrowsecurity from pg_class where oid = 'public.payroll_expenses'::regclass)
             and not has_table_privilege('authenticated', 'public.payroll_expenses', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'P5 the bills bucket is private with its two policies',
       case when exists (select 1 from storage.buckets where id = 'sales-bills' and not public)
             and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and policyname in ('sales_bills_add', 'sales_bills_view')) = 2
            then 'PASS' else 'FAIL' end
union all
select 'P6 the new functions run as their owner; visitors cannot call them',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef
                     and p.proname in ('sales_request_person', 'sales_request_advance', 'sales_request_expense', 'sales_request_cancel',
                                       'admin_sales_team', 'admin_sales_person_set', 'admin_requests', 'admin_request_decide',
                                       'admin_payroll_expenses_open', 'admin_incentives', 'admin_incentive_decide', 'admin_incentive_rule_save')) = 12
             and not has_function_privilege('anon', 'public.admin_requests(boolean)', 'execute')
             and not has_function_privilege('anon', 'public.sales_request_advance(integer, integer, text)', 'execute')
             and has_function_privilege('authenticated', 'public.admin_request_decide(uuid, boolean, text, integer, integer)', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'P7 the CRM can no longer decide incentives or write their rule',
       case when (select prosrc from pg_proc where oid = 'public.sales_incentive_set(uuid, text, text, uuid)'::regprocedure) like '%confirmed in Admin%'
             and (select pg_get_expr(polwithcheck, polrelid) from pg_policy where polrelid = 'public.sales_settings'::regclass and polname = 'sales_settings_edit') like '%incentive%'
            then 'PASS' else 'FAIL' end
union all
select 'P8 salary lines take an approved expense, checked when drafts are saved',
       case when (select prosrc from pg_proc where oid = 'public.payroll_check_lines(jsonb, boolean)'::regprocedure) like '%expense_id%'
             and (select prosrc from pg_proc where oid = 'public.admin_payroll_save_drafts(date, jsonb, text)'::regprocedure) like '%payroll_expense_taken%'
            then 'PASS' else 'FAIL' end
union all
select 'P9 the Admin log takes the CRM people actions',
       case when (select prosrc from pg_proc where oid = 'public.admin_note(text, text, text, text, jsonb, text)'::regprocedure) like '%crm_person_added%'
            then 'PASS' else 'FAIL' end;
