-- =============================================================================
--  Advance payment, part 3  --  VERIFY (read only)
--  Run after advance-part3-forward.sql. Every row must say PASS.
-- =============================================================================

select 'A1 facts feed returns the 16 columns then the 5 advance columns' as check,
       case when pg_get_function_result('public.get_store_order_facts(text,text)'::regprocedure) =
         'TABLE(id uuid, created_at timestamp with time zone, status text, payment_method text, total numeric, paid boolean, paid_at timestamp with time zone, paid_via text, payment_ref text, payment_link_id text, awb text, courier text, shipment_status text, shipment_outcome text, delivered_at timestamp with time zone, returned_at timestamp with time zone, advance_due numeric, advance_paid numeric, advance_paid_at timestamp with time zone, advance_refunded numeric, advance_refunded_at timestamp with time zone)'
       then 'PASS' else 'FAIL' end as result
union all
select 'A2 facts feed source is this PR''s',
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc
                   where oid = 'public.get_store_order_facts(text,text)'::regprocedure) = '126e9473058183b782911dc6942eb737'
       then 'PASS' else 'FAIL' end
union all
select 'A3 facts feed: anon, authenticated, service_role may call it; PUBLIC may not',
       case when has_function_privilege('anon', 'public.get_store_order_facts(text,text)', 'execute')
             and has_function_privilege('authenticated', 'public.get_store_order_facts(text,text)', 'execute')
             and has_function_privilege('service_role', 'public.get_store_order_facts(text,text)', 'execute')
             and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                              where p.oid = 'public.get_store_order_facts(text,text)'::regprocedure and a.grantee = 0)
       then 'PASS' else 'FAIL' end
union all
select 'A4 facts feed is security definer with a pinned search_path',
       case when (select prosecdef and proconfig @> array['search_path=public, pg_temp'] from pg_proc
                   where oid = 'public.get_store_order_facts(text,text)'::regprocedure)
       then 'PASS' else 'FAIL' end
union all
select 'A5 facts feed still sends no customer details',
       case when pg_get_function_result('public.get_store_order_facts(text,text)'::regprocedure)
                 !~ '(customer_|destination|pincode|notes|items|confirm_token|phone)'
       then 'PASS' else 'FAIL' end
union all
select 'B1 the reminder claim takes the languages; the one-argument claim is gone',
       case when to_regprocedure('public.advance_remind_claim(uuid,text[])') is not null
             and to_regprocedure('public.advance_remind_claim(uuid)') is null
       then 'PASS' else 'FAIL' end
union all
select 'B2 the reminder claim source is this PR''s',
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc
                   where oid = to_regprocedure('public.advance_remind_claim(uuid,text[])')) = '361c97b086b7162958b7e93c66992556'
       then 'PASS' else 'FAIL' end
union all
select 'B3 only service_role may claim a reminder',
       case when has_function_privilege('service_role', 'public.advance_remind_claim(uuid,text[])', 'execute')
             and not has_function_privilege('anon', 'public.advance_remind_claim(uuid,text[])', 'execute')
             and not has_function_privilege('authenticated', 'public.advance_remind_claim(uuid,text[])', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'B4 the reminder schedule is still on',
       case when exists (select 1 from cron.job where jobname = 'pocketlink-advance-remind' and active)
       then 'PASS' else 'FAIL' end;
