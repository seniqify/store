-- ===========================================================================
--  Sales CRM: leave v2 and salary rules  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'L1 sales_leave has half, notes and cancelled' as check_name,
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'sales_leave'
                   and column_name in ('half', 'decide_note', 'cancelled_by', 'cancelled_at', 'cancel_note')) = 5
             and exists (select 1 from pg_constraint where conrelid = 'public.sales_leave'::regclass and conname = 'sales_leave_half_check')
             and pg_get_constraintdef((select oid from pg_constraint where conrelid = 'public.sales_leave'::regclass and conname = 'sales_leave_status_check')) like '%cancelled%'
            then 'PASS' else 'FAIL' end as result
union all
select 'L2 the app reads leave but cannot write it directly',
       case when has_table_privilege('authenticated', 'public.sales_leave', 'select')
             and not has_table_privilege('authenticated', 'public.sales_leave', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_leave', 'update')
             and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sales_leave'
                              and policyname in ('sales_leave_ask', 'sales_leave_decide'))
            then 'PASS' else 'FAIL' end
union all
select 'L3 attendance is changed only through sales_day_set',
       case when not has_table_privilege('authenticated', 'public.sales_attendance', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_attendance', 'update')
             and has_table_privilege('authenticated', 'public.sales_attendance', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'L4 sales_day_changes: row security on, read-only, visitors shut out',
       case when (select relrowsecurity from pg_class where oid = 'public.sales_day_changes'::regclass)
             and has_table_privilege('authenticated', 'public.sales_day_changes', 'select')
             and not has_table_privilege('authenticated', 'public.sales_day_changes', 'insert')
             and not has_table_privilege('anon', 'public.sales_day_changes', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'L5 the new functions run as their owner with a fixed search path',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef
                     and p.proname in ('sales_leave_ask', 'sales_leave_decide', 'sales_leave_cancel', 'sales_day_set',
                                       'admin_payroll_left_save', 'sales_leave_book', 'sales_month_closed')
                     and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%') = 7
            then 'PASS' else 'FAIL' end
union all
select 'L6 visitors cannot call them; signed-in people can (the functions check who)',
       case when not has_function_privilege('anon', 'public.sales_leave_ask(date, date, text, text)', 'execute')
             and not has_function_privilege('anon', 'public.sales_leave_book(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.sales_day_set(uuid, date, text, text)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_leave_decide(uuid, boolean, text)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_leave_cancel(uuid, text)', 'execute')
             and has_function_privilege('authenticated', 'public.admin_payroll_left_save(uuid, date, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_month_closed(uuid, date, date)', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'L7 the rules have their new defaults',
       case when (public.payroll_settings_get() ? 'leave_back_days')
             and (public.payroll_settings_get() ? 'half_day_leave')
             and (public.payroll_settings_get() ? 'off_comp')
            then 'PASS' else 'FAIL' end
union all
select 'L8 payroll_people has the last working day, never before joining',
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payroll_people' and column_name = 'left_on')
             and exists (select 1 from pg_constraint where conrelid = 'public.payroll_people'::regclass and conname = 'payroll_people_left_check')
            then 'PASS' else 'FAIL' end
union all
select 'L9 the month inputs carry halves, first work and leavers',
       case when (select prosrc from pg_proc where oid = 'public.admin_payroll_inputs(date)'::regprocedure) like '%first_work_at%'
             and (select prosrc from pg_proc where oid = 'public.admin_payroll_inputs(date)'::regprocedure) like '%''half'', l.half%'
             and (select prosrc from pg_proc where oid = 'public.admin_payroll_inputs(date)'::regprocedure) like '%p.left_on >= v_from%'
            then 'PASS' else 'FAIL' end
union all
select 'L10 no leave row is left in a state the screens do not know',
       case when not exists (select 1 from public.sales_leave where status not in ('pending', 'approved', 'rejected', 'cancelled'))
            then 'PASS' else 'FAIL' end;
