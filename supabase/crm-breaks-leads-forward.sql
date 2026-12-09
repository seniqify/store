-- crm-breaks-leads-forward.sql: run once in the SQL editor (safe to run again).
-- Sales CRM part 7 (2026-12-09): breaks, who sees which lead, worked leads move on.
-- Built by scratchpad crm7/make-part7.cjs from the files each piece was last defined in.

begin;

-- ---------------------------------------------------------------------------
-- A. Breaks
-- ---------------------------------------------------------------------------
create table if not exists public.sales_breaks (
  id         uuid primary key default gen_random_uuid(),
  staff_id   uuid not null references public.sales_staff (user_id) on delete cascade,
  day        date not null,
  kind       text not null check (kind in ('lunch', 'short')),
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create unique index if not exists sales_breaks_one_open on public.sales_breaks (staff_id) where ended_at is null;
create index if not exists sales_breaks_day_idx on public.sales_breaks (day, staff_id);
alter table public.sales_breaks enable row level security;
revoke all on public.sales_breaks from anon, authenticated;
grant select on public.sales_breaks to authenticated;
drop policy if exists sales_breaks_read on public.sales_breaks;
create policy sales_breaks_read on public.sales_breaks
  for select to authenticated
  using (staff_id = auth.uid() or public.sales_manages(staff_id) or public.sales_leads_person(staff_id));

-- Minutes one break of this kind may last (Settings › work › work_rule.breaks).
create or replace function public.sales_break_allow(p_kind text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case p_kind
           when 'lunch' then case when coalesce(r->'breaks'->>'lunch_min', '') ~ '^[0-9]{1,3}$' then least(180, (r->'breaks'->>'lunch_min')::integer) else 30 end
           when 'short' then case when coalesce(r->'breaks'->>'short_min', '') ~ '^[0-9]{1,3}$' then least(60, (r->'breaks'->>'short_min')::integer) else 15 end
           else 0 end
    from (select public.sales_work_rule() as r) x
$fn$;

-- How many breaks of this kind a day allows: one lunch (none if its minutes are 0), short breaks from Settings (2).
create or replace function public.sales_break_count(p_kind text)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case p_kind
           when 'lunch' then case when public.sales_break_allow('lunch') > 0 then 1 else 0 end
           when 'short' then case when public.sales_break_allow('short') = 0 then 0
                                  when coalesce(r->'breaks'->>'short_count', '') ~ '^[0-9]{1,2}$' then least(6, (r->'breaks'->>'short_count')::integer)
                                  else 2 end
           else 0 end
    from (select public.sales_work_rule() as r) x
$fn$;

-- Start or end my break. Start: logged in today, day not ended, no break open,
-- and one left of that kind. Returns the open break, or null after ending it.
create or replace function public.sales_break(p_action text, p_kind text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_me   uuid := auth.uid();
  v_day  date := public.sales_today();
  v_open public.sales_breaks;
  v_in   timestamptz;
  v_end  timestamptz;
  v_n    integer;
  v_row  public.sales_breaks;
begin
  if v_me is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('start', 'end') then
    raise exception 'bad action' using errcode = '22023';
  end if;
  -- A break left open on an earlier day ends at its allowance.
  update public.sales_breaks
     set ended_at = started_at + make_interval(mins => public.sales_break_allow(kind))
   where staff_id = v_me and ended_at is null and day < v_day;
  select * into v_open from public.sales_breaks where staff_id = v_me and ended_at is null;

  if p_action = 'end' then
    if v_open.id is null then
      raise exception 'you are not on a break' using errcode = 'P0002';
    end if;
    update public.sales_breaks set ended_at = greatest(now(), started_at) where id = v_open.id;
    return null;
  end if;

  if p_kind is null or p_kind not in ('lunch', 'short') then
    raise exception 'pick lunch or a short break' using errcode = '22023';
  end if;
  if v_open.id is not null then
    raise exception 'you are already on a break' using errcode = '23505';
  end if;
  select coalesce(t.day_start_at, t.first_seen_at), t.day_end_at into v_in, v_end
    from public.sales_attendance t where t.staff_id = v_me and t.day = v_day;
  if v_in is null then
    raise exception 'open the CRM or start your day first' using errcode = '22023';
  end if;
  if v_end is not null then
    raise exception 'your day has ended' using errcode = '22023';
  end if;
  select count(*) into v_n from public.sales_breaks where staff_id = v_me and day = v_day and kind = p_kind;
  if v_n >= public.sales_break_count(p_kind) then
    raise exception '%', case p_kind when 'lunch' then 'lunch break already taken today' else 'no short break left today' end using errcode = '22023';
  end if;
  insert into public.sales_breaks (staff_id, day, kind) values (v_me, v_day, p_kind) returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'kind', v_row.kind, 'started_at', v_row.started_at, 'allow_min', public.sales_break_allow(v_row.kind));
end;
$fn$;

-- Breaks per person per India day: minutes of lunch / short breaks, how far over
-- the allowance, the break open right now, and when the last one ended. Same
-- reach as sales_work_days.
create or replace function public.sales_break_days(p_from date, p_to date)
returns table (staff_id uuid, day date, breaks integer, lunch_n integer, short_n integer, lunch_min integer, short_min integer, total_min integer, over_min integer,
               open_kind text, open_since timestamptz, open_allow integer, last_end timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '');
  v_all  boolean := public.sales_is_manager() or v_role = 'service_role';
  v_lead boolean := public.sales_is_team_lead();
  v_today date := public.sales_today();
begin
  if not v_all and not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'bad period' using errcode = '22023';
  end if;
  return query
  with b as (
    select b.staff_id as sid, b.day as d, b.kind as k, b.started_at as s,
           b.ended_at is null and t.day_end_at is null and b.day = v_today as is_open,
           coalesce(b.ended_at, t.day_end_at) as e,
           extract(epoch from (coalesce(b.ended_at, t.day_end_at, least(now(), ((b.day + 1)::timestamp at time zone 'Asia/Kolkata'))) - b.started_at)) / 60.0 as m,
           public.sales_break_allow(b.kind) as allow
      from public.sales_breaks b
      left join public.sales_attendance t on t.staff_id = b.staff_id and t.day = b.day
     where b.day between p_from and p_to
       and (b.staff_id = auth.uid()
            or (v_all and (v_role = 'service_role' or public.sales_manages(b.staff_id)))
            or (v_lead and public.sales_leads_person(b.staff_id)))
  )
  select b.sid, b.d, count(*)::integer,
         (count(*) filter (where b.k = 'lunch'))::integer, (count(*) filter (where b.k = 'short'))::integer,
         round(coalesce(sum(b.m) filter (where b.k = 'lunch'), 0))::integer,
         round(coalesce(sum(b.m) filter (where b.k = 'short'), 0))::integer,
         round(sum(b.m))::integer,
         round(sum(greatest(0, b.m - b.allow)))::integer,
         max(b.k) filter (where b.is_open), max(b.s) filter (where b.is_open), max(b.allow) filter (where b.is_open), max(b.e)
    from b
   group by b.sid, b.d
   order by b.d, b.sid;
end;
$fn$;

revoke all on function public.sales_break_allow(text) from public, anon;
grant execute on function public.sales_break_allow(text) to authenticated;
revoke all on function public.sales_break_count(text) from public, anon;
grant execute on function public.sales_break_count(text) to authenticated;
revoke all on function public.sales_break(text, text) from public, anon;
grant execute on function public.sales_break(text, text) to authenticated;
revoke all on function public.sales_break_days(date, date) from public, anon;
grant execute on function public.sales_break_days(date, date) to authenticated;

-- Work per day: break minutes (up to the allowance) are neither active nor quiet.
-- from sales-crm-part6-forward.sql, with the br / evd0 / evd and vg steps changed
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
  ), br as (
    -- Breaks (part 7): each counts up to its allowance (lunch 30, short 15 by default)
    -- and those minutes are neither active nor quiet. An open break ends at the
    -- end of the day (End day, else midnight) or now.
    select b.staff_id as sid, b.started_at as b_from,
           least(coalesce(b.ended_at, t.day_end_at, least(now(), ((b.day + 1)::timestamp at time zone 'Asia/Kolkata'))),
                 b.started_at + make_interval(mins => public.sales_break_allow(b.kind))) as b_to
      from public.sales_breaks b
      left join public.sales_attendance t on t.staff_id = b.staff_id and t.day = b.day
     where b.started_at >= v_lo - interval '1 day' and b.started_at < v_hi
       and (p_staff is null or b.staff_id = p_staff)
  ), evd0 as (
    select e.sid, e.at, e.k, e.dur, (e.at at time zone 'Asia/Kolkata')::date as d,
           lag(e.at) over w as prev_at
      from ev e
    window w as (partition by e.sid, (e.at at time zone 'Asia/Kolkata')::date order by e.at, e.k)
  ), evd as (
    select x.sid, x.at, x.k, x.dur, x.d, x.prev_at,
           case when x.prev_at is null then null
                else greatest(0, extract(epoch from (x.at - x.prev_at)) / 60.0
                     - coalesce((select sum(extract(epoch from (least(x.at, b.b_to) - greatest(x.prev_at, b.b_from)))) / 60.0
                                   from br b where b.sid = x.sid and b.b_from < x.at and b.b_to > x.prev_at), 0)) end as gap
      from evd0 x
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
    select distinct on (y.sid, y.d) y.sid, y.d, y.g, y.prev_at, y.at
      from (select x.sid, x.d, x.prev_at, x.at,
                   greatest(0, extract(epoch from (x.at - x.prev_at)) / 60.0
                     - coalesce((select sum(extract(epoch from (least(x.at, b.b_to) - greatest(x.prev_at, b.b_from)))) / 60.0
                                   from br b where b.sid = x.sid and b.b_from < x.at and b.b_to > x.prev_at), 0)) as g
              from vx x
             where x.prev_at is not null) y
     order by y.sid, y.d, y.g desc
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

-- ---------------------------------------------------------------------------
-- B. Who in Ads & leads sees a lead
-- ---------------------------------------------------------------------------
-- An ads person sees a lead they added, or one the ads team or the ad forms
-- brought in (no person, or someone in Ads & leads) that came from an ad source
-- or that they checked. A shop a caller found on Instagram stays the caller's.
create or replace function public.sales_ads_sees(p_source text, p_created uuid, p_verified uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.sales_is_ads()
     and (p_created = auth.uid()
          or ((p_created is null
               or exists (select 1 from public.sales_staff s where s.user_id = p_created and (s.role = 'ads' or s.department = 'ads')))
              and (coalesce(p_source in ('facebook', 'instagram', 'google', 'website', 'whatsapp'), false)
                   or p_verified = auth.uid())))
$fn$;
revoke all on function public.sales_ads_sees(text, uuid, uuid) from public, anon;
grant execute on function public.sales_ads_sees(text, uuid, uuid) to authenticated;

drop policy if exists sales_leads_read on public.sales_leads;
create policy sales_leads_read on public.sales_leads
  for select to authenticated
  using (public.sales_manages_lead(assigned_to, created_by, verified_by)
         or (public.sales_is_staff() and assigned_to = auth.uid())
         or public.sales_ads_sees(source, created_by, verified_by));

-- from crm-department-scope-forward.sql, with the ads clause using sales_ads_sees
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
     and not public.sales_ads_sees(v_lead.source, v_lead.created_by, v_lead.verified_by) then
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

-- One time: a lead that a caller or field person added but nobody owns (added
-- while they had another role) goes back to them, with a line in its history.
with gave as (
  update public.sales_leads l
     set assigned_to = l.created_by
   where l.assigned_to is null and l.stage not in ('won', 'lost') and l.created_by is not null
     and exists (select 1 from public.sales_staff s
                  where s.user_id = l.created_by and s.active and s.deleted_at is null and s.role in ('caller', 'field'))
  returning l.id, l.created_by
)
insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
select g.id, null, 'assign', g.created_by::text, 'Given back to the person who added it' from gave g;

-- ---------------------------------------------------------------------------
-- C. A worked lead moves on
-- ---------------------------------------------------------------------------
-- from sales-crm-forward.sql, with v_old / v_auto and the next_action change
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
  v_old   text;
  v_auto  text;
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

  -- A worked lead moves on (part 7): with no new time, a follow-up that is already
  -- due is done and cleared; a New lead someone spoke to, wrote about or visited
  -- becomes Contacted ("Did not pick up" and "Wrong number" leave it as it is).
  select l.stage into v_old from public.sales_leads l where l.id = p_lead;
  v_auto := case when p_stage is null and v_old = 'new'
                  and (p_kind = 'visit'
                       or (p_kind = 'note' and nullif(btrim(coalesce(p_note, '')), '') is not null)
                       or (p_kind = 'call' and coalesce(p_outcome, '') not in ('no_answer', 'wrong_number')))
                 then 'contacted' end;
  update public.sales_leads
     set stage            = coalesce(p_stage, v_auto, stage),
         next_action_at   = case when p_next_at is not null or p_stage in ('won', 'lost') then p_next_at
                                 when next_action_at <= now() then null else next_action_at end,
         next_action      = case when p_next_at is not null or p_stage in ('won', 'lost') then p_next
                                 when next_action_at <= now() then null else next_action end,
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
  elsif v_auto is not null then
    insert into public.sales_activities (lead_id, staff_id, kind, outcome)
    values (p_lead, auth.uid(), 'stage', v_auto)
    returning coalesce(v_id, id) into v_id;
  end if;
  return v_id;
end;
$fn$;

commit;
