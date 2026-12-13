-- ===========================================================================
--  PocketLink GST invoices, part 1  --  ROLLBACK
--
--  Removes the trigger and every function part 1 added, so nothing records,
--  issues or shows invoices any more. The TABLES (pl_seller, store_billing,
--  pl_invoice_counters, pl_invoices) and wallet_topups.account are KEPT: an
--  issued invoice is a tax record and must not disappear with a code change.
--  To also delete them (only if no invoice was ever issued), run by hand:
--    drop table public.pl_invoices, public.pl_invoice_counters, public.store_billing, public.pl_seller;
-- ===========================================================================
begin;

drop trigger if exists pl_invoice_from_topup on public.wallet_topups;

drop function if exists public.admin_pl_invoices(date, date);
drop function if exists public.admin_pl_issue_waiting();
drop function if exists public.admin_pl_seller_set(jsonb, text);
drop function if exists public.admin_pl_seller();
drop function if exists public.set_store_billing(text, text, jsonb);
drop function if exists public.get_store_billing(text, text);
drop function if exists public.pl_invoice_from_topup();
drop function if exists public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text);
drop function if exists public.pl_invoices_issue_waiting();
drop function if exists public.pl_invoice_issue(uuid);
drop function if exists public.pl_seller_missing();
drop function if exists public.pl_tax_split(integer, boolean);
drop function if exists public.pl_fy(timestamptz);
drop function if exists public.pl_gstin_valid(text);
drop function if exists public.pl_state_name(text);

commit;
