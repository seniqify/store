-- crm-manager-log-forward.sql: run once in the SQL editor (safe to run again).
-- Sales CRM part 8 (2026-12-10): a manager marks a late day present in the CRM
-- (sales_day_set, unchanged: never their own day, a reason is kept); Admin sees
-- what CRM managers did, read only.
--
--  admin_manager_log(from, to, person, on): every decision a CRM manager made
--  that changes someone's pay, newest first, at most 1,000:
--    day     a day marked by hand (sales_day_changes), with the person's login,
--            first real work and shift that day, so Admin can see why
--    leave   a leave request approved or not approved (sales_leave)
--    cancel  an approved or waiting leave cancelled by someone else (a manager)
--    visit   a field visit not accepted (sales_activities.review = 'rejected')
--  on = 'done': decided between from and to; 'day': about days between from and to
--  (a salary month). Owner, Admin and Finance (people or salary rights) only.
--
--  Nothing here writes. Managers cannot edit or delete these records: every
--  change goes through a function that also writes it down (checked in verify).
--  Order: this -> crm-manager-log-verify.sql. Undo: crm-manager-log-ROLLBACK.sql.

begin;

create or replace function public.admin_manager_log(p_from date, p_to date, p_user uuid default null, p_on text default 'done')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_on text := coalesce(p_on, 'done');
  v_lo timestamptz;
  v_hi timestamptz;
begin
  if not (public.admin_can('people') or public.admin_can('salary')) then
    raise exception 'only the Owner, Admin or Finance see what managers did' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'pick a period of at most 400 days' using errcode = '22023';
  end if;
  if v_on not in ('done', 'day') then
    raise exception 'on is done or day' using errcode = '22023';
  end if;
  v_lo := p_from::timestamp at time zone 'Asia/Kolkata';
  v_hi := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', q.id, 'kind', q.kind, 'at', q.at, 'by_id', q.by_id, 'by_name', coalesce(b.name, 'Unknown'), 'by_role', b.role,
             'staff_id', q.staff_id, 'name', coalesce(p.name, 'Unknown'), 'role', p.role,
             'day_from', q.day_from, 'day_to', q.day_to, 'half', q.half, 'was', q.was, 'now', q.now, 'note', q.note,
             'in_at', q.in_at, 'first_work_at', q.first_work_at, 'shift_start', q.shift_start)
           order by q.at desc, q.id)
      from (
        select e.*
          from (
            -- A day marked by hand
            select 'day:' || d.id::text as id, 'day'::text as kind, d.changed_at as at, d.changed_by as by_id,
                   d.staff_id, d.day as day_from, d.day as day_to, null::text as half,
                   d.old_status as was, d.new_status as now, d.note,
                   coalesce(a.day_start_at, a.first_seen_at) as in_at, w.first_work_at,
                   to_char(s.shift_start, 'HH24:MI') as shift_start
              from public.sales_day_changes d
              join public.sales_staff s on s.user_id = d.staff_id
              left join public.sales_attendance a on a.staff_id = d.staff_id and a.day = d.day
              left join lateral (select r.first_work_at from public.sales_work_rows(d.staff_id, d.day, d.day) r limit 1) w on true
             where (p_user is null or d.staff_id = p_user)
               and case when v_on = 'done' then d.changed_at >= v_lo and d.changed_at < v_hi
                        else d.day between p_from and p_to end
            union all
            -- A leave request decided
            select 'leave:' || l.id::text, 'leave', l.decided_at, l.decided_by,
                   l.staff_id, l.from_day, l.to_day, l.half,
                   null, case when l.status = 'rejected' then 'rejected' else 'approved' end, l.decide_note,
                   null, null, null
              from public.sales_leave l
             where l.decided_at is not null and l.decided_by is not null
               and (p_user is null or l.staff_id = p_user)
               and case when v_on = 'done' then l.decided_at >= v_lo and l.decided_at < v_hi
                        else l.from_day <= p_to and l.to_day >= p_from end
            union all
            -- A leave cancelled by someone other than the person
            select 'cancel:' || l.id::text, 'cancel', l.cancelled_at, l.cancelled_by,
                   l.staff_id, l.from_day, l.to_day, l.half,
                   case when l.decided_at is not null then 'approved' else 'pending' end, 'cancelled', l.cancel_note,
                   null, null, null
              from public.sales_leave l
             where l.status = 'cancelled' and l.cancelled_at is not null
               and l.cancelled_by is not null and l.cancelled_by <> l.staff_id
               and (p_user is null or l.staff_id = p_user)
               and case when v_on = 'done' then l.cancelled_at >= v_lo and l.cancelled_at < v_hi
                        else l.from_day <= p_to and l.to_day >= p_from end
            union all
            -- A field visit not accepted (it pays no travel and is not work)
            select 'visit:' || v.id::text, 'visit', v.reviewed_at, v.reviewed_by,
                   v.staff_id, (v.created_at at time zone 'Asia/Kolkata')::date, (v.created_at at time zone 'Asia/Kolkata')::date, null,
                   null, 'rejected', ld.shop_name,
                   null, null, null
              from public.sales_activities v
              left join public.sales_leads ld on ld.id = v.lead_id
             where v.kind = 'visit' and v.review = 'rejected' and v.reviewed_at is not null and v.staff_id is not null
               and (p_user is null or v.staff_id = p_user)
               and case when v_on = 'done' then v.reviewed_at >= v_lo and v.reviewed_at < v_hi
                        else (v.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to end
          ) e
         order by e.at desc, e.id
         limit 1000
      ) q
      left join public.sales_staff b on b.user_id = q.by_id
      left join public.sales_staff p on p.user_id = q.staff_id
  ), '[]'::jsonb);
end;
$fn$;

revoke all on function public.admin_manager_log(date, date, uuid, text) from public, anon;
grant execute on function public.admin_manager_log(date, date, uuid, text) to authenticated;

commit;
