-- Verifier for orders-one-call-forward.sql. READ-ONLY: one SELECT.
-- After the forward: every W row PASS (I-rows are information).

with fn as (
  select p.proname, p.oid, p.prosrc, p.provolatile::text as vol, p.prosecdef,
         coalesce(array_to_string(p.proconfig, ', '), '') as cfg, pg_get_function_result(p.oid) as ret
    from pg_proc p
   where p.oid in (to_regprocedure('public.get_store_orders_recent(text,text,integer)'),
                   to_regprocedure('public.get_store_orders_all(text,text)'),
                   to_regprocedure('public.get_store_order_facts_all(text,text)'),
                   to_regprocedure('public.get_store_abandoned_carts_all(text,text)'))
)
select 'W1' as grp, 'W1 all four functions exist' as check_name,
  case when (select count(*) from fn) = 4 then 'PASS' else 'FAIL - ' || (select count(*) from fn) || ' of 4' end as result
union all
select 'W2', 'W2 each is VOLATILE, SECURITY DEFINER, search_path public, pg_temp, returns json',
  case when (select bool_and(vol = 'v' and prosecdef and cfg = 'search_path=public, pg_temp' and ret = 'json') from fn)
       then 'PASS' else 'FAIL' end
union all
select 'W3', 'W3 both order lists check the PIN once, before any row, send real orders only, without the ad-tracking fields',
  case when (select bool_and(prosrc ilike '%if not public.verify_store_pin(p_slug, p_hashed_pin) then%'
                    and prosrc ilike '%<> ''abandoned''%'
                    and prosrc ilike '%- ''client_ua'' - ''fbc'' - ''fbp''%'
                    and prosrc not ilike '%and public.verify_store_pin%')
               from fn where proname in ('get_store_orders_recent', 'get_store_orders_all'))
       then 'PASS' else 'FAIL' end
union all
select 'W4', 'W4 totals and carts go through the existing functions (their PIN check, their rows)',
  case when (select prosrc ilike '%from public.get_store_order_facts(p_slug, p_hashed_pin)%' from fn where proname = 'get_store_order_facts_all')
        and (select prosrc ilike '%from public.get_store_abandoned_carts(p_slug, p_hashed_pin)%' from fn where proname = 'get_store_abandoned_carts_all')
       then 'PASS' else 'FAIL' end
union all
select 'W5', 'W5 the browser can call them (anon EXECUTE)',
  case when has_function_privilege('anon', 'public.get_store_orders_recent(text,text,integer)', 'EXECUTE')
        and has_function_privilege('anon', 'public.get_store_orders_all(text,text)', 'EXECUTE')
        and has_function_privilege('anon', 'public.get_store_order_facts_all(text,text)', 'EXECUTE')
        and has_function_privilege('anon', 'public.get_store_abandoned_carts_all(text,text)', 'EXECUTE')
       then 'PASS' else 'FAIL' end
union all
select 'W6', 'W6 PUBLIC cannot call them',
  case when not exists (
         select 1 from fn, aclexplode((select proacl from pg_proc where oid = fn.oid)) a
          where a.grantee = 0 and a.privilege_type = 'EXECUTE')
       then 'PASS' else 'FAIL - PUBLIC has EXECUTE' end
union all
select 'W7', 'W7 a wrong PIN gets an empty list (read from the code: calling it would record a failed PIN)',
  case when (select bool_and(prosrc ilike '%return json_build_object(''columns'', ''[]''::json, ''rows'', ''[]''::json%')
               from fn where proname in ('get_store_orders_recent', 'get_store_orders_all'))
       then 'PASS' else 'FAIL' end
union all
select 'W8', 'W8 the recent list never drops below the newest 500 orders',
  case when (select prosrc ilike '%rn <= 500 or created_at > now() - make_interval(days => v_days)%'
               from fn where proname = 'get_store_orders_recent')
       then 'PASS' else 'FAIL' end
union all
select 'I1', 'I1 stores with more than 500 real orders',
  (select count(*)::text from (select store_slug from public.orders
     where lower(coalesce(status, '')) <> 'abandoned' group by store_slug having count(*) > 500) s);
