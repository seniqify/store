-- =============================================================================
--  Bookings for service businesses  --  ROLLBACK of service-bookings-forward.sql
--  Drops the functions only. The four tables (svc_team, svc_bookings, svc_breaks,
--  svc_reminders) stay, closed to every browser: they hold real customers'
--  bookings. Take the site back first, or a booking page answers with an error.
-- =============================================================================
begin;
do $drop$
declare
  f record;
begin
  -- svc_json, svc_what take a table row; order does not matter, nothing else uses them.
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in (
       'svc_int', 'svc_rules', 'svc_pk', 'svc_lines', 'svc_mins', 'svc_ids', 'svc_total', 'svc_at', 'svc_when', 'svc_busy', 'svc_grid', 'svc_pick', 'svc_lock',
       'svc_json', 'svc_shop_json', 'svc_say', 'svc_what', 'svc_log', 'svc_bill', 'svc_shop', 'svc_slots', 'svc_book', 'svc_booking', 'svc_change', 'svc_do',
       'svc_board_json', 'svc_board', 'svc_alerts', 'svc_set', 'svc_add', 'svc_break_off', 'svc_team_save', 'svc_due', 'svc_due_sent', 'svc_work', 'svc_work_set',
       'svc_pay_info', 'svc_pay_started', 'svc_paid_online')
  loop
    execute format('drop function %s', f.sig);
  end loop;
end
$drop$;
commit;
