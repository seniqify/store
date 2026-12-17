-- Read-only checks after site-meta-forward.sql. Every line must say PASS.
select 'M1 the log table is there, server only' as check,
       case when to_regclass('public.sales_meta_events') is not null
             and (select relrowsecurity from pg_class where oid = 'public.sales_meta_events'::regclass)
             and not has_table_privilege('anon', 'public.sales_meta_events', 'select')
             and not has_table_privilege('authenticated', 'public.sales_meta_events', 'select') then 'PASS' else 'FAIL' end as result
union all select 'M2 a browser cannot ask for or mark sales',
       case when not has_function_privilege('anon', 'public.sales_meta_due(integer)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_meta_due(integer)', 'execute')
             and not has_function_privilege('anon', 'public.sales_meta_result(uuid, uuid, text, text)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_meta_result(uuid, uuid, text, text)', 'execute') then 'PASS' else 'FAIL' end
union all select 'M3 the server can', case when has_function_privilege('service_role', 'public.sales_meta_due(integer)', 'execute') and has_function_privilege('service_role', 'public.sales_meta_result(uuid, uuid, text, text)', 'execute') then 'PASS' else 'FAIL' end
union all select 'M4 the job has its own secret', case when exists (select 1 from public.automation_secrets where name = 'site-meta' and length(secret) >= 48) then 'PASS' else 'FAIL' end
union all select 'M5 nothing was added to payments or leads (no trigger)', case when not exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid where p.proname like 'sales_meta%') then 'PASS' else 'FAIL' end
union all select 'M6 it runs', case when (select count(*) from public.sales_meta_due(5)) >= 0 then 'PASS' else 'FAIL' end;
