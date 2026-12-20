-- =============================================================================
--  Advance payment, part 2  --  SCHEDULE
--  Every 15 minutes: the advance-remind function sends one WhatsApp reminder per
--  order whose advance is still unpaid 30 minutes after it was asked. It sends
--  nothing until SENIQIFY_ADVANCE_REMIND_TEMPLATE_URL is set.
-- =============================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-advance-remind';

select cron.schedule(
  'pocketlink-advance-remind',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/advance-remind',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sweep-secret', (select secret from public.automation_secrets where name = 'advance-remind')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);

select jobname, schedule, active from cron.job where jobname = 'pocketlink-advance-remind';
