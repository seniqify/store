-- ===========================================================================
--  PocketLink Restaurant  --  ROLLBACK
--
--  Removes every dine_* function. The five tables are KEPT, with their rows
--  (tables, bills, orders sent): dropping them would lose restaurants' data.
--  With the functions gone nothing can read or write them (RLS on, no grants).
--  Bills already paid stay in public.orders as normal orders.
--  To remove the tables as well, after making sure nobody needs the data:
--    drop table public.dine_kitchen_marks, public.dine_rounds,
--               public.dine_sessions, public.dine_tables, public.dine_settings;
-- ===========================================================================
begin;
drop function if exists public.dine_table(text, text);
drop function if exists public.dine_order(text, text, jsonb, text, text, text);
drop function if exists public.dine_call(text, text, text);
drop function if exists public.dine_pay_start(text, text, numeric);
drop function if exists public.dine_bill(text);
drop function if exists public.dine_board(text, text);
drop function if exists public.dine_tables_save(text, text, jsonb);
drop function if exists public.dine_table_card(text, text, uuid, text);
drop function if exists public.dine_settings_save(text, text, jsonb);
drop function if exists public.dine_staff_order(text, text, uuid, jsonb, text, text, text);
drop function if exists public.dine_paid(text, text, uuid, text, numeric);
drop function if exists public.dine_print(text, text, uuid);
drop function if exists public.dine_clear(text, text, uuid, boolean);
drop function if exists public.dine_alert_done(text, text, uuid, text);
drop function if exists public.dine_move(text, text, uuid, uuid);
drop function if exists public.dine_kitchen(text, text);
drop function if exists public.dine_round_set(text, text, uuid, text);
drop function if exists public.dine_kitchen_order(text, text, uuid, text);
drop function if exists public.dine_add_round(uuid, jsonb, text, text, text, boolean);
drop function if exists public.dine_table_by_code(text, text);
drop function if exists public.dine_board_json(text);
drop function if exists public.dine_table_json(uuid);
drop function if exists public.dine_bill_resync(uuid);
drop function if exists public.dine_bill_order(uuid, text);
drop function if exists public.dine_bill_no(uuid);
drop function if exists public.dine_sync_paid(text);
drop function if exists public.dine_session_json(uuid, boolean);
drop function if exists public.dine_settings_json(text, boolean);
drop function if exists public.dine_bill_lines(uuid);
drop function if exists public.dine_totals(uuid);
drop function if exists public.dine_price_items(text, jsonb);
drop function if exists public.dine_kitchen_ok(text, text);
drop function if exists public.dine_store_open(text);
drop function if exists public.dine_phone(text);
drop function if exists public.dine_new_code();
commit;
