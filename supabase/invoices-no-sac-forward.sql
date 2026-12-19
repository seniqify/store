-- ===========================================================================
--  Invoices without SAC codes  --  FORWARD (founder, 2026-12-19)
--
--  "No need of SAC code for now; it is for internal use; I'll talk with the CA."
--  The SAC codes become optional: invoices can be issued with the details that
--  are filled in. A code typed in Admin later is still used (6 digits only).
--  Nothing else changes. Safe to run again. Undo: invoices-no-sac-ROLLBACK.sql
-- ===========================================================================
create or replace function public.pl_seller_missing()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select array_remove(array[
    case when coalesce(btrim(s.legal_name), '') = '' then 'legal name' end,
    case when not public.pl_gstin_valid(s.gstin) then 'GSTIN' end,
    case when coalesce(btrim(s.address), '') = '' then 'address' end,
    case when public.pl_state_name(s.state_code) is null then 'state' end,
    case when s.gstin is not null and public.pl_gstin_valid(s.gstin) and substr(s.gstin, 1, 2) is distinct from s.state_code then 'state must match the GSTIN' end,
    case when s.prefix !~ '^[A-Z0-9]{1,3}$' then 'invoice prefix' end
  ], null)
    from public.pl_seller s where s.id
$fn$;
