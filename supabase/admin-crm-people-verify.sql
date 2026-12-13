-- ===========================================================================
--  Admin: manage the Sales CRM team  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'C1 admin_people lists CRM people with their id and leaves out deleted ones' as check_name,
       case when position('s.deleted_at is null' in pg_get_functiondef('public.admin_people()'::regprocedure)) > 0
             and position('''user_id'', s.user_id' in pg_get_functiondef('public.admin_people()'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end as result
union all
select 'C2 admin_note accepts crm_person_deleted and still the older actions',
       case when position('crm_person_deleted' in pg_get_functiondef('public.admin_note(text, text, text, text, jsonb, text)'::regprocedure)) > 0
             and position('purge_photos' in pg_get_functiondef('public.admin_note(text, text, text, text, jsonb, text)'::regprocedure)) > 0
            then 'PASS' else 'FAIL' end
union all
select 'C3 admin_sales_set_active is security definer with a fixed search_path',
       case when exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                          where n.nspname = 'public' and p.proname = 'admin_sales_set_active' and p.prosecdef
                            and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%')
            then 'PASS' else 'FAIL' end
union all
select 'C4 signed-in people may call it (the role check is inside), visitors may not',
       case when has_function_privilege('authenticated', 'public.admin_sales_set_active(uuid, boolean, text)', 'execute')
             and not has_function_privilege('anon', 'public.admin_sales_set_active(uuid, boolean, text)', 'execute')
             and not has_function_privilege('anon', 'public.admin_people()', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'C5 the CRM still has an active manager',
       case when exists (select 1 from public.sales_staff where role = 'manager' and active and deleted_at is null)
            then 'PASS' else 'FAIL' end;
