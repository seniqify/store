-- ===========================================================================
--  Sign up again after Admin deletes a shop (2026-12-12)  --  VERIFY (read-only)
--
--  A shop deleted in PocketLink Admin is kept for 30 days (it can be restored),
--  but it is no longer the owner's shop: the owner may sign up again with the
--  same WhatsApp number. apply_plan_entitlement matched shops by that number,
--  so a payment could land on the deleted shop, or be refused as "two shops".
--  It now skips deleted shops. Nothing else changes: signature, security
--  invoker, search_path, comment and grants stay as they are.
-- ===========================================================================

with f as (
  select p.oid, replace(p.prosrc, E'\r', '') as src, p.prosecdef, p.proconfig
    from pg_proc p where p.oid = to_regprocedure('public.apply_plan_entitlement(text, text, text, timestamptz, timestamptz, text, text, text, text, timestamptz)')
)
select 'D1' as grp, 'D1 the paid-plan writer skips deleted shops, in both lookups' as check_name,
  case when (select (length(src) - length(replace(src, 'admin_status is distinct from ''deleted''', ''))) / length('admin_status is distinct from ''deleted''') from f) = 2
       then 'PASS' else 'FAIL' end as result
union all
select 'D2', 'D2 still security invoker with search_path public, pg_temp',
  case when (select not prosecdef and proconfig @> array['search_path=public, pg_temp'] from f) then 'PASS' else 'FAIL' end
union all
select 'D3', 'D3 only the server can call it (service_role yes; anon and authenticated no)',
  case when (select has_function_privilege('service_role', oid, 'EXECUTE')
                and not has_function_privilege('anon', oid, 'EXECUTE')
                and not has_function_privilege('authenticated', oid, 'EXECUTE') from f) then 'PASS' else 'FAIL' end
union all
select 'D4', 'D4 (info) shops deleted in Admin right now',
  (select count(*)::text from public.stores where admin_status = 'deleted');
