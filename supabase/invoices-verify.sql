-- ===========================================================================
--  PocketLink GST invoices, part 1  --  VERIFY (read-only)
-- ===========================================================================
select 'I1' as grp, 'I1 four tables, row level security on, nothing granted to browsers' as check_name,
  case when (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relname in ('pl_seller', 'store_billing', 'pl_invoice_counters', 'pl_invoices')
                and c.relrowsecurity) = 4
        and not has_table_privilege('anon', 'public.pl_invoices', 'select')
        and not has_table_privilege('authenticated', 'public.pl_invoices', 'select')
        and not has_table_privilege('anon', 'public.store_billing', 'select')
        and not has_table_privilege('authenticated', 'public.pl_seller', 'select')
       then 'PASS' else 'FAIL' end as result
union all
select 'I2', 'I2 one seller row',
  case when (select count(*) from public.pl_seller) = 1 then 'PASS' else 'FAIL' end
union all
select 'I3', 'I3 the GST maths: 7,499 same state, 3,999 other state, 750 same state (odd paisa to SGST)',
  case when (select row(taxable, cgst, sgst, igst)::text from public.pl_tax_split(749900, true)) = '(635508,57196,57196,0)'
        and (select row(taxable, cgst, sgst, igst)::text from public.pl_tax_split(399900, false)) = '(338898,0,0,61002)'
        and (select row(taxable, cgst, sgst, igst)::text from public.pl_tax_split(75000, true)) = '(63559,5720,5721,0)'
       then 'PASS' else 'FAIL' end
union all
select 'I4', 'I4 GSTIN check and financial year',
  case when public.pl_gstin_valid('27AAPFU0939F1ZV') and public.pl_gstin_valid('29AAGCB7383J1Z4')
        and not public.pl_gstin_valid('27ABCDE1234F1Z5') and not public.pl_gstin_valid('27AAPFU0939F1ZX')
        and not public.pl_gstin_valid(null) and not public.pl_gstin_valid('99AAPFU0939F1ZV')
        and public.pl_fy('2026-12-13T10:00:00Z') = '26-27' and public.pl_fy('2027-03-31T18:29:00Z') = '26-27'
        and public.pl_fy('2027-03-31T18:31:00Z') = '27-28'
       then 'PASS' else 'FAIL' end
union all
select 'I5', 'I5 the Coins trigger is on wallet_topups, and wallet_topups has the account column',
  case when exists (select 1 from pg_trigger t where t.tgrelid = 'public.wallet_topups'::regclass and t.tgname = 'pl_invoice_from_topup' and t.tgenabled = 'O')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wallet_topups' and column_name = 'account')
       then 'PASS' else 'FAIL' end
union all
select 'I6', 'I6 browsers: only the PIN-checked shop functions; recording and issuing are server-only',
  case when has_function_privilege('anon', 'public.get_store_billing(text, text)', 'execute')
        and has_function_privilege('anon', 'public.set_store_billing(text, text, jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text)', 'execute')
        and not has_function_privilege('authenticated', 'public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text)', 'execute')
        and not has_function_privilege('authenticated', 'public.pl_invoice_issue(uuid)', 'execute')
        and not has_function_privilege('anon', 'public.admin_pl_seller_set(jsonb, text)', 'execute')
        and has_function_privilege('authenticated', 'public.admin_pl_invoices(date, date)', 'execute')
        and has_function_privilege('service_role', 'public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text)', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'I7', 'I7 every new function runs with a fixed search_path',
  case when not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                         where n.nspname = 'public'
                           and p.proname in ('pl_state_name', 'pl_gstin_valid', 'pl_fy', 'pl_tax_split', 'pl_seller_missing', 'pl_invoice_issue',
                                             'pl_invoices_issue_waiting', 'pl_invoice_record', 'pl_invoice_from_topup', 'get_store_billing',
                                             'set_store_billing', 'admin_pl_seller', 'admin_pl_seller_set', 'admin_pl_issue_waiting', 'admin_pl_invoices',
                                             'set_store_contact', 'store_invoice_resend', 'pl_invoice_wa_due', 'pl_invoice_wa_result', 'admin_pl_invoice_resend')
                           and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%'))
        and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('pl_invoice_issue', 'pl_invoice_record', 'get_store_billing', 'set_store_billing', 'admin_pl_invoices')
                and p.prosecdef) = 5
       then 'PASS' else 'FAIL' end
union all
select 'I8', 'I8 every issued invoice adds up and has a unique number',
  case when not exists (select 1 from public.pl_invoices where status = 'issued'
                         and taxable_paise + cgst_paise + sgst_paise + igst_paise <> amount_paise)
        and (select count(*) from public.pl_invoices where status = 'issued') = (select count(distinct invoice_no) from public.pl_invoices where status = 'issued')
       then 'PASS' else 'FAIL' end
union all
select 'I10', 'I10 sending: a private PDF bucket, the sender''s secret, server-only due/result, PIN-checked shop calls',
  case when exists (select 1 from storage.buckets where id = 'invoices' and not public)
        and exists (select 1 from public.automation_secrets where name = 'invoice-send' and length(secret) >= 40)
        and has_function_privilege('service_role', 'public.pl_invoice_wa_due(integer)', 'execute')
        and not has_function_privilege('anon', 'public.pl_invoice_wa_due(integer)', 'execute')
        and not has_function_privilege('authenticated', 'public.pl_invoice_wa_result(uuid, boolean, text, text)', 'execute')
        and has_function_privilege('anon', 'public.store_invoice_resend(text, text, uuid)', 'execute')
        and has_function_privilege('anon', 'public.set_store_contact(text, text, jsonb)', 'execute')
        and not has_function_privilege('anon', 'public.admin_pl_invoice_resend(uuid)', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'I9', 'I9 info: seller switched on / missing / waiting / issued / skipped',
  (select coalesce(s.enabled::text, '-') || ' / ' || coalesce(array_to_string(public.pl_seller_missing(), ', '), '') || ' / '
          || (select count(*) from public.pl_invoices where status = 'waiting') || ' / '
          || (select count(*) from public.pl_invoices where status = 'issued') || ' / '
          || (select count(*) from public.pl_invoices where status = 'skipped')
     from public.pl_seller s where s.id);
