-- ===========================================================================
--  GST invoices on WhatsApp  --  SCHEDULE (every 5 minutes)
--
--  Run AFTER invoices-forward.sql (+ verify, all PASS) and AFTER the
--  invoice-send edge function is deployed. Safe before the WhatsApp template
--  is approved: until SENIQIFY_INVOICE_TEMPLATE_URL is set, each run sends
--  nothing and marks nothing.
--
--  The shared secret is read from public.automation_secrets at run time; it is
--  never written into this file or the job text.
--
--  Re-running replaces the job. EMERGENCY STOP:
--    select cron.unschedule('pocketlink-invoice-send');
-- ===========================================================================

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'pocketlink-invoice-send';

select cron.schedule(
  'pocketlink-invoice-send',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/invoice-send',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sweep-secret', (select secret from public.automation_secrets where name = 'invoice-send')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
