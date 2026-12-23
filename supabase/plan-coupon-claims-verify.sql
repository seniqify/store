-- PocketLink promo codes: once per number  --  VERIFY (read only). Every row PASS.
select 'C1 the claims table exists, with row security on' as check_name,
       case when (select relrowsecurity from pg_class where oid = to_regclass('public.plan_coupon_claims')) then 'PASS' else 'FAIL' end as result
union all
select 'C2 browsers cannot read or write the table directly',
       case when not has_table_privilege('anon', 'public.plan_coupon_claims', 'select')
             and not has_table_privilege('anon', 'public.plan_coupon_claims', 'insert')
             and not has_table_privilege('authenticated', 'public.plan_coupon_claims', 'select')
       then 'PASS' else 'FAIL' end
union all
select 'C3 the checkout may call claim_plan_coupon',
       case when has_function_privilege('anon', 'public.claim_plan_coupon(text,text)', 'execute') then 'PASS' else 'FAIL' end
union all
select 'C4 claim_plan_coupon is security definer with a pinned search_path',
       case when (select prosecdef and proconfig @> array['search_path=public, pg_temp'] from pg_proc
                   where oid = to_regprocedure('public.claim_plan_coupon(text,text)')) then 'PASS' else 'FAIL' end;
