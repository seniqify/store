-- ===========================================================================
--  Tell Meta which leads became paying shops  --  SCHEDULE (every 15 minutes)
--  Run AFTER site-meta-forward.sql (+ verify) and AFTER the site-meta edge
--  function is deployed. Safe before the Meta token is set: each run then sends
--  nothing. EMERGENCY STOP:  select cron.unschedule('pocketlink-site-meta');
-- ===========================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-site-meta';

select cron.schedule(
  'pocketlink-site-meta',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/site-meta',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sweep-secret', (select secret from public.automation_secrets where name = 'site-meta')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
