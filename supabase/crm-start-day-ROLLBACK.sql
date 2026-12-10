-- crm-start-day-ROLLBACK.sql: undoes crm-start-day-forward.sql (Sales CRM part 9, 2026-12-10).
-- Puts sales_break, sales_break_days, sales_work_rows and sales_day back word for
-- word, removes sales_break_pool and sales_breaks.allow_min, and the start rule date.
-- Built by scratchpad crm9/make-part9.cjs.

begin;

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

create or replace function public.sales_day(p_action text, p_lat double precision, p_lng double precision, p_acc integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'location needed' using errcode = '22023';
  end if;
  insert into public.sales_attendance (staff_id, day, first_seen_at, last_seen_at)
  values (auth.uid(), public.sales_today(), now(), now())
  on conflict (staff_id, day) do update set last_seen_at = now();
  if p_action = 'start' then
    update public.sales_attendance
       set day_start_at = coalesce(day_start_at, now()), start_lat = coalesce(start_lat, p_lat),
           start_lng = coalesce(start_lng, p_lng), start_acc = coalesce(start_acc, p_acc)
     where staff_id = auth.uid() and day = public.sales_today();
  elsif p_action = 'end' then
    update public.sales_attendance
       set day_end_at = now(), end_lat = p_lat, end_lng = p_lng, end_acc = p_acc
     where staff_id = auth.uid() and day = public.sales_today();
  else
    raise exception 'bad action' using errcode = '22023';
  end if;
end;
$fn$;

drop function if exists public.sales_break_pool(text);
alter table public.sales_breaks drop column if exists allow_min;
update public.sales_settings set value = value #- '{work_rule,start_from}'
 where key = 'work' and value->'work_rule' ? 'start_from';

commit;
