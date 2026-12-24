-- Verifier for hotel-fixes-forward.sql. READ-ONLY: one SELECT.
-- After the forward: every row PASS. It calls none of the functions, so it
-- records no PIN attempt and touches no bill.

with want(sig, body) as (values
    ('public.dine_sync_paid(text)',                                'a66b53ccbf7e46724dd3687a49cdffa1'),
    ('public.dine_add_round(uuid,jsonb,text,text,text,boolean)',   '6ffc5dbe66abd420327fb1645eec8e29'),
    ('public.dine_call(text,text,text)',                           'd2e1dea52adec16603f1c9fb897b9c75'),
    ('public.dine_paid(text,text,uuid,text,numeric)',              '6e854e141f2e6740bdbdd8be407410bc'),
    ('public.dine_clear(text,text,uuid,boolean)',                  '09bc44eb8537ea3f31f4b3672eb4318f'),
    ('public.dine_alert_done(text,text,uuid,text)',                'f5ce9e98dbc7ba4d991c3d6f7ccefeb5'),
    ('public.dine_move(text,text,uuid,uuid)',                      '6a54f69d23cbd0f86a13ca3805289e10'),
    ('public.dine_kitchen_order(text,text,uuid,text)',             '65d60a673677633460c6945d642b4e2a'),
    ('public.dine_table_json(uuid)',                               '5eafe28f8e2679410a5445141973dc9a'),
    ('public.dine_board_json(text)',                               'ad0c5d955429852fda653d118e3d1dd8'),
    ('public.dine_kitchen(text,text)',                             'b6ef7c11579323c926e543087496a056'),
    ('public.dine_round_set(text,text,uuid,text)',                 '7c1081c7cc5ab429398c6080d1fd8b4d'),
    ('public.dine_bill_order(uuid,text)',                          '6cd90bf7fabed6141e2915c64b8f3e3e'),
    ('public.push_alert_on(jsonb,text)',                           '8bdcb34a46c52bb01c320eb9d851797e'),
    ('public.orders_push_events()',                                'e634c7d9ddebd5f298f7a6c7706bca4a'),
    ('public.get_order_by_token(uuid)',                            'dbdcc92b8e4e72607addaef650de69a8')
), added(sig, body, browser) as (values
    ('public.dine_stock_move(text,jsonb,integer,boolean)',         '1bfe1bff0ecd10375bd743176cb0bb71', false),
    ('public.dine_rounds_stock()',                                 '0ded7aaaa5572c1b492d11c6958fe7fe', false),
    ('public.dine_push(uuid,text,uuid)',                           'bf94100ea5e866ec04fab33cf224c36d', false),
    ('public.dine_alerts(text,text)',                              '4e457ae9e51a26805f75582a19f14dc3', true),
    ('public.dine_bill_fix(text,text,uuid,text)',                  '9c12284b266e64c294d102d37df28bf2', true)
), live as (
  select p.oid, md5(replace(p.prosrc, chr(13), '')) as body, p.prosecdef,
         coalesce(array_to_string(p.proconfig, ', '), '') as cfg
    from pg_proc p where p.pronamespace = 'public'::regnamespace
)
select 'H1' as grp, 'H1 the 16 changed functions are the reviewed versions' as check_name,
  case when (select count(*) from want w join live l on l.oid = to_regprocedure(w.sig) and l.body = w.body) = 16 then 'PASS' else 'FAIL' end as result
union all
select 'H2', 'H2 the 5 new functions are the reviewed versions, SECURITY DEFINER with a fixed search_path',
  case when (select count(*) from added a join live l on l.oid = to_regprocedure(a.sig) and l.body = a.body
              where l.prosecdef and l.cfg = 'search_path=public, pg_temp') = 5 then 'PASS' else 'FAIL' end
union all
select 'H3', 'H3 the browser can call only dine_alerts and dine_bill_fix of the new ones',
  case when (select bool_and(coalesce(has_function_privilege('anon', to_regprocedure(a.sig), 'execute'), false) = a.browser
                         and coalesce(has_function_privilege('authenticated', to_regprocedure(a.sig), 'execute'), false) = a.browser) from added a)
       then 'PASS' else 'FAIL' end
union all
select 'H4', 'H4 the browser can still call what guests, the owner and the kitchen use',
  case when (select bool_and(has_function_privilege('anon', to_regprocedure(s), 'execute'))
               from unnest(array['public.dine_call(text,text,text)', 'public.dine_paid(text,text,uuid,text,numeric)',
                 'public.dine_alert_done(text,text,uuid,text)', 'public.dine_move(text,text,uuid,uuid)', 'public.dine_kitchen(text,text)',
                 'public.dine_kitchen_order(text,text,uuid,text)', 'public.dine_round_set(text,text,uuid,text)', 'public.get_order_by_token(uuid)']) s)
       then 'PASS' else 'FAIL' end
union all
select 'H5', 'H5 and still cannot call the helpers',
  case when (select not bool_or(has_function_privilege('anon', to_regprocedure(s), 'execute'))
               from unnest(array['public.dine_sync_paid(text)', 'public.dine_add_round(uuid,jsonb,text,text,text,boolean)',
                 'public.dine_bill_order(uuid,text)', 'public.dine_board_json(text)', 'public.dine_table_json(uuid)']) s)
       then 'PASS' else 'FAIL' end
union all
select 'H6', 'H6 the new columns, the extra bill status and the two indexes exist',
  case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'dine_tables' and column_name = 'waiter_coming_at')
        and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'dine_rounds' and column_name = 'stock_taken')
        and exists (select 1 from pg_constraint where conrelid = 'public.dine_sessions'::regclass and conname = 'dine_sessions_status'
                       and pg_get_constraintdef(oid) like '%left%')
        and to_regclass('public.dine_rounds_waiting_idx') is not null and to_regclass('public.dine_sessions_open_idx') is not null
       then 'PASS' else 'FAIL' end
union all
select 'H7', 'H7 the stock trigger is on, and every accepted order has taken its stock',
  case when exists (select 1 from pg_trigger where tgrelid = 'public.dine_rounds'::regclass and tgname = 'dine_rounds_stock' and tgenabled = 'O')
        and not exists (select 1 from public.dine_rounds where status in ('new', 'cooking', 'ready', 'served') and not stock_taken)
       then 'PASS' else 'FAIL' end
union all
select 'H8', 'H8 the tables stay closed to the browser (RLS on, no read or write right)',
  case when (select bool_and(c.relrowsecurity and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                         and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
               from pg_class c where c.oid in ('public.dine_tables'::regclass, 'public.dine_sessions'::regclass, 'public.dine_rounds'::regclass,
                 'public.dine_settings'::regclass, 'public.dine_kitchen_marks'::regclass))
       then 'PASS' else 'FAIL' end
order by 1;
