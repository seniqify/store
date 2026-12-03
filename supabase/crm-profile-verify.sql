-- ===========================================================================
--  Sales CRM: the full employee profile  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'E1 sales_staff.reports_to exists, never yourself' as check_name,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'reports_to')
             and exists (select 1 from pg_constraint where conrelid = 'public.sales_staff'::regclass and conname = 'sales_staff_reports_not_self')
            then 'PASS' else 'FAIL' end as result
union all
select 'E2 sales_staff_private: row security on, visitors cannot read it',
       case when (select relrowsecurity from pg_class where oid = 'public.sales_staff_private'::regclass)
             and not has_table_privilege('anon', 'public.sales_staff_private', 'select')
             and not has_table_privilege('authenticated', 'public.sales_staff_private', 'delete')
            then 'PASS' else 'FAIL' end
union all
select 'E3 private details: read by managers or the person, written by managers',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'sales_staff_private'
                   and policyname in ('sales_private_read', 'sales_private_add', 'sales_private_edit')) = 3
            then 'PASS' else 'FAIL' end
union all
select 'E4 payroll_people has the bank columns and their check',
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'payroll_people'
                   and column_name in ('bank_holder', 'bank_account', 'bank_ifsc', 'bank_name', 'upi')) = 5
             and exists (select 1 from pg_constraint where conrelid = 'public.payroll_people'::regclass and conname = 'payroll_people_bank_ok')
            then 'PASS' else 'FAIL' end
union all
select 'E5 the app still cannot read payroll_people directly',
       case when not has_table_privilege('authenticated', 'public.payroll_people', 'select')
             and not has_table_privilege('anon', 'public.payroll_people', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'E6 new functions: security definer, fixed search_path',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef
                     and p.proname in ('sales_my_profile_save', 'admin_payroll_person_get', 'admin_payroll_bank_save', 'sales_team_pay_status', 'sales_my_pay', 'sales_private_stamp')
                     and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%') = 6
            then 'PASS' else 'FAIL' end
union all
select 'E7 signed-in people may call them (checks are inside), visitors may not',
       case when has_function_privilege('authenticated', 'public.admin_payroll_bank_save(uuid, text, text, text, text, text, text)', 'execute')
             and not has_function_privilege('anon', 'public.admin_payroll_bank_save(uuid, text, text, text, text, text, text)', 'execute')
             and not has_function_privilege('anon', 'public.sales_my_profile_save(date, text, text, text)', 'execute')
             and not has_function_privilege('anon', 'public.sales_team_pay_status()', 'execute')
             and not has_function_privilege('anon', 'public.admin_payroll_person_get(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_private_stamp()', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'E8 bank saving needs the Owner right; reading needs the salary right',
       case when position('admin_require(''salary_approve'')' in pg_get_functiondef('public.admin_payroll_bank_save(uuid, text, text, text, text, text, text)'::regprocedure)) > 0
             and position('admin_require(''salary'')' in pg_get_functiondef('public.admin_payroll_person_get(uuid)'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end
union all
select 'E9 sales_my_pay shows the person their own account as the last 4 digits',
       case when position('payroll_mask(p.bank_account)' in pg_get_functiondef('public.sales_my_pay()'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end
union all
select 'E10 document bucket is private with its three rules',
       case when exists (select 1 from storage.buckets where id = 'sales-docs' and not public)
             and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and policyname in ('sales_docs_upload', 'sales_docs_view', 'sales_docs_remove')) = 3
            then 'PASS' else 'FAIL' end;
