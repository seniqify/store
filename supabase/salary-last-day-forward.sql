-- Salaries can be made on the month's own last day.
--
-- payroll_lock_on() already works it out from one number, lock_day: drafts are
-- allowed from the day after "first of next month + lock_day - 1". So -1 opens
-- the month on its last day and 0 on the 1st of the next one. Until now the
-- settings only took 1 to 10. This lets them take -1 and 0; nothing else about
-- salaries changes, and the saved rule stays what it is until the Owner changes
-- it in Salary setup ("Salaries can be made from").
begin;

-- crm-leave-salary-forward.sql's function, with lock_day -1 to 10.
create or replace function public.payroll_settings_clean(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  v jsonb := '{}'::jsonb;
  k text;
  n numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'bad rules' using errcode = '22023';
  end if;
  foreach k in array array['pay_day', 'lock_day', 'paid_leave', 'leave_carry_max', 'travel_per_km', 'travel_cap', 'road_factor', 'leave_back_days'] loop
    if p ? k then
      if jsonb_typeof(p->k) <> 'number' then
        raise exception '% must be a number', k using errcode = '22023';
      end if;
      n := (p->>k)::numeric;
      if (k = 'pay_day' and (n < 1 or n > 28 or n <> trunc(n)))
         or (k = 'lock_day' and (n < -1 or n > 10 or n <> trunc(n)))
         or (k = 'paid_leave' and (n < 0 or n > 5 or n <> trunc(n)))
         or (k = 'leave_carry_max' and (n < 0 or n > 30 or n <> trunc(n)))
         or (k = 'travel_per_km' and (n < 0 or n > 50))
         or (k = 'travel_cap' and (n < 0 or n > 5000 or n <> trunc(n)))
         or (k = 'road_factor' and (n < 1 or n > 2))
         or (k = 'leave_back_days' and (n < 0 or n > 31 or n <> trunc(n))) then
        raise exception '% is out of range', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, case when k in ('travel_per_km', 'road_factor') then to_jsonb(n) else to_jsonb(trunc(n)::integer) end);
    end if;
  end loop;
  foreach k in array array['sunday_before', 'late_cut', 'travel_visit_days_only', 'whatsapp_on', 'half_day_leave', 'off_comp'] loop
    if p ? k then
      if jsonb_typeof(p->k) <> 'boolean' then
        raise exception '% must be on or off', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, p->k);
    end if;
  end loop;
  if p ? 'day_rate' then
    if coalesce(p->>'day_rate', '') not in ('month_days', '30', 'working') then
      raise exception 'day_rate is not one of the choices' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('day_rate', p->>'day_rate');
  end if;
  if p ? 'nowork_paid_until' then
    if jsonb_typeof(p->'nowork_paid_until') = 'null' then
      v := v || jsonb_build_object('nowork_paid_until', null);
    elsif coalesce(p->>'nowork_paid_until', '') ~ '^\d{4}-\d{2}-\d{2}$' then
      perform (p->>'nowork_paid_until')::date;
      v := v || jsonb_build_object('nowork_paid_until', p->>'nowork_paid_until');
    else
      raise exception 'the trial end must be a date' using errcode = '22023';
    end if;
  end if;
  if p ? 'company_name' then
    if jsonb_typeof(p->'company_name') <> 'string' or length(p->>'company_name') > 120 then
      raise exception 'company name: up to 120 letters' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('company_name', btrim(p->>'company_name'));
  end if;
  if p ? 'company_address' then
    if jsonb_typeof(p->'company_address') <> 'string' or length(p->>'company_address') > 200 then
      raise exception 'company address: up to 200 letters' using errcode = '22023';
    end if;
    v := v || jsonb_build_object('company_address', btrim(p->>'company_address'));
  end if;
  return v;
end;
$fn$;

commit;
