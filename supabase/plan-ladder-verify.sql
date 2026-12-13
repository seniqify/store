-- ===========================================================================
--  Plan ladder + packages (2026-12)  --  VERIFY (read-only)
--
--  Founder, 2026-12-12: a shop that does not renew goes active -> ending ->
--  grace (7 days, everything works) -> limited (to day 30: orders still come in
--  and ship; marketing WhatsApp messages stop) -> paused (the shop takes no new
--  orders). The free plan and shops without an end date are left as they are.
--  The app draws these lines in shared/plan-stage.mjs; this is the database
--  side:
--    1. store_plan_limited / store_plan_paused  (new, same rule)
--    2. orders_plan_paused_guard                (new BEFORE INSERT trigger)
--    3. cart_reminders_due, review_asks_due     (skip limited shops)
--    4. sales_win_from_payment                  (won amount by package length:
--                                                3,999 / 7,499 / 14,999)
--  Order confirmations and shipping updates are not touched.
--  Nobody is closed before 2027-01-14: a plan that ended before the ladder went
--  live (2026-12-15 IST) gets its 30 days from that day.
-- ===========================================================================

select 'L1' as grp, 'L1 the rule: free never; 6 days over works; 7 days over limited; paused from greatest(end, 2026-12-15 IST) + 30 days' as check_name,
  case when not public.store_plan_limited('{"plan":"free","planExpiresAt":"2020-01-01T00:00:00.000Z"}', now())
        and not public.store_plan_paused('{"plan":"free","planExpiresAt":"2020-01-01T00:00:00.000Z"}', now())
        and not public.store_plan_limited('{"plan":"premium"}', now())
        and not public.store_plan_limited('{"plan":"premium","planExpiresAt":"not a date"}', now())
        and not public.store_plan_limited('{"plan":"premium","planExpiresAt":"2026-02-31T00:00:00Z"}', now())
        and not public.store_plan_limited('{"plan":"premium","planExpiresAt":"2027-03-01T00:00:00.000Z"}', '2027-03-07T23:59:59Z')
        and public.store_plan_limited('{"plan":"premium","planExpiresAt":"2027-03-01T00:00:00.000Z"}', '2027-03-08T00:00:00Z')
        and not public.store_plan_paused('{"plan":"premium","planExpiresAt":"2027-03-01T00:00:00.000Z"}', '2027-03-30T23:59:59Z')
        and public.store_plan_paused('{"plan":"premium","planExpiresAt":"2027-03-01T00:00:00.000Z"}', '2027-03-31T00:00:00Z')
        and not public.store_plan_paused('{"plan":"premium","planExpiresAt":"2026-09-01T00:00:00.000Z"}', '2027-01-13T18:29:59Z')
        and public.store_plan_paused('{"plan":"premium","planExpiresAt":"2026-09-01T00:00:00.000Z"}', '2027-01-13T18:30:00Z')
       then 'PASS' else 'FAIL' end as result
union all
select 'L2', 'L2 the orders trigger is there: BEFORE INSERT, per row, enabled; orders_insert_guard still there',
  case when exists (select 1 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
                     where t.tgrelid = 'public.orders'::regclass and t.tgname = 'orders_plan_paused_guard'
                       and p.proname = 'orders_plan_paused_guard' and t.tgenabled = 'O'
                       and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4 and (t.tgtype & 1) = 1)
        and exists (select 1 from pg_trigger t where t.tgrelid = 'public.orders'::regclass and t.tgname = 'orders_insert_guard')
       then 'PASS' else 'FAIL' end
union all
select 'L3' as grp, 'L3 cart_reminders_due is the plan-ladder version' as check_name,
  case when (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = to_regprocedure('public.cart_reminders_due(integer, timestamptz)')) = '4cf73ee4e9ae5ded8e3351008f5f4743'
       then 'PASS' else 'FAIL' end as result
union all
select 'L4' as grp, 'L4 review_asks_due is the plan-ladder version' as check_name,
  case when (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = to_regprocedure('public.review_asks_due(integer, timestamptz)')) = '8d77b1ae8822c45288e2398e53d2b35f'
       then 'PASS' else 'FAIL' end as result
union all
select 'L5' as grp, 'L5 sales_win_from_payment is the plan-ladder version' as check_name,
  case when (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p where p.oid = to_regprocedure('public.sales_win_from_payment(text, timestamptz, timestamptz, timestamptz, boolean)')) = '46afe092792bf48635cedc1824ed7c0f'
       then 'PASS' else 'FAIL' end as result
union all
select 'L6', 'L6 browsers cannot call the helpers or the trigger function',
  case when not has_function_privilege('anon', 'public.store_plan_limited(jsonb, timestamptz)', 'execute')
        and not has_function_privilege('authenticated', 'public.store_plan_paused(jsonb, timestamptz)', 'execute')
        and not has_function_privilege('anon', 'public.orders_plan_paused_guard()', 'execute')
        and not has_function_privilege('anon', 'public.cart_reminders_due(integer, timestamptz)', 'execute')
        and not has_function_privilege('anon', 'public.sales_win_from_payment(text, timestamptz, timestamptz, timestamptz, boolean)', 'execute')
       then 'PASS' else 'FAIL' end
union all
select 'L7', 'L7 no shop is closed today (the first can close on 2027-01-14)',
  case when not exists (select 1 from public.stores s where public.store_plan_paused(s.config) and s.admin_status is distinct from 'deleted')
       then 'PASS' else 'FAIL' end
union all
select 'L8', 'L8 info: paid shops today: limited (marketing stopped) / ended, in grace / ending within 7 days',
  (select count(*) filter (where public.store_plan_limited(s.config))::text || ' limited, '
          || count(*) filter (where public.store_plan_limited(s.config, now() + interval '7 days') and not public.store_plan_limited(s.config))::text || ' in grace, '
          || count(*) filter (where public.store_plan_limited(s.config, now() + interval '14 days') and not public.store_plan_limited(s.config, now() + interval '7 days'))::text || ' ending'
     from public.stores s where s.admin_status is distinct from 'deleted');
