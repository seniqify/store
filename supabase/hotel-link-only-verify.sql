-- hotel-link-only-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Hotels (2026-12-11): orders only from a table's / room's own link.

select 'no pick-a-table functions left' as check_name,
       case when to_regprocedure('public.dine_places(text)') is null
             and to_regprocedure('public.dine_order_pick(text, uuid, jsonb, text, text, text)') is null
             and to_regprocedure('public.dine_pick_status(text, text)') is null then 'PASS' else 'FAIL' end as result
union all
select 'a room''s bill reads Room service in Orders',
       case when position('Room service' in pg_get_functiondef('public.dine_bill_order(uuid, text)'::regprocedure)) > 0
             and position('v_kind' in pg_get_functiondef('public.dine_bill_order(uuid, text)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'rooms and their links are still there',
       case when exists (select 1 from information_schema.columns where table_name = 'dine_tables' and column_name = 'kind')
             and to_regprocedure('public.dine_table(text, text)') is not null and to_regprocedure('public.dine_order(text, text, jsonb, text, text, text)') is not null then 'PASS' else 'FAIL' end;
