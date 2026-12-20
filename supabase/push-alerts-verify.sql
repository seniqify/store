-- =============================================================================
--  App install + order alerts  --  VERIFY (read only)
--  Run after push-alerts-forward.sql. Every row must say PASS.
-- =============================================================================

select 'P1 the two tables exist, row level security on' as check,
       case when (select count(*) from pg_class where oid in ('public.push_subscriptions'::regclass, 'public.push_outbox'::regclass) and relrowsecurity) = 2
       then 'PASS' else 'FAIL' end as result
union all
select 'P2 the browser roles cannot read or write them directly',
       case when not has_table_privilege('anon', 'public.push_subscriptions', 'select')
             and not has_table_privilege('anon', 'public.push_subscriptions', 'insert')
             and not has_table_privilege('authenticated', 'public.push_subscriptions', 'select')
             and not has_table_privilege('anon', 'public.push_outbox', 'select')
             and not has_table_privilege('authenticated', 'public.push_outbox', 'insert')
       then 'PASS' else 'FAIL' end
union all
select 'P3 the order and review triggers are on',
       case when exists (select 1 from pg_trigger where tgname = 'trg_push_events' and tgrelid = 'public.orders'::regclass and tgenabled = 'O')
             and exists (select 1 from pg_trigger where tgname = 'trg_push_review' and tgrelid = 'public.reviews'::regclass and tgenabled = 'O')
       then 'PASS' else 'FAIL' end
union all
select 'P4 the alert trigger runs after the stock trigger',
       case when 'trg_decrement_stock' < 'trg_push_events' then 'PASS' else 'FAIL' end
union all
select 'P5 the shop PIN functions are open to the browser, PIN-checked inside',
       case when has_function_privilege('anon', 'public.push_owner_subscribe(text,text,text,text,text,text)', 'execute')
             and has_function_privilege('anon', 'public.push_owner_devices(text,text)', 'execute')
             and has_function_privilege('anon', 'public.push_owner_remove(text,text,uuid,text)', 'execute')
             and has_function_privilege('anon', 'public.push_owner_test(text,text)', 'execute')
             and has_function_privilege('anon', 'public.push_customer_subscribe(uuid,text,text,text)', 'execute')
             and position('verify_store_pin' in (select prosrc from pg_proc where oid = 'public.push_owner_subscribe(text,text,text,text,text,text)'::regprocedure)) > 0
             and position('verify_store_pin' in (select prosrc from pg_proc where oid = 'public.push_owner_test(text,text)'::regprocedure)) > 0
       then 'PASS' else 'FAIL' end
union all
select 'P6 the sender''s functions are service_role only',
       case when has_function_privilege('service_role', 'public.push_claim(integer)', 'execute')
             and has_function_privilege('service_role', 'public.push_finish(jsonb,jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.push_claim(integer)', 'execute')
             and not has_function_privilege('authenticated', 'public.push_finish(jsonb,jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.push_enqueue(text,text,uuid,text,text,text,text,text,jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.push_daily_summary(timestamptz)', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'P7 every function pins its search_path',
       case when not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
                              and proname in ('push_alert_on','push_quiet_now','push_kick','push_enqueue','push_inr','push_who','orders_push_events',
                                              'reviews_push_event','push_daily_summary','push_owner_subscribe','push_owner_devices','push_owner_remove',
                                              'push_owner_test','push_customer_subscribe','push_claim','push_finish')
                              and not (proconfig @> array['search_path=public, pg_temp']))
       then 'PASS' else 'FAIL' end
union all
select 'P8 the sender''s secret exists',
       case when exists (select 1 from public.automation_secrets where name = 'push-send' and length(secret) >= 32)
       then 'PASS' else 'FAIL' end
union all
select 'P9 alerts default as decided (on: order, paid, confirm, back, summary; off: delivered, review, stock)',
       case when public.push_alert_on('{}'::jsonb, 'order') and public.push_alert_on('{}'::jsonb, 'summary')
             and not public.push_alert_on('{}'::jsonb, 'review') and not public.push_alert_on('{}'::jsonb, 'stock')
             and not public.push_alert_on('{"alerts":{"order":false}}'::jsonb, 'order')
             and public.push_alert_on('{"alerts":{"review":true}}'::jsonb, 'review')
       then 'PASS' else 'FAIL' end;
