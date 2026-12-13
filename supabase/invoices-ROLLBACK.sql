-- ===========================================================================
--  PocketLink GST invoices (parts 1, 3, 4)  --  ROLLBACK
--
--  Removes the trigger, the every-5-minutes sender and every function these
--  parts added, so nothing records, issues, sends or shows invoices any more.
--  The TABLES (pl_seller, store_billing, pl_invoice_counters, pl_invoices),
--  their columns, the private 'invoices' bucket (the PDFs that were sent) and
--  wallet_topups.account are KEPT: an issued invoice is a tax record and must
--  not disappear with a code change.
--  To also delete the tables (only if no invoice was ever issued), by hand:
--    drop table public.pl_invoices, public.pl_invoice_counters, public.store_billing, public.pl_seller;
-- ===========================================================================
begin;

drop trigger if exists pl_invoice_from_topup on public.wallet_topups;

-- The sender job, if it was scheduled (invoices-send-schedule.sql).
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-invoice-send';
  end if;
end $$;
delete from public.automation_secrets where name = 'invoice-send';

drop function if exists public.admin_pl_invoice_resend(uuid);
drop function if exists public.pl_invoice_wa_result(uuid, boolean, text, text);
drop function if exists public.pl_invoice_wa_due(integer);
drop function if exists public.store_invoice_resend(text, text, uuid);
drop function if exists public.set_store_contact(text, text, jsonb);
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
