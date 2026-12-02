-- ===========================================================================
--  Sales CRM: first sign-in  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'F1 sales_staff.must_change_password exists, not null, default false' as check_name,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'must_change_password'
                            and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false')
            then 'PASS' else 'FAIL' end as result
union all
select 'F2 sales_staff.password_changed_at exists',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'password_changed_at'
                            and data_type = 'timestamp with time zone')
            then 'PASS' else 'FAIL' end
union all
select 'F3 sales_temp_passwords has row security on',
       case when exists (select 1 from pg_class where oid = 'public.sales_temp_passwords'::regclass and relrowsecurity)
            then 'PASS' else 'FAIL' end
union all
select 'F4 the app (anon, authenticated) cannot read sales_temp_passwords',
       case when not has_table_privilege('anon', 'public.sales_temp_passwords', 'select')
             and not has_table_privilege('authenticated', 'public.sales_temp_passwords', 'select')
            then 'PASS' else 'FAIL' end
union all
select 'F5 only the service role can require a new password',
       case when has_function_privilege('service_role', 'public.sales_require_new_password(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_require_new_password(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.sales_require_new_password(uuid)', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'F6 signed-in people (not visitors) can report a changed password',
       case when has_function_privilege('authenticated', 'public.sales_password_changed()', 'execute')
             and not has_function_privilege('anon', 'public.sales_password_changed()', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'F7 both functions are security definer with a fixed search_path',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.proname in ('sales_require_new_password', 'sales_password_changed')
                     and p.prosecdef and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%') = 2
            then 'PASS' else 'FAIL' end
union all
select 'F8 people already on the team are not asked to change',
       case when not exists (select 1 from public.sales_staff s
                              where s.must_change_password
                                and not exists (select 1 from public.sales_temp_passwords t where t.user_id = s.user_id))
            then 'PASS' else 'FAIL' end;
