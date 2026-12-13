-- hotel-dine-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Restaurants / hotels (2026-12-11): tables and rooms picked on the main page.

select 'tables and rooms' as check_name,
       case when exists (select 1 from information_schema.columns where table_name = 'dine_tables' and column_name = 'kind')
             and exists (select 1 from pg_constraint where conname = 'dine_tables_kind')
             and exists (select 1 from information_schema.columns where table_name = 'dine_rounds' and column_name = 'pick_token') then 'PASS' else 'FAIL' end as result
union all
select 'guests can call the three new functions (or hotel-link-only removed them)',
       case when to_regprocedure('public.dine_places(text)') is null and to_regprocedure('public.dine_order_pick(text, uuid, jsonb, text, text, text)') is null
             and to_regprocedure('public.dine_pick_status(text, text)') is null then 'PASS'
            when has_function_privilege('anon', to_regprocedure('public.dine_places(text)'), 'execute')
             and has_function_privilege('anon', to_regprocedure('public.dine_order_pick(text, uuid, jsonb, text, text, text)'), 'execute')
             and has_function_privilege('anon', to_regprocedure('public.dine_pick_status(text, text)'), 'execute') then 'PASS' else 'FAIL' end
union all
select 'the main page never gets a table code',
       case when to_regprocedure('public.dine_places(text)') is null
              or position('t.code' in pg_get_functiondef(to_regprocedure('public.dine_places(text)'))) = 0 then 'PASS' else 'FAIL' end
union all
select 'a picked order always waits for the staff',
       case when to_regprocedure('public.dine_order_pick(text, uuid, jsonb, text, text, text)') is null
              or position('set status = ''held''' in pg_get_functiondef(to_regprocedure('public.dine_order_pick(text, uuid, jsonb, text, text, text)'))) > 0 then 'PASS' else 'FAIL' end
union all
select 'the code only after the staff OK',
       case when to_regprocedure('public.dine_pick_status(text, text)') is null
              or position('r.status in (''new'', ''cooking'', ''ready'', ''served'') and t.active then t.code' in pg_get_functiondef(to_regprocedure('public.dine_pick_status(text, text)'))) > 0 then 'PASS' else 'FAIL' end
union all
select 'screens learn table or room',
       case when position('''kind''' in pg_get_functiondef('public.dine_board_json(text)'::regprocedure)) > 0 and position('''kind''' in pg_get_functiondef('public.dine_table_json(uuid)'::regprocedure)) > 0
             and position('''kind''' in pg_get_functiondef('public.dine_kitchen(text, text)'::regprocedure)) > 0 and position('''kind''' in pg_get_functiondef('public.dine_bill(text)'::regprocedure)) > 0
             and position('v_kind' in pg_get_functiondef('public.dine_tables_save(text, text, jsonb)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'a turned-down picked order frees the place',
       case when position('r.pick_token is not null' in pg_get_functiondef('public.dine_round_set(text, text, uuid, text)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end;
