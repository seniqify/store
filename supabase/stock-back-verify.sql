-- Verifier for stock-back-forward.sql. READ-ONLY. Every row PASS.
with f(sig, body) as (values
  ('public.stock_move(jsonb,jsonb,boolean)', 'bf96aebe216ddfe904b94cccef735989'),
  ('public.decrement_stock_on_order()', '26a398814a7ba93f8715f1679f9c36bf'),
  ('public.stock_on_cancel()', '97a0f188bdf6cf480353dc640ea513e8'))
select 'B1 ' || f.sig as check,
       case when (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.sig)) = f.body then 'PASS' else 'FAIL' end as result
  from f
union all select 'B2 ' || t.name || ' is on',
       case when exists (select 1 from pg_trigger g where g.tgname = t.name and g.tgrelid = 'public.orders'::regclass and g.tgenabled = 'O') then 'PASS' else 'FAIL' end
  from (values ('trg_decrement_stock'), ('trg_stock_on_cancel')) t(name)
union all select 'B3 only the server sees what an order took',
       case when (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.order_stock'))
             and not has_table_privilege('anon', 'public.order_stock', 'select,insert,update,delete')
             and not has_table_privilege('authenticated', 'public.order_stock', 'select,insert,update,delete')
             and not has_function_privilege('anon', 'public.stock_move(jsonb,jsonb,boolean)', 'execute')
       then 'PASS' else 'FAIL' end
union all select 'B4 a cancelled order has given its items back',
       case when not exists (
         select 1 from public.order_stock n join public.orders o on o.id = n.order_id
          where (o.status = 'cancelled') <> (n.back_at is not null)) then 'PASS' else 'FAIL' end
order by 1;
