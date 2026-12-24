-- Run after order-kind-alerts-forward.sql. Read only. Every row must say PASS.
select 'K1' as grp, 'K1 orders_push_events is the reviewed version, SECURITY DEFINER with a fixed search_path' as check_name,
  case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.orders_push_events()')
                       and md5(replace(p.prosrc, chr(13), '')) = '1f409a643ad02986b3c99b5d851b4fe9' and p.prosecdef
                       and array_to_string(p.proconfig, ', ') = 'search_path=public, pg_temp') then 'PASS' else 'FAIL' end as result
union all
select 'K2', 'K2 its trigger on orders is still on',
  case when exists (select 1 from pg_trigger t where t.tgrelid = 'public.orders'::regclass and not t.tgisinternal and t.tgenabled = 'O'
                       and t.tgfoid = to_regprocedure('public.orders_push_events()')) then 'PASS' else 'FAIL' end
union all
select 'K3', 'K3 the browser still cannot call it',
  case when not has_function_privilege('anon', 'public.orders_push_events()', 'execute')
        and not has_function_privilege('authenticated', 'public.orders_push_events()', 'execute') then 'PASS' else 'FAIL' end
order by 1;
