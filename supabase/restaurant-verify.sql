-- ===========================================================================
--  PocketLink Restaurant  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
with t as (
  select c.oid, c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('dine_settings', 'dine_tables', 'dine_sessions', 'dine_rounds', 'dine_kitchen_marks')
),
f as (
  select p.oid, p.proname, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'dine\_%'
),
callable as (
  select unnest(array['dine_table', 'dine_order', 'dine_call', 'dine_pay_start', 'dine_bill',
                      'dine_board', 'dine_tables_save', 'dine_table_card', 'dine_settings_save',
                      'dine_staff_order', 'dine_paid', 'dine_print', 'dine_clear', 'dine_alert_done',
                      'dine_move', 'dine_kitchen', 'dine_round_set', 'dine_kitchen_order',
                      -- hotel-dine-forward.sql (2026-12-11): guests pick a table / room on the main page
                      'dine_places', 'dine_order_pick', 'dine_pick_status']) as name
)
select 'R1 the five tables exist with row level security on and no policies' as check_name,
       case when (select count(*) from t) = 5
             and not exists (select 1 from t where not relrowsecurity)
             and not exists (select 1 from pg_policy p where p.polrelid in (select oid from t))
            then 'PASS' else 'FAIL' end as result
union all
select 'R2 visitors and signed-in users cannot read or write the tables directly',
       case when not exists (
              select 1 from t, unnest(array['anon', 'authenticated']) r(role),
                            unnest(array['select', 'insert', 'update', 'delete']) a(priv)
               where has_table_privilege(r.role, t.oid, a.priv))
            then 'PASS' else 'FAIL' end
union all
select 'R3 the 18 app functions (21 with hotel-dine) exist and the shop app may call them',
       case when (select count(distinct f.proname) from f join callable c on c.name = f.proname) in (18, 21)
             and not exists (select 1 from f join callable c on c.name = f.proname
                              where not has_function_privilege('anon', f.oid, 'execute'))
            then 'PASS' else 'FAIL' end
union all
select 'R4 the helpers are not callable from the app',
       case when not exists (select 1 from f where f.proname not in (select name from callable)
                                               and (has_function_privilege('anon', f.oid, 'execute')
                                                 or has_function_privilege('authenticated', f.oid, 'execute')))
            then 'PASS' else 'FAIL' end
union all
select 'R5 every dine function pins search_path; all but dine_phone run as owner',
       case when not exists (select 1 from f where coalesce(f.proconfig::text, '') not like '%search_path=public, pg_temp%')
             and not exists (select 1 from f where not f.prosecdef and f.proname <> 'dine_phone')
            then 'PASS' else 'FAIL' end
union all
select 'R6 one open bill per table, one table per secret code',
       case when exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'dine_sessions_live_uq')
             and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'dine_tables_code_uq')
            then 'PASS' else 'FAIL' end;
