-- ===========================================================================
--  App store, part 2  --  SCHEDULE (every 5 minutes)
--
--  Run AFTER app-store-2-forward.sql (+ verify, all PASS) and AFTER the
--  app-store-run edge function is deployed. Each run asks Razorpay about App
--  store payments whose browser was closed, and sends the orders that are
--  waiting for a Google Sheet, Zapier, Make or Pabbly.
--
--  The shared secret is read from public.automation_secrets at run time; it is
--  never written into this file or the job text.
--
--  Re-running replaces the job. EMERGENCY STOP:
--    select cron.unschedule('pocketlink-app-store-run');
-- ===========================================================================

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'pocketlink-app-store-run';

select cron.schedule(
  'pocketlink-app-store-run',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/app-store-run',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sweep-secret', (select secret from public.automation_secrets where name = 'app-store-run')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
