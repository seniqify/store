-- Plan invoices paid before a shop exists: issued after a day if no shop came. Hourly.
-- Run AFTER signup-paid-first-forward.sql. STOP: select cron.unschedule('pocketlink-invoice-unclaimed');
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-invoice-unclaimed';
select cron.schedule('pocketlink-invoice-unclaimed', '17 * * * *', 'select public.pl_invoices_issue_unclaimed()');
