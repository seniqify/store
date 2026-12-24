-- Verifier for shop-rules-2-forward.sql. READ-ONLY: one SELECT. Every row PASS.
with want(sig, body) as (values
    ('public.stores_signup_plan()', '23ba0860709772b934b7d47ee7e06df2'),
    ('public.shop_public_config(jsonb)', '5a4da252a90627a91634e3339a10412c')
)
select 'Q1 ' || w.sig as check, case when md5(replace(p.prosrc, chr(13), '')) = w.body then 'PASS' else 'FAIL' end as result
  from want w left join pg_proc p on p.oid = to_regprocedure(w.sig)
union all
select 'Q2 a new shop goes through both sign-up rules, in order',
       case when (select array_agg(t.tgname::text order by t.tgname) from pg_trigger t where t.tgrelid = 'public.stores'::regclass
                   and t.tgname in ('stores_signup_gate', 'stores_signup_plan') and t.tgenabled <> 'D')
                 = array['stores_signup_gate', 'stores_signup_plan'] then 'PASS' else 'FAIL' end
union all
select 'Q3 only the server may call ' || p.oid::regprocedure::text,
       case when has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') then 'FAIL' else 'PASS' end
  from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('upgrade_store_plan', 'meta_capi_claim', 'meta_capi_mark', 'meta_snapshot_tick', 'stores_signup_plan')
union all
select 'Q4 no page touches ' || t,
       case when has_table_privilege('anon', t, 'select,insert,update,delete') or has_table_privilege('authenticated', t, 'select,insert,update,delete')
              or exists (select 1 from pg_policies y where y.schemaname = 'public' and 'public.' || y.tablename = t) then 'FAIL' else 'PASS' end
  from unnest(array['public.pending_signups', 'public.otp_codes', 'public.store_payment_accounts', 'public.store_shipping_accounts', 'public.store_whatsapp']) t
union all
select 'Q5 a photo, once saved, is not replaced',
       case when exists (select 1 from pg_policies y where y.schemaname = 'storage' and y.tablename = 'objects' and y.cmd in ('UPDATE', 'DELETE', 'ALL')
                          and coalesce(y.qual, '') like '%product-images%') then 'FAIL' else 'PASS' end
union all
select 'Q6 no shop shows its private part or an office note',
       case when exists (select 1 from public.stores s where s.public_config ?| array['ownerPhone', 'billingNote', 'managedBy']
                          or public.shop_private(s.public_config) <> '{"products": {}}'::jsonb) then 'FAIL' else 'PASS' end
union all
select 'Q7 everything else a shop shows is unchanged',
       case when exists (select 1 from public.stores s
                          where public.shop_keep_private(s.public_config, s.config) is distinct from (s.config - array['ownerPhone', 'billingNote', 'managedBy']))
            then 'FAIL' else 'PASS' end
union all
select 'Q8 a page can still open a shop, place an order and count a visit',
       case when has_column_privilege('anon', 'public.stores', 'public_config', 'select') and has_table_privilege('anon', 'public.stores', 'insert')
             and has_table_privilege('anon', 'public.orders', 'insert') and has_table_privilege('anon', 'public.store_views', 'insert')
             and has_table_privilege('anon', 'public.ai_searches', 'insert') and has_table_privilege('anon', 'public.mobile_products', 'select')
             and has_function_privilege('anon', 'public.shop_public_config(jsonb)', 'execute')
             and not has_column_privilege('anon', 'public.stores', 'config', 'select')
             and not has_table_privilege('anon', 'public.orders', 'update') then 'PASS' else 'FAIL' end
order by 1;
