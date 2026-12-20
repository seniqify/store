-- App install + order alerts: the schedule. Run after push-alerts-forward.sql.
--   pocketlink-push-send     every minute: sends anything still waiting (the
--                            triggers already wake the sender at once; this is
--                            the safety net). Does nothing when the queue is empty.
--   pocketlink-push-summary  21:00 India time (15:30 UTC): today's sale, to
--                            shops that keep the daily summary on.
select cron.unschedule(jobid) from cron.job where jobname in ('pocketlink-push-send', 'pocketlink-push-summary');
select cron.schedule('pocketlink-push-send', '* * * * *', $$select public.push_kick()$$);
select cron.schedule('pocketlink-push-summary', '30 15 * * *', $$select public.push_daily_summary()$$);
