-- ===========================================================================
--  PocketLink Sales CRM  --  PARK THE OLD HUB'S LEADS (2026-12-15)
--
--  Founder: take every lead that came from the old Hub out of the CRM and keep
--  it until we sort them out together.
--
--  Each lead is copied WHOLE (its row, its history, and the ids of any lead
--  events pointing at it) into sales_leads_parked, then removed from the CRM.
--  Nobody signed in can read that table. Nothing is lost:
--    select public.sales_restore_parked('old_hub');
--  puts them back. A phone number that became a new lead meanwhile is left
--  parked, never overwritten. The Hub's own table (crm_leads) is not touched.
-- ===========================================================================
create table if not exists public.sales_leads_parked (
  id          uuid primary key,
  batch       text not null,
  phone       text not null,
  lead        jsonb not null,
  activities  jsonb not null default '[]'::jsonb,
  event_ids   jsonb not null default '[]'::jsonb,
  parked_at   timestamptz not null default now(),
  reason      text
);
create index if not exists sales_leads_parked_batch_idx on public.sales_leads_parked (batch);
alter table public.sales_leads_parked enable row level security;
revoke all on public.sales_leads_parked from public, anon, authenticated;

-- Put a parked batch back: the lead, its history, its events. Returns what it did.
create or replace function public.sales_restore_parked(p_batch text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r      public.sales_leads_parked%rowtype;
  v_back int := 0;
  v_kept int := 0;
begin
  for r in select * from public.sales_leads_parked where batch = p_batch order by parked_at, id for update loop
    insert into public.sales_leads
      select * from jsonb_populate_record(null::public.sales_leads, r.lead)
    on conflict do nothing;
    if not found then
      v_kept := v_kept + 1;   -- this phone is a lead again: leave it parked
      continue;
    end if;
    insert into public.sales_activities
      select a.* from jsonb_array_elements(r.activities) x
       cross join lateral jsonb_populate_record(null::public.sales_activities, x) a
    on conflict do nothing;
    update public.sales_lead_events e set lead_id = r.id
     where e.lead_id is null and to_jsonb(e.id) in (select jsonb_array_elements(r.event_ids));
    delete from public.sales_leads_parked where id = r.id;
    v_back := v_back + 1;
  end loop;
  return jsonb_build_object('restored', v_back, 'still_parked', v_kept);
end;
$fn$;
revoke all on function public.sales_restore_parked(text) from public, anon, authenticated;
grant execute on function public.sales_restore_parked(text) to service_role;
do $park$
declare n_want int; n_in int; n_out int;
begin
  lock table public.sales_leads in share row exclusive mode;
  select count(*) into n_want from public.sales_leads where hub_lead_id is not null or source = 'hub';
  if exists (select 1 from public.sales_incentives i join public.sales_leads l on l.id = i.lead_id
              where l.hub_lead_id is not null or l.source = 'hub') then
    raise exception 'a Hub lead has an incentive: stop, pay records hang on it';
  end if;
  insert into public.sales_leads_parked (id, batch, phone, lead, activities, event_ids, reason)
  select l.id, 'old_hub', l.phone, to_jsonb(l),
         coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at, a.id) from public.sales_activities a where a.lead_id = l.id), '[]'::jsonb),
         coalesce((select jsonb_agg(e.id) from public.sales_lead_events e where e.lead_id = l.id), '[]'::jsonb),
         'Old Hub leads, taken out until the founder sorts them (2026-12-15)'
    from public.sales_leads l
   where l.hub_lead_id is not null or l.source = 'hub';
  get diagnostics n_in = row_count;
  delete from public.sales_leads l using public.sales_leads_parked p where p.id = l.id and p.batch = 'old_hub';
  get diagnostics n_out = row_count;
  if n_in <> n_want or n_out <> n_want then
    raise exception 'parked %, removed %, expected %', n_in, n_out, n_want;
  end if;
end
$park$;
