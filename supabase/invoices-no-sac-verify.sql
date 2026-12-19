-- After invoices-no-sac-forward.sql. Every line must say PASS.
select 'N1 a missing SAC code no longer blocks invoices' as check,
       case when position('SAC' in pg_get_functiondef('public.pl_seller_missing()'::regprocedure)) = 0 then 'PASS' else 'FAIL' end as result
union all select 'N2 the other details are still required',
       case when pg_get_functiondef('public.pl_seller_missing()'::regprocedure) like '%GSTIN%' and pg_get_functiondef('public.pl_seller_missing()'::regprocedure) like '%legal name%' and pg_get_functiondef('public.pl_seller_missing()'::regprocedure) like '%invoice prefix%' then 'PASS' else 'FAIL' end
union all select 'N3 a typed code must still be 6 digits', case when pg_get_functiondef('public.admin_pl_seller_set(jsonb, text)'::regprocedure) like '%[0-9]{6}%' then 'PASS' else 'FAIL' end
union all select 'N4 nothing missing now', case when cardinality(public.pl_seller_missing()) = 0 then 'PASS' else 'FAIL: ' || array_to_string(public.pl_seller_missing(), ', ') end
union all select 'N5 a browser still cannot read it', case when not has_function_privilege('anon', 'public.pl_seller_missing()', 'execute') and not has_function_privilege('authenticated', 'public.pl_seller_missing()', 'execute') then 'PASS' else 'FAIL' end;
