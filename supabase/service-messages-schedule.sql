-- =============================================================================
--  Bookings, part 3: automatic WhatsApp messages  --  SCHEDULE
--  A message goes out at once when something happens. Every 5 minutes this sends
--  what was left, and the reminders to come back (10 in the morning to 6 in the
--  evening). It sends nothing until a template link is set.
-- =============================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-booking-messages';

select cron.schedule(
  'pocketlink-booking-messages',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/booking-messages',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sweep-secret', (select secret from public.automation_secrets where name = 'booking-messages')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);

select jobname, schedule, active from cron.job where jobname = 'pocketlink-booking-messages';
