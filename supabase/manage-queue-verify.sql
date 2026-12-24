-- Verifier for manage-queue-forward.sql. READ-ONLY: one SELECT.
-- After the forward: every Q row PASS. It never calls the functions, so it
-- records no PIN attempt.

with f as (
  select p.proname, md5(replace(p.prosrc, chr(13), '')) as body, p.provolatile::text as vol, p.prosecdef,
         coalesce(array_to_string(p.proconfig, ', '), '') as cfg, p.oid
    from pg_proc p
   where p.oid in (to_regprocedure('public.verify_store_pin(text,text)'), to_regprocedure('public.get_review_ask_auto(text,text)'))
)
select 'Q1' as grp, 'Q1 the PIN check is the reviewed version: only wrong PINs run one at a time' as check_name,
  case when (select body from f where proname = 'verify_store_pin') = '11a4d4908eb7cbe578f128ef388c62eb' then 'PASS' else 'FAIL' end as result
union all
select 'Q2', 'Q2 the review setting is the reviewed version: delivered orders first',
  case when (select body from f where proname = 'get_review_ask_auto') = 'a64c880df82edf5c518cfb9792fa45d9' then 'PASS' else 'FAIL' end
union all
select 'Q3', 'Q3 both are still VOLATILE, SECURITY DEFINER, search_path public, pg_temp',
  case when (select count(*) = 2 and bool_and(vol = 'v' and prosecdef and cfg = 'search_path=public, pg_temp') from f) then 'PASS' else 'FAIL' end
union all
select 'Q4', 'Q4 the browser can still call both',
  case when (select bool_and(has_function_privilege('anon', oid, 'execute') and has_function_privilege('authenticated', oid, 'execute')) from f) then 'PASS' else 'FAIL' end
order by 1;
