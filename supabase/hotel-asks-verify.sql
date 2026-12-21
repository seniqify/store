-- Hotel: what a guest asks for one dish  --  VERIFY (read only). Every row PASS.
select 'K1 dine_price_items is this change''s version' as check_name,
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc
                   where oid = to_regprocedure('public.dine_price_items(text,jsonb)')) = '337f964300f452b8b310072424d04c16'
       then 'PASS' else 'FAIL' end as result
union all
select 'K2 no browser role may call it directly',
       case when not has_function_privilege('anon', 'public.dine_price_items(text,jsonb)', 'execute')
             and not has_function_privilege('authenticated', 'public.dine_price_items(text,jsonb)', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'K3 it stays security definer with a pinned search_path',
       case when (select prosecdef and proconfig @> array['search_path=public, pg_temp'] from pg_proc
                   where oid = to_regprocedure('public.dine_price_items(text,jsonb)'))
       then 'PASS' else 'FAIL' end;
