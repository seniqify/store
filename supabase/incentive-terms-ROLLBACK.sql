-- Undo incentive-terms-forward.sql: one amount for 3 and 6 months again. Amounts already worked out stay.
begin;
create or replace function public.sales_incentive_amount(p_staff uuid, p_plan text, p_at timestamptz)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg   jsonb;
  v_num   numeric;
  v_after integer;
  v_count integer;
  v_month date := date_trunc('month', p_at at time zone 'Asia/Kolkata')::date;
begin
  select st.value into v_cfg from public.sales_settings st where st.key = 'incentive';
  v_cfg := coalesce(v_cfg, '{}'::jsonb);
  v_after := case when jsonb_typeof(v_cfg->'slab_after') = 'number' then (v_cfg->>'slab_after')::numeric::integer else 10 end;
  select count(*) into v_count from public.sales_incentives i
   where i.staff_id = p_staff and i.status <> 'cancelled'
     and date_trunc('month', i.won_at at time zone 'Asia/Kolkata')::date = v_month;
  -- The normal amount; from the (slab_after + 1)th shop the higher one, never lower than normal.
  v_num := case when p_plan = 'yearly'
                then case when jsonb_typeof(v_cfg->'yearly') = 'number' then (v_cfg->>'yearly')::numeric else 1500 end
                else case when jsonb_typeof(v_cfg->'monthly') = 'number' then (v_cfg->>'monthly')::numeric
                          when jsonb_typeof(v_cfg->'per_paid') = 'number' then (v_cfg->>'per_paid')::numeric else 300 end end;
  if v_after > 0 and v_count >= v_after then
    v_num := greatest(v_num, case when p_plan = 'yearly'
                                  then case when jsonb_typeof(v_cfg->'slab_yearly') = 'number' then (v_cfg->>'slab_yearly')::numeric else 2000 end
                                  else case when jsonb_typeof(v_cfg->'slab_monthly') = 'number' then (v_cfg->>'slab_monthly')::numeric else 400 end end);
  end if;
  return greatest(0, least(v_num, 1000000))::integer;
end;
$fn$;

create or replace function public.sales_incentive_add(p_lead uuid, p_staff uuid, p_plan text, p_amount integer, p_basis text, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg  jsonb;
  v_hold integer;
  v_plan text := case when p_plan = 'yearly' then 'yearly' else 'monthly' end;
  v_amt  integer;
begin
  if p_lead is null or p_staff is null then
    return;
  end if;
  select st.value into v_cfg from public.sales_settings st where st.key = 'incentive';
  v_hold := case when jsonb_typeof(v_cfg->'hold_days') = 'number' then least(greatest((v_cfg->>'hold_days')::numeric, 0), 120)::integer else 30 end;
  if p_basis = 'verified' then
    v_amt := case when v_plan = 'yearly'
                  then case when jsonb_typeof(v_cfg->'verifier_yearly') = 'number' then (v_cfg->>'verifier_yearly')::numeric else 250 end
                  else case when jsonb_typeof(v_cfg->'verifier_monthly') = 'number' then (v_cfg->>'verifier_monthly')::numeric else 50 end end;
    v_amt := greatest(0, least(v_amt, 1000000));
  else
    v_amt := public.sales_incentive_amount(p_staff, v_plan, coalesce(p_at, now()));
  end if;
  insert into public.sales_incentives (lead_id, staff_id, plan, paid_amount, incentive, basis, won_at, due_at)
  values (p_lead, p_staff, v_plan, coalesce(p_amount, 0), v_amt, p_basis, coalesce(p_at, now()),
          coalesce(p_at, now()) + make_interval(days => v_hold + 4))
  on conflict (lead_id, staff_id) do nothing;
end;
$fn$;

create or replace function public.admin_incentive_rule_save(p_rule jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old jsonb := coalesce((select st.value from public.sales_settings st where st.key = 'incentive'), '{}'::jsonb);
  v     jsonb := '{}'::jsonb;
  k     text;
  n     numeric;
begin
  perform public.admin_require('salary_approve');
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' then
    raise exception 'bad rule' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a short reason first' using errcode = '22023';
  end if;
  foreach k in array array['monthly', 'yearly', 'slab_after', 'slab_monthly', 'slab_yearly', 'hold_days', 'verifier_monthly', 'verifier_yearly'] loop
    if not (p_rule ? k) then
      raise exception '% is missing', k using errcode = '22023';
    end if;
    if jsonb_typeof(p_rule->k) <> 'number' then
      raise exception '% must be a number', k using errcode = '22023';
    end if;
    n := (p_rule->>k)::numeric;
    if n < 0 or n <> trunc(n) or (k = 'hold_days' and n > 120) or (k = 'slab_after' and n > 1000) or n > 100000 then
      raise exception '% is out of range', k using errcode = '22023';
    end if;
    v := v || jsonb_build_object(k, trunc(n)::integer);
  end loop;
  v := v || jsonb_build_object('per_paid', v->'monthly',
             'slab_monthly', greatest((v->>'slab_monthly')::integer, (v->>'monthly')::integer),
             'slab_yearly', greatest((v->>'slab_yearly')::integer, (v->>'yearly')::integer));
  if p_rule ? 'pay_day' then
    v := v || jsonb_build_object('pay_day', left(btrim(coalesce(p_rule->>'pay_day', '')), 80));
  end if;
  insert into public.sales_settings (key, value, updated_at) values ('incentive', v_old || v, now())
  on conflict (key) do update set value = public.sales_settings.value || v, updated_at = now();
  perform public.admin_log('incentive_rule', 'salary', 'incentive rule', v_old, v_old || v, p_reason);
  return v_old || v;
end;
$fn$;
drop function if exists public.sales_incentive_term(text, integer);
commit;
