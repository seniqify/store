-- =============================================================================
--  Hotel and lodge: room bookings  --  ROLLBACK of hotel-rooms-forward.sql
--  Drops the functions only. The three tables (stay_bookings, stay_nights,
--  stay_rooms) stay, closed to every browser: they hold real guests' bookings.
--  Take the site back first, or a stay page answers with an error.
-- =============================================================================
begin;
do $drop$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'stay_num', 'stay_date', 'stay_today', 'stay_day', 'stay_many', 'stay_rules', 'stay_type', 'stay_price', 'stay_nights_for', 'stay_lock', 'stay_tidy',
       'stay_busy', 'stay_hold', 'stay_table', 'stay_table_make', 'stay_food', 'stay_food_paid', 'stay_paid_sum', 'stay_bill', 'stay_how', 'stay_what',
       'stay_log', 'stay_say', 'stay_order', 'stay_json', 'stay_shop_json', 'stay_keep', 'stay_shop', 'stay_book', 'stay_booking', 'stay_cancel',
       'stay_change', 'stay_dirty', 'stay_checkin', 'stay_kyc', 'stay_do', 'stay_board_json', 'stay_board', 'stay_alerts', 'stay_set', 'stay_add',
       'stay_room', 'stay_register', 'stay_cards', 'stay_pay_info', 'stay_pay_started', 'stay_paid_online')
  loop
    execute format('drop function %s', f.sig);
  end loop;
end
$drop$;
commit;
