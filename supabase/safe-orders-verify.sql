-- Verifier for safe-orders-forward.sql + safe-orders-schedule.sql. READ-ONLY.
-- Every row PASS (S7 only after the schedule).
select 'S1 orders has price_check and price_expected' as check,
       case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name in ('price_check', 'price_expected')) = 2 then 'PASS' else 'FAIL' end as result
union all select 'S2 only the known answers are allowed',
       case when exists (select 1 from pg_constraint where conname = 'orders_price_check_known' and conrelid = 'public.orders'::regclass) then 'PASS' else 'FAIL' end
union all select 'S3 a new order starts unchecked, placed now',
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.orders_insert_guard()')) = 'ace54a20b6e44bfb3f4626e0f4d72957' then 'PASS' else 'FAIL' end
union all select 'S4 the guard is still on the table',
       case when exists (select 1 from pg_trigger where tgname = 'orders_insert_guard' and tgrelid = 'public.orders'::regclass and tgenabled = 'O') then 'PASS' else 'FAIL' end
union all select 'S5 order_check_kick is the server''s only',
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.order_check_kick()')) = '67c163f1a56646167436bd20ab613a4a'
             and not has_function_privilege('anon', 'public.order_check_kick()', 'execute')
             and not has_function_privilege('authenticated', 'public.order_check_kick()', 'execute') then 'PASS' else 'FAIL' end
union all select 'S6 the shared secret is set',
       case when exists (select 1 from public.automation_secrets where name = 'order-check' and length(secret) >= 40) then 'PASS' else 'FAIL' end
union all select 'S7 the timer runs every minute',
       case when (select count(*) from cron.job where jobname = 'pocketlink-order-check' and schedule = '* * * * *' and active) = 1 then 'PASS' else 'FAIL' end
order by 1;
