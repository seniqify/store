-- crm-breaks-leads-ROLLBACK.sql: puts parts 1-6 back exactly as they were. Breaks taken are deleted.
-- Sales CRM part 7 (2026-12-09): breaks, who sees which lead, worked leads move on.
-- Built by scratchpad crm7/make-part7.cjs from the files each piece was last defined in.

-- Leads given back to the person who added them stay with them.
begin;

-- C.
create or replace function public.sales_log(
  p_lead      uuid,
  p_kind      text,
  p_outcome   text default null,
  p_note      text default null,
  p_stage     text default null,
  p_next_at   timestamptz default null,
  p_next      text default null,
  p_lat       double precision default null,
  p_lng       double precision default null,
  p_acc       integer default null,
  p_photo     text default null,
  p_duration  integer default null,
  p_lost      text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_id    uuid;
  v_found boolean;
begin
  if p_kind not in ('call', 'visit', 'note') then
    raise exception 'bad kind' using errcode = '22023';
  end if;
  if p_kind = 'visit' and (p_photo is null or p_lat is null or p_lng is null) then
    raise exception 'a visit needs a photo and a location' using errcode = '22023';
  end if;
  if p_photo is not null and split_part(p_photo, '/', 1) <> auth.uid()::text then
    raise exception 'photo must be your own upload' using errcode = '42501';
  end if;

  update public.sales_leads
     set stage            = coalesce(p_stage, stage),
         next_action_at   = case when p_next_at is not null or p_stage in ('won', 'lost') then p_next_at else next_action_at end,
         next_action      = case when p_next_at is not null or p_stage in ('won', 'lost') then p_next else next_action end,
         lost_reason      = case when p_stage = 'lost' then coalesce(p_lost, lost_reason) else lost_reason end,
         last_activity_at = now(),
         call_attempts    = case when p_kind = 'call' and p_outcome = 'no_answer' then call_attempts + 1
                                 when p_kind = 'call' then 0 else call_attempts end
   where id = p_lead
  returning true into v_found;

  if not coalesce(v_found, false) then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;

  -- A note with no text is only a stage change: no empty note in the history.
  if p_kind <> 'note' or nullif(btrim(coalesce(p_note, '')), '') is not null then
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note, lat, lng, accuracy_m, photo_path, duration_sec)
    values (p_lead, auth.uid(), p_kind, p_outcome, nullif(btrim(coalesce(p_note, '')), ''), p_lat, p_lng, p_acc, p_photo, p_duration)
    returning id into v_id;
  end if;

  if p_stage is not null then
    insert into public.sales_activities (lead_id, staff_id, kind, outcome)
    values (p_lead, auth.uid(), 'stage', p_stage)
    returning coalesce(v_id, id) into v_id;
  end if;
  return v_id;
end;
$fn$;

-- B.
drop policy if exists sales_leads_read on public.sales_leads;
create policy sales_leads_read on public.sales_leads
  for select to authenticated
  using (public.sales_manages_lead(assigned_to, created_by, verified_by)
         or (public.sales_is_staff() and assigned_to = auth.uid())
         or (public.sales_is_ads() and (source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                                        or created_by = auth.uid() or verified_by = auth.uid())));

create or replace function public.sales_verify_lead(p_lead uuid, p_status text, p_note text default null, p_fix jsonb default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_lead   record;
  v_reason text;
  v_fix    jsonb := case when jsonb_typeof(p_fix) = 'object' then p_fix else '{}'::jsonb end;
begin
  if not (public.sales_is_ads() or public.sales_is_manager()) then
    raise exception 'only the Ads & leads team or a manager can check leads' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('verified', 'spam', 'duplicate', 'wrong_number', 'not_business') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  select l.id, l.stage, l.source, l.created_by, l.verified_by, l.assigned_to into v_lead from public.sales_leads l where l.id = p_lead for update;
  if not found then
    raise exception 'lead not found' using errcode = 'P0002';
  end if;
  if not public.sales_manages_lead(v_lead.assigned_to, v_lead.created_by, v_lead.verified_by)
     and not (public.sales_is_ads()
              and coalesce(v_lead.source in ('facebook', 'instagram', 'google', 'website', 'whatsapp')
                           or v_lead.created_by = auth.uid() or v_lead.verified_by = auth.uid(), false)) then
    raise exception 'not a lead you can check' using errcode = '42501';
  end if;
  v_reason := case p_status when 'spam' then 'Spam' when 'duplicate' then 'Duplicate' when 'wrong_number' then 'Wrong number'
                            when 'not_business' then 'Not a business' end;

  update public.sales_leads l
     set verify_status  = p_status,
         verified_by    = auth.uid(),
         verified_at    = now(),
         verify_note    = left(nullif(btrim(coalesce(p_note, '')), ''), 300),
         shop_name      = case when p_status = 'verified' and length(btrim(coalesce(v_fix->>'shop_name', ''))) between 1 and 120
                               then btrim(v_fix->>'shop_name') else l.shop_name end,
         owner_name     = case when p_status = 'verified' and v_fix ? 'owner_name' then left(nullif(btrim(v_fix->>'owner_name'), ''), 80) else l.owner_name end,
         business_type  = case when p_status = 'verified' and v_fix ? 'business_type' then left(nullif(btrim(v_fix->>'business_type'), ''), 60) else l.business_type end,
         city           = case when p_status = 'verified' and v_fix ? 'city' then left(nullif(btrim(v_fix->>'city'), ''), 80) else l.city end,
         area           = case when p_status = 'verified' and v_fix ? 'area' then left(nullif(btrim(v_fix->>'area'), ''), 120) else l.area end,
         stage          = case when p_status <> 'verified' and l.stage <> 'won' then 'lost' else l.stage end,
         lost_reason    = case when p_status <> 'verified' and l.stage <> 'won' then v_reason else l.lost_reason end,
         next_action_at = case when p_status <> 'verified' and l.stage <> 'won' then null else l.next_action_at end,
         next_action    = case when p_status <> 'verified' and l.stage <> 'won' then null else l.next_action end
   where l.id = p_lead;

  insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
  values (p_lead, auth.uid(), 'system', 'checked_' || p_status,
          left(coalesce(v_reason, 'Checked: a real person and a real business')
               || coalesce(' - ' || nullif(btrim(coalesce(p_note, '')), ''), ''), 2000));
end;
$fn$;

drop function if exists public.sales_ads_sees(text, uuid, uuid);

-- A.
create or replace function public.sales_work_rows(p_staff uuid, p_from date, p_to date)
returns table (staff_id uuid, day date, actions integer, calls integer, visits integer, checks integer, added integer,
               active_min integer, quiet_min integer, first_work_at timestamptz, last_work_at timestamptz, last_visit_at timestamptz,
               longest_gap_min integer, gap_from timestamptz, gap_to timestamptz,
               visit_gap_min integer, visit_gap_from timestamptz, visit_gap_to timestamptz, level text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
declare
  v_rule jsonb := public.sales_work_rule();
  v_gap  numeric := case when coalesce(v_rule->>'gap_min', '') ~ '^[0-9]{1,3}$' then least(240, greatest(5, (v_rule->>'gap_min')::numeric)) else 30 end;
  v_on   boolean := coalesce(v_rule->>'on', 'true') <> 'false';
  v_from date := case when coalesce(v_rule->>'from', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (v_rule->>'from')::date else date '1900-01-01' end;
  v_lo   timestamptz := (p_from::timestamp at time zone 'Asia/Kolkata');
  v_hi   timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Kolkata');
begin
  return query
  with ev as (
    select a.staff_id as sid, a.created_at as at,
           case when a.kind = 'system' then 'check' else a.kind end as k, a.duration_sec as dur
      from public.sales_activities a
     where a.created_at >= v_lo and a.created_at < v_hi
       and a.staff_id is not null and (p_staff is null or a.staff_id = p_staff)
       and a.review is distinct from 'rejected'
       and (a.kind in ('call', 'visit', 'note', 'stage', 'assign')
            or (a.kind = 'system' and left(coalesce(a.outcome, ''), 8) = 'checked_'))
    union all
    select l.created_by, l.created_at, 'added', null::integer
      from public.sales_leads l
     where l.created_at >= v_lo and l.created_at < v_hi
       and l.created_by is not null and (p_staff is null or l.created_by = p_staff)
       and l.source not in ('import', 'hub', 'signup', 'pending_signup')
    union all
    select t.staff_id, coalesce(t.day_start_at, t.first_seen_at), 'login', null::integer
      from public.sales_attendance t
     where t.day between p_from and p_to and (p_staff is null or t.staff_id = p_staff)
       and coalesce(t.day_start_at, t.first_seen_at) >= v_lo and coalesce(t.day_start_at, t.first_seen_at) < v_hi
  ), evd as (
    select e.sid, e.at, e.k, e.dur, (e.at at time zone 'Asia/Kolkata')::date as d,
           lag(e.at) over w as prev_at,
           extract(epoch from (e.at - lag(e.at) over w)) / 60.0 as gap
      from ev e
    window w as (partition by e.sid, (e.at at time zone 'Asia/Kolkata')::date order by e.at, e.k)
  ), agg as (
    select e.sid, e.d,
           (count(*) filter (where e.k <> 'login'))::integer as n_actions,
           (count(*) filter (where e.k = 'call'))::integer as n_calls,
           (count(*) filter (where e.k = 'visit'))::integer as n_visits,
           (count(*) filter (where e.k = 'check'))::integer as n_checks,
           (count(*) filter (where e.k = 'added'))::integer as n_added,
           round(coalesce(sum(case when e.gap is not null and e.gap <= v_gap then e.gap
                                   when e.k = 'login' then 0
                                   else greatest(5, coalesce(e.dur, 0) / 60.0) end), 0))::integer as n_active,
           round(coalesce(sum(e.gap) filter (where e.gap > v_gap), 0))::integer as n_quiet,
           min(e.at) filter (where e.k <> 'login') as w_first,
           max(e.at) filter (where e.k <> 'login') as w_last,
           max(e.at) filter (where e.k = 'visit') as w_visit
      from evd e
     group by e.sid, e.d
  ), lg as (
    select distinct on (e.sid, e.d) e.sid, e.d, e.gap, e.prev_at, e.at
      from evd e
     where e.gap is not null
     order by e.sid, e.d, e.gap desc
  ), vx as (
    select e.sid, e.d, e.at,
           lag(e.at) over (partition by e.sid, e.d order by e.at) as prev_at
      from evd e
     where e.k in ('visit', 'login')
  ), vg as (
    select distinct on (x.sid, x.d) x.sid, x.d, extract(epoch from (x.at - x.prev_at)) / 60.0 as g, x.prev_at, x.at
      from vx x
     where x.prev_at is not null
     order by x.sid, x.d, (x.at - x.prev_at) desc
  )
  select s.user_id, a.d, a.n_actions, a.n_calls, a.n_visits, a.n_checks, a.n_added,
         a.n_active, a.n_quiet, a.w_first, a.w_last, a.w_visit,
         round(lg.gap)::integer, lg.prev_at, lg.at,
         round(vg.g)::integer, vg.prev_at, vg.at,
         case when not v_on or a.d < v_from then null
              else public.sales_work_level(s.role, a.n_calls, a.n_visits, a.n_checks + a.n_added, a.n_active, v_rule) end
    from agg a
    join public.sales_staff s on s.user_id = a.sid
    left join lg on lg.sid = a.sid and lg.d = a.d
    left join vg on vg.sid = a.sid and vg.d = a.d
   order by a.sid, a.d;
end;
$fn$;

drop function if exists public.sales_break_days(date, date);
drop function if exists public.sales_break(text, text);
drop function if exists public.sales_break_count(text);
drop function if exists public.sales_break_allow(text);
drop table if exists public.sales_breaks;

commit;
