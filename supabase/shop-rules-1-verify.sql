-- Verifier for shop-rules-1-forward.sql. READ-ONLY: one SELECT. Every row PASS.
with want(sig, body) as (values
    ('public.plan_code_check(text)', 'bc49a2e777a37172ecb1db1c133ce389'),
    ('public.plan_code_claim(text,text)', '025ff7bb843f07427f15642bac6f8333'),
    ('public.plan_end_of(jsonb)', '962058a4e4049077dcf69729bc13f530'),
    ('public.pending_signup_get(text)', '209594d462b6095a366a1ce13c52dfb0'),
    ('public.shop_costs(jsonb)', '313cef33208ffa8202633ae60e236415'),
    ('public.shop_keep_costs(jsonb,jsonb)', '0387f517e697739d983cc67a713400b2'),
    ('public.shop_private(jsonb)', '29f49a09773e2f09418be0b68c8e8249'),
    ('public.shop_keep_private(jsonb,jsonb)', 'ad169c42b571ec996e1b31d8e452a9a7'),
    ('public.store_private(text,text)', 'aa38f446c5c08eb500a01777e28d9dec'),
    ('public.update_store_config(text,text,jsonb)', '00b64cc2238899c4949d54b942d57a6e'),
    ('public.console_store_notes()', 'c5494cf86d35ee169f1d993a469e723a'),
    ('public.tidy_old_records()', '94819fbed66ee05ed858485000aefd10'),
    ('public.store_remove(text,text)', 'a3b5268ba784e767209be298e2c754db')
)
select 'R1 ' || w.sig as check, case when md5(replace(p.prosrc, chr(13), '')) = w.body then 'PASS' else 'FAIL' end as result
  from want w left join pg_proc p on p.oid = to_regprocedure(w.sig)
union all
select 'R2 the site may call ' || s, case when has_function_privilege('anon', to_regprocedure(s), 'execute') then 'PASS' else 'FAIL' end
  from unnest(array['public.plan_code_check(text)', 'public.plan_code_claim(text,text)', 'public.pending_signup_get(text)',
                    'public.store_private(text,text)', 'public.store_remove(text,text)', 'public.update_store_config(text,text,jsonb)']) s
union all
select 'R3 only the server may call ' || s, case when has_function_privilege('anon', to_regprocedure(s), 'execute') then 'FAIL' else 'PASS' end
  from unnest(array['public.shop_costs(jsonb)', 'public.shop_keep_costs(jsonb,jsonb)', 'public.shop_private(jsonb)', 'public.shop_keep_private(jsonb,jsonb)', 'public.console_store_notes()', 'public.tidy_old_records()']) s
union all
select 'R4 the codes and who used them are private',
       case when has_table_privilege('anon', 'public.plan_codes', 'select') or has_table_privilege('authenticated', 'public.plan_codes', 'select')
              or has_table_privilege('anon', 'public.plan_code_claims', 'select') or has_table_privilege('authenticated', 'public.plan_code_claims', 'select')
            then 'FAIL' else 'PASS' end
union all
select 'R5 photos: images only, up to 10 MB', case when exists (select 1 from storage.buckets where id = 'product-images' and file_size_limit = 10485760
         and 'image/jpeg' = any (allowed_mime_types) and not 'image/svg+xml' = any (allowed_mime_types)) then 'PASS' else 'FAIL' end
union all
select 'R6 the clean-up timer runs once a day', case when (select count(*) from cron.job where jobname = 'pocketlink-tidy' and active) = 1 then 'PASS' else 'FAIL' end
order by 1;
