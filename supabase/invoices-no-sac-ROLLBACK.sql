-- Undo invoices-no-sac-forward.sql: the SAC codes are required again.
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
    case when coalesce(s.sac_plan, '') !~ '^[0-9]{6}$' then 'SAC code for the plan' end,
    case when coalesce(s.sac_coins, '') !~ '^[0-9]{6}$' then 'SAC code for Coins' end,
    case when s.prefix !~ '^[A-Z0-9]{1,3}$' then 'invoice prefix' end
  ], null)
    from public.pl_seller s where s.id
$fn$;
