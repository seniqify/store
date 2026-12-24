-- Verifier for size-stock-forward.sql. READ-ONLY. Every row PASS.
select 'Z1 stock is lowered for the size that was bought' as check,
       case when (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.decrement_stock_on_order()')) = 'fe6f55e4a549501b1bd9dc9991b6716d' then 'PASS' else 'FAIL' end as result
union all select 'Z2 it still runs after every new order',
       case when exists (select 1 from pg_trigger where tgname = 'trg_decrement_stock' and tgrelid = 'public.orders'::regclass and tgenabled = 'O') then 'PASS' else 'FAIL' end
union all select 'Z3 a product counted by size has the sum as its own number',
       case when not exists (
         select 1 from public.stores s,
                jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p
          where jsonb_typeof(p -> 'variants' -> 'options') = 'array'
            and exists (select 1 from jsonb_array_elements(p -> 'variants' -> 'options') o where jsonb_typeof(o -> 'stock') = 'number')
            and (p ->> 'stock')::numeric is distinct from (
              select sum((o ->> 'stock')::numeric) from jsonb_array_elements(p -> 'variants' -> 'options') o where jsonb_typeof(o -> 'stock') = 'number'))
       then 'PASS' else 'FAIL' end
order by 1;
