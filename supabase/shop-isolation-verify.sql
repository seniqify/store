-- Read-only. Run after shop-isolation-forward.sql: every S row PASS.
with c(id, what, ok) as (
  select 'S1', 'an order from a browser can not say it is delivered or booked',
         exists (select 1 from pg_trigger where tgrelid = 'public.orders'::regclass and tgname = 'orders_browser_guard' and tgenabled <> 'D')
         and (select not p.prosecdef from pg_proc p where p.oid = to_regprocedure('public.orders_browser_guard()'))
  union all select 'S2', 'it runs before the payment automation',
         not exists (select 1 from pg_trigger where tgrelid = 'public.orders'::regclass and tgname in ('orders_insert_guard', 'orders_payment_automation') and tgname < 'orders_browser_guard')
  union all select 'S3', 'visit numbers need the key',
         has_function_privilege('anon', to_regprocedure('public.get_store_view_stats(text,text)'), 'execute')
         and not has_function_privilege('anon', to_regprocedure('public.get_store_view_stats(text)'), 'execute')
  union all select 'S4', 'the checkout can still place an order, count a visit and record a choice',
         has_table_privilege('anon', 'public.orders', 'insert') and has_table_privilege('anon', 'public.store_views', 'insert')
         and has_function_privilege('anon', 'public.record_whatsapp_consent(text,text,boolean,text)', 'execute')
  union all select 'S5', 'a browser without sign-in has no read on orders or visits',
         not has_table_privilege('anon', 'public.orders', 'select') and not has_table_privilege('anon', 'public.store_views', 'select')
  union all select 'S6', 'WhatsApp choices are counted per address',
         (select prosrc like '%request_ip()%' from pg_proc where oid = to_regprocedure('public.record_whatsapp_consent(text,text,boolean,text)'))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from c order by 1;
