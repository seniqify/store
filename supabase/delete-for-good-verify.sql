-- Delete a shop for good (2026-12-12)  --  VERIFY (read-only)
with f as (select p.oid, p.prosecdef, p.proconfig, p.prosrc from pg_proc p where p.oid = to_regprocedure('public.admin_delete_store_now(text, text, text)'))
select 'G1' as grp, 'G1 admin_delete_store_now is installed, security definer, search_path public, pg_temp' as check_name,
  case when (select prosecdef and proconfig @> array['search_path=public, pg_temp'] from f) then 'PASS' else 'FAIL' end as result
union all
select 'G2', 'G2 only signed-in people can call it (and it checks they may delete); anon cannot',
  case when (select has_function_privilege('authenticated', oid, 'EXECUTE') and not has_function_privilege('anon', oid, 'EXECUTE') from f)
        and (select prosrc like '%admin_require(''delete'')%' from f) then 'PASS' else 'FAIL' end
union all
select 'G3', 'G3 the permanent ledgers and the domain tables are never touched by the move',
  case when (select prosrc like '%''shipment_attempts'', ''review_audit'', ''store_domains''%' from f) then 'PASS' else 'FAIL' end
union all
select 'G4', 'G4 (info) shops removed for good (rows named removed-...)', (select count(*)::text from public.stores where slug like 'removed-%')
union all
select 'G5', 'G5 (info) shops deleted in Admin, not yet for good', (select count(*)::text from public.stores where admin_status = 'deleted' and not (config ? 'purgedAt'));
