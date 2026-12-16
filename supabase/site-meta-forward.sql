-- ===========================================================================
--  Tell Meta which leads became paying shops  --  FORWARD
--
--  A website lead keeps the number Meta gave its ad click (in the lead's own
--  event, sales_lead_events.raw -> 'ad'). When the CRM records "payment
--  verified" on that lead, the site-meta edge function tells Meta once.
--
--  Nothing here runs when somebody pays: there is no trigger. The function asks
--  for what is due (sales_meta_due) and reports back (sales_meta_result), so a
--  problem with Meta can never touch a payment, a shop or the CRM.
--
--  Order: this file -> site-meta-verify.sql (all PASS) -> deploy the edge
--  functions -> site-meta-schedule.sql. Safe to run again.
-- ===========================================================================
begin;

create table if not exists public.sales_meta_events (
  activity_id uuid primary key,                          -- the "payment verified" line it is about
  lead_id     uuid,
  status      text not null default 'failed' check (status in ('sent', 'failed', 'skipped')),
  tries       integer not null default 0,
  last_error  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.sales_meta_events enable row level security;   -- no policy: the server only
revoke all on table public.sales_meta_events from public, anon, authenticated;
grant select, insert, update on table public.sales_meta_events to service_role;
comment on table public.sales_meta_events is 'One line per sale told to Meta (site-meta edge function). No names or numbers.';

insert into public.automation_secrets (name, secret)
values ('site-meta', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- Sales to tell Meta about: verified in the last 6 days, from a lead that came
-- to the website with an ad number BEFORE it paid, not sent yet. A failed one
-- waits 15, 30, 60, 120 minutes, and stops after 5 tries.
create or replace function public.sales_meta_due(p_limit integer default 20)
returns table (id uuid, lead_id uuid, paid_at timestamptz, amount numeric, fbc text, fbp text, ua text)
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select a.id, a.lead_id, a.created_at, l.won_amount::numeric, e.ad->>'fbc', e.ad->>'fbp', e.ad->>'ua'
    from public.sales_activities a
    join public.sales_leads l on l.id = a.lead_id
    join lateral (
      select x.raw->'ad' as ad
        from public.sales_lead_events x
       where x.lead_id = a.lead_id and x.source = 'website' and x.created_at <= a.created_at
         and (x.raw->'ad'->>'fbc' is not null or x.raw->'ad'->>'fbp' is not null)
       order by (x.raw->'ad'->>'fbc' is not null) desc, x.created_at desc
       limit 1
    ) e on true
    left join public.sales_meta_events m on m.activity_id = a.id
   where a.kind = 'system' and a.outcome = 'payment_verified'
     and a.created_at > now() - interval '6 days'
     and (m.activity_id is null
          or (m.status = 'failed' and m.tries < 5 and m.updated_at < now() - make_interval(mins => 15 * (2 ^ (m.tries - 1))::int)))
   order by a.created_at
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$fn$;

create or replace function public.sales_meta_result(p_activity_id uuid, p_lead_id uuid, p_status text, p_error text default null)
returns void
language sql
security definer
set search_path = public, pg_temp
as $fn$
  insert into public.sales_meta_events as m (activity_id, lead_id, status, tries, last_error)
  values (p_activity_id, p_lead_id, p_status, 1, left(p_error, 300))
  on conflict (activity_id) do update
     set status = case when m.status = 'sent' then 'sent' else excluded.status end,
         tries = m.tries + 1, last_error = excluded.last_error, updated_at = now();
$fn$;

revoke all on function public.sales_meta_due(integer) from public, anon, authenticated;
revoke all on function public.sales_meta_result(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.sales_meta_due(integer) to service_role;
grant execute on function public.sales_meta_result(uuid, uuid, text, text) to service_role;

commit;
