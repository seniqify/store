-- ===========================================================================
--  Incentive per package  --  FORWARD (founder, 2026-12-19)
--
--  "3 months 500, 6 months 1000 and 1 year 1500." Until now 3 and 6 months
--  shared one amount. The package is read from what the shop paid, which every
--  win already stores (3,999 / 7,499 / 14,999), so nothing else changes:
--   - sales_incentive_term(plan, paid): 'quarterly' | 'halfyearly' | 'yearly'
--     ('monthly' = the old 1,499 plan);
--   - sales_incentive_amount: an amount per package (settings 'incentive'.
--     quarterly / halfyearly / yearly), the higher rate as before;
--   - sales_incentive_add: uses it (the stored plan stays monthly/yearly);
--   - admin_incentive_rule_save: takes the two new amounts;
--   - the new amounts are saved, and incentives not yet earned are worked out
--     again at the new rate (an Admin log row says so). Earned and paid ones
--     are not touched. The lead checker's amounts are not changed.
--  Stops without changing anything if a function differs from main. Safe to
--  run again. Undo: incentive-terms-ROLLBACK.sql (the amounts stay as saved).
-- ===========================================================================
begin;

do $pre$
begin
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = to_regprocedure('public.sales_incentive_add(uuid, uuid, text, integer, text, timestamptz)')) not in ('ec459fb686f2bda13fdcdb56c01b6453', 'a0ca665bacac6048978cd41d7bec8ab0') then
    raise exception 'sales_incentive_add is not the expected version';
  end if;
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = to_regprocedure('public.sales_incentive_amount(uuid, text, timestamptz)')) not in ('1456505598065288d54e6b4998292f7b', '2b1f6b740ee0035ba7756415349a7e50') then
    raise exception 'sales_incentive_amount is not the expected version';
  end if;
  if (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = to_regprocedure('public.admin_incentive_rule_save(jsonb, text)')) not in ('11fbafe457f3851ef85430321e766efb', '95cd41bb9b7f41e6193785c9e759e9fd') then
    raise exception 'admin_incentive_rule_save is not the expected version';
  end if;
end $pre$;

create or replace function public.sales_incentive_term(p_plan text, p_paid integer)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  -- Which package a win was, from what the shop paid (sales_win_from_payment
  -- and the CRM's own "won" both store 3,999 / 7,499 / 14,999).
  select case when p_plan = 'yearly' or coalesce(p_paid, 0) >= 14999 then 'yearly'
              when coalesce(p_paid, 0) >= 7499 then 'halfyearly'
              when coalesce(p_paid, 0) >= 3999 then 'quarterly'
              else 'monthly' end;
$fn$;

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
  v_n     text := case when p_plan in ('quarterly', 'halfyearly', 'yearly') then p_plan else 'monthly' end;
begin
  select st.value into v_cfg from public.sales_settings st where st.key = 'incentive';
  v_cfg := coalesce(v_cfg, '{}'::jsonb);
  v_after := case when jsonb_typeof(v_cfg->'slab_after') = 'number' then (v_cfg->>'slab_after')::numeric::integer else 10 end;
  select count(*) into v_count from public.sales_incentives i
   where i.staff_id = p_staff and i.status <> 'cancelled'
     and date_trunc('month', i.won_at at time zone 'Asia/Kolkata')::date = v_month;
  -- The normal amount per package (founder, 2026-12-19: 3 months 500, 6 months
  -- 1,000, 12 months 1,500; 'monthly' is the old 1,499 plan). From the
  -- (slab_after + 1)th shop the higher one, never lower than normal.
  v_num := case when jsonb_typeof(v_cfg->v_n) = 'number' then (v_cfg->>v_n)::numeric
                when v_n = 'monthly' and jsonb_typeof(v_cfg->'per_paid') = 'number' then (v_cfg->>'per_paid')::numeric
                else case v_n when 'yearly' then 1500 when 'halfyearly' then 1000 when 'quarterly' then 500 else 300 end end;
  if v_after > 0 and v_count >= v_after then
    v_num := greatest(v_num, case when v_n = 'yearly'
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
  v_term text := public.sales_incentive_term(p_plan, p_amount);
  v_plan text := case when public.sales_incentive_term(p_plan, p_amount) = 'yearly' then 'yearly' else 'monthly' end;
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
    v_amt := public.sales_incentive_amount(p_staff, v_term, coalesce(p_at, now()));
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
  -- One amount per package (2026-12-19). Optional, so an older Admin page can still save.
  foreach k in array array['quarterly', 'halfyearly'] loop
    if p_rule ? k then
      if jsonb_typeof(p_rule->k) <> 'number' or (p_rule->>k)::numeric < 0 or (p_rule->>k)::numeric <> trunc((p_rule->>k)::numeric) or (p_rule->>k)::numeric > 100000 then
        raise exception '% is out of range', k using errcode = '22023';
      end if;
      v := v || jsonb_build_object(k, trunc((p_rule->>k)::numeric)::integer);
    end if;
  end loop;
  if p_rule ? 'pay_day' then
    v := v || jsonb_build_object('pay_day', left(btrim(coalesce(p_rule->>'pay_day', '')), 80));
  end if;
  insert into public.sales_settings (key, value, updated_at) values ('incentive', v_old || v, now())
  on conflict (key) do update set value = public.sales_settings.value || v, updated_at = now();
  perform public.admin_log('incentive_rule', 'salary', 'incentive rule', v_old, v_old || v, p_reason);
  return v_old || v;
end;
$fn$;

revoke all on function public.sales_incentive_term(text, integer) from public, anon;
grant execute on function public.sales_incentive_term(text, integer) to authenticated, service_role;

-- The founder's amounts.
do $rates$
declare v_old jsonb := coalesce((select value from public.sales_settings where key = 'incentive'), '{}'::jsonb); v_new jsonb;
begin
  v_new := v_old || '{"quarterly": 500, "halfyearly": 1000, "yearly": 1500}'::jsonb;
  if v_new is distinct from v_old then
    insert into public.sales_settings (key, value, updated_at) values ('incentive', v_new, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
    perform public.admin_log('incentive_rule', 'salary', 'incentive rule', v_old, v_new, 'Founder 19 Dec: 3 months 500, 6 months 1,000, 12 months 1,500 (done by Claude Code)');
  end if;
end $rates$;

-- Incentives not yet earned get the new rate.
do $again$
declare r record; v_amt integer; v_n integer := 0;
begin
  for r in select i.lead_id, i.staff_id, i.plan, i.paid_amount, i.won_at, i.incentive from public.sales_incentives i
            where i.status in ('waiting', 'check') and i.basis <> 'verified' order by i.won_at
  loop
    v_amt := public.sales_incentive_amount(r.staff_id, public.sales_incentive_term(r.plan, r.paid_amount), r.won_at);
    if v_amt is distinct from r.incentive then
      update public.sales_incentives set incentive = v_amt where lead_id = r.lead_id and staff_id = r.staff_id;
      perform public.admin_log('incentive_rate', 'salary', r.lead_id::text, jsonb_build_object('incentive', r.incentive), jsonb_build_object('incentive', v_amt), 'New rate per package, 19 Dec');
      v_n := v_n + 1;
    end if;
  end loop;
  raise notice 'incentives moved to the new rate: %', v_n;
end $again$;

commit;
