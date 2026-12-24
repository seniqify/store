-- Verifier for waiter-check-forward.sql. READ-ONLY: one SELECT.
-- After the forward: every row PASS. It calls none of the functions, so it
-- records no PIN attempt and touches no order.

with want(sig, body) as (values
    ('public.dine_price_items(text,jsonb)',                                                  'f2fe20dab4b19049a9646bc4e66397b1'),
    ('public.dine_settings_json(text,boolean)',                                              '00467ced9522270c3a7bbd4b774fc2be'),
    ('public.dine_settings_save(text,text,jsonb)',                                           '179e54529ce43f3b746274cf7b19b7ca'),
    ('public.dine_session_json(uuid,boolean)',                                               '1ad2266994c2c518515c44eae27ca484'),
    ('public.dine_sync_paid(text)',                                                          '0ad6638384534176c69f6679fac29fa0'),
    ('public.dine_add_round(uuid,jsonb,text,text,text,boolean)',                             'b0ad9026b935fd637095566e242dc698'),
    ('public.dine_call(text,text,text)',                                                     '19abc8e4007c3eeb9e664bfc99fd9e75'),
    ('public.dine_table_json(uuid)',                                                         'e77e6ce0da1d18fc337289ff90b60811'),
    ('public.dine_staff_order(text,text,uuid,jsonb,text,text,text)',                         'd8df17e35f538a0afc6ceef1ff990a7c'),
    ('public.dine_paid(text,text,uuid,text,numeric)',                                        '7cba9f28c06f64fcef77a5d88187abb7'),
    ('public.dine_clear(text,text,uuid,boolean)',                                            '361f9c94310252f2a080fe2bea4e7b68'),
    ('public.dine_alert_done(text,text,uuid,text)',                                          '4a6543b7209a1728e39aff5ebb3f28d3'),
    ('public.dine_bill_fix(text,text,uuid,text)',                                            '15b3c3dac94b72ea4f14762e061c6a81'),
    ('public.dine_kitchen(text,text)',                                                       '34ca06bab721708d20b2382b95c930be'),
    ('public.dine_kitchen_order(text,text,uuid,text)',                                       '80ae1c566e62fab028793cb60f777b97'),
    ('public.dine_alerts(text,text)',                                                        'c307fbf480822701309acf178b40ffa4'),
    ('public.dine_rounds_stock()',                                                           '09f60cde3d4d898ee7f32e4d64f86073'),
    ('public.push_enqueue(text,text,uuid,text,text,text,text,text,jsonb)',                   '5d75875be3b52d3c6f30bfad4b01dafe'),
    ('public.push_claim(integer)',                                                           'a582c549f4aadce6553b1cee3e6f38a0'),
    ('public.dine_board(text,text)',                                                         '16e5ae96ac9fd2eb0299150ec5f8c7fe'),
    ('public.dine_tables_save(text,text,jsonb)',                                             '056b1f914074835dafe55108d8c7b734'),
    ('public.dine_table_card(text,text,uuid,text)',                                          '66ad8265d497efa5fdaa049b67676ebf'),
    ('public.dine_print(text,text,uuid)',                                                    'cda6c16e4ea10f4e33bca19a04ea8e0d'),
    ('public.dine_move(text,text,uuid,uuid)',                                                'a245330b07ff3ece5ba24fe12708411a'),
    ('public.dine_round_set(text,text,uuid,text)',                                           '0d862a431dddca356f47230c6b9e9b2f')
), added(sig, body, browser) as (values
    ('public.dine_day()',                                                                    '552bc714487bda09a4f33eafd4a6ba64', false),
    ('public.dine_off_today(text)',                                                          'd666139e1195a640f94459a0a2e26642', false),
    ('public.dine_who(text,text,boolean)',                                                   '9ac5c5c7131e7b2f1a04099b4c57cc41', false),
    ('public.dine_refused()',                                                                'b1fbdc98aa52588b8a0e48e997959e1d', false),
    ('public.dine_on_duty(text)',                                                            'c66683e272ef18047a780ae723e367c3', false),
    ('public.dine_note(text,text,text,text,text,numeric)',                                   'e57a828f2a8a297358f274327e9c70d6', false),
    ('public.dine_next_kot(text)',                                                           '4299cd8d1d32f7a16d63154381975089', false),
    ('public.dine_rounds_lines()',                                                           '70a505bd6c097b24557a8e946c8c7b29', false),
    ('public.dine_lock_round(text,uuid)',                                                    'a9b7f55c3d57dfb3da1342d69b064e7f', false),
    ('public.dine_line(jsonb,integer)',                                                      '45a768522fede98e3a687a25de7bfe56', false),
    ('public.dine_put_line(jsonb,integer,jsonb)',                                            '6941f3f6e5de2ed65fbffc4c1b2d22f2', false),
    ('public.dine_free_if_empty(uuid)',                                                      'caabc49509acdbef12e951043cc031d6', false),
    ('public.dine_view(text,jsonb)',                                                         'ab4c46ca11b06a9d23227838deaa39ed', false),
    ('public.dine_guest_lines(jsonb)',                                                       '4f8c35841931cd2c1bd34c968dbbf243', false),
    ('public.dine_ring(uuid,text,uuid,integer)',                                             'fcbd173b2dfe3f7a5f6275828dcf555d', false),
    ('public.dine_flush(text)',                                                              '8ab2e0fa0f5710a6514c9d32e6001d14', false),
    ('public.dine_tick()',                                                                   'a12f9b113c68b26cd6e913b45fde8d5d', false),
    ('public.dine_floor(text,text)',                                                         '26659b7c8557adcb51d2e70890f1f318', true),
    ('public.dine_check(text,text,uuid,integer,jsonb,text)',                                 '53f93bae027d8af4fd8a8028a2c4a40c', true),
    ('public.dine_round_cancel(text,text,uuid,text)',                                        'f431d7feba00f016c6772e507ec7846f', true),
    ('public.dine_line_set(text,text,uuid,integer,text)',                                    '8600c28ae826929fab47f0d5e9a678dc', true),
    ('public.dine_line_stop(text,text,uuid,integer,text,text)',                              'e07be6a01fdf19cfc1160ed47d282021', true),
    ('public.dine_answer(text,text,uuid,integer,boolean,text)',                              '6bc0074303f1b1cd503dcb806d6aae00', true),
    ('public.dine_gone_ok(text,text,uuid,integer,text)',                                     '3369c7dcb17615cb29655f9926c7396d', true),
    ('public.dine_guest_round(text,text,uuid,text,jsonb,text)',                              'e3db91aec5dcb41cbf47c3e2684abe2e', true),
    ('public.dine_ask(text,text,uuid,integer,integer)',                                      'a9335bc0f11c61d56afdb4c70c761349', true),
    ('public.dine_kitchen_line(text,text,uuid,integer,text)',                                '590cc5c11d1412b710bee384393dd3ef', true),
    ('public.dine_off(text)',                                                                '3ef103c766a2437105dd4902394b9891', true),
    ('public.dine_off_set(text,text,text,boolean)',                                          '0d1620e30c50f90d1b8aea5ad68259ff', true),
    ('public.dine_staff_save(text,text,text,uuid,text,text,boolean)',                        'ee64653e520b49e987dd8c9e35dc193d', true),
    ('public.dine_waiter_push(text,text,text,text,text,boolean)',                            'fe1d816295e19325980762d2df49327c', true),
    ('public.dine_log_list(text,text)',                                                      'b6dd1288900461dc8ac1d593b38a9544', true)
), live as (
  select p.oid, md5(replace(p.prosrc, chr(13), '')) as body, p.prosecdef,
         coalesce(array_to_string(p.proconfig, ', '), '') as cfg
    from pg_proc p where p.pronamespace = 'public'::regnamespace
)
select 'W1' as grp, 'W1 the 25 changed functions are the reviewed versions' as check_name,
  case when (select count(*) from want w join live l on l.oid = to_regprocedure(w.sig) and l.body = w.body) = 25
        and to_regprocedure('public.dine_push(uuid,text,uuid)') is null then 'PASS' else 'FAIL' end as result
union all
select 'W2', 'W2 the 32 new functions are the reviewed versions with a fixed search_path',
  case when (select count(*) from added a join live l on l.oid = to_regprocedure(a.sig) and l.body = a.body
              where l.cfg = 'search_path=public, pg_temp') = 32 then 'PASS' else 'FAIL' end
union all
select 'W3', 'W3 the browser can call only the 15 it needs',
  case when not exists (select 1 from added a where to_regprocedure(a.sig) is null
              or has_function_privilege('anon', to_regprocedure(a.sig), 'execute') <> a.browser
              or has_function_privilege('authenticated', to_regprocedure(a.sig), 'execute') <> a.browser) then 'PASS' else 'FAIL' end
union all
select 'W4', 'W4 waiters and the change log: no browser rights, RLS on',
  case when (select count(*) from pg_class c where c.oid in ('public.dine_staff'::regclass, 'public.dine_log'::regclass) and c.relrowsecurity) = 2
        and not has_table_privilege('anon', 'public.dine_staff', 'select,insert,update,delete')
        and not has_table_privilege('authenticated', 'public.dine_staff', 'select,insert,update,delete')
        and not has_table_privilege('anon', 'public.dine_log', 'select,insert,update,delete')
        and not has_table_privilege('authenticated', 'public.dine_log', 'select,insert,update,delete') then 'PASS' else 'FAIL' end
union all
select 'W5', 'W5 both triggers are on the orders of a table',
  case when (select count(*) from pg_trigger t where t.tgrelid = 'public.dine_rounds'::regclass and not t.tgisinternal and t.tgenabled <> 'D'
              and t.tgname in ('dine_rounds_lines', 'dine_rounds_stock')) = 2 then 'PASS' else 'FAIL' end
union all
select 'W6', 'W6 every dish of an open order has its number and state',
  case when not exists (select 1 from public.dine_rounds r, jsonb_array_elements(case when jsonb_typeof(r.items) = 'array' then r.items else '[]'::jsonb end) i
              where r.status in ('held', 'new', 'cooking', 'ready') and not (i.value ? 'lid' and i.value ? 'st')) then 'PASS' else 'FAIL' end
union all
select 'W7', 'W7 the minute clock is running',
  case when exists (select 1 from cron.job j where j.jobname = 'pocketlink-dine-tick' and j.active and j.schedule = '* * * * *') then 'PASS' else 'FAIL' end
union all
select 'W8', 'W8 alerts can go to a waiter, and the settings know "every"',
  case when exists (select 1 from pg_constraint c where c.conname = 'push_subscriptions_audience' and pg_get_constraintdef(c.oid) ~ 'waiter')
        and exists (select 1 from pg_constraint c where c.conname = 'push_outbox_audience' and pg_get_constraintdef(c.oid) ~ 'waiter')
        and exists (select 1 from pg_constraint c where c.conname = 'dine_settings_first_order' and pg_get_constraintdef(c.oid) ~ 'every') then 'PASS' else 'FAIL' end
order by grp;
