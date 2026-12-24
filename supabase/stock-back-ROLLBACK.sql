-- Undo stock-back-forward.sql: a cancelled order no longer changes the stock.
-- Counts that already went back stay as they are. Safe to run again.
begin;
set local lock_timeout = '3s';

do $pre$
declare v text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.decrement_stock_on_order()');
  if v is null or v not in ('26a398814a7ba93f8715f1679f9c36bf', 'fe6f55e4a549501b1bd9dc9991b6716d') then
    raise exception 'preflight: decrement_stock_on_order() was changed after stock-back-forward.sql (%) - nothing changed', v;
  end if;
end
$pre$;

drop trigger if exists trg_stock_on_cancel on public.orders;
drop function if exists public.stock_on_cancel();

create or replace function public.decrement_stock_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_products jsonb;
  v_options  jsonb;
  v_changed  boolean := false;
  v_idx      integer;
  v_opt      integer;
  v_prod     jsonb;
  r          record;
begin
  -- Skip non-sales rows (abandoned checkouts, empty item lists).
  if NEW.status = 'abandoned'
     or NEW.items is null
     or jsonb_typeof(NEW.items) <> 'array'
     or jsonb_array_length(NEW.items) = 0 then
    return NEW;
  end if;

  -- An order is never lost over a stock count: anything unexpected is logged.
  begin
    -- Nothing in this shop is counted: leave the shop's row alone.
    if not exists (
      select 1 from public.stores s,
             jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p
       where s.slug = NEW.store_slug and jsonb_typeof(p -> 'stock') = 'number') then
      return NEW;
    end if;

    -- Two orders at the same moment take turns, so both are counted.
    select s.config -> 'products' into v_products
      from public.stores s where s.slug = NEW.store_slug for no key update;

    for r in
      select nullif(i ->> 'productId', '') as pid, i ->> 'name' as name, btrim(coalesce(i ->> 'variant', '')) as variant,
             sum(case when coalesce(i ->> 'qty', '') = '' then 1
                      when i ->> 'qty' ~ '^[0-9]{1,6}(\.[0-9]+)?$' then (i ->> 'qty')::numeric
                      else 0 end) as qty
        from jsonb_array_elements(NEW.items) i
       where jsonb_typeof(i) = 'object'
       group by 1, 2, 3
    loop
      continue when r.qty <= 0;

      -- The product by its id; by its name when the line has no id, or the
      -- product was made again since.
      v_idx := null;
      select (x.n - 1)::integer, x.value into v_idx, v_prod
        from jsonb_array_elements(v_products) with ordinality x(value, n)
       where r.pid is not null and x.value ->> 'id' = r.pid
       order by x.n limit 1;
      if v_idx is null then
        select (x.n - 1)::integer, x.value into v_idx, v_prod
          from jsonb_array_elements(v_products) with ordinality x(value, n)
         where x.value ->> 'name' = r.name
         order by x.n limit 1;
      end if;
      continue when v_idx is null or jsonb_typeof(v_prod -> 'stock') is distinct from 'number';

      v_options := case when jsonb_typeof(v_prod -> 'variants' -> 'options') = 'array' then v_prod -> 'variants' -> 'options' else '[]'::jsonb end;
      if exists (select 1 from jsonb_array_elements(v_options) o where jsonb_typeof(o -> 'stock') = 'number') then
        -- Counted for each size: the line says "8", or "8, Red" with a colour
        -- after it. The product's own number is the sum of its sizes.
        v_opt := null;
        select (x.n - 1)::integer into v_opt
          from jsonb_array_elements(v_options) with ordinality x(value, n)
         where coalesce(x.value ->> 'name', '') <> ''
           and (r.variant = btrim(x.value ->> 'name') or starts_with(r.variant, btrim(x.value ->> 'name') || ', '))
         order by length(x.value ->> 'name') desc, x.n limit 1;
        continue when v_opt is null or jsonb_typeof(v_options -> v_opt -> 'stock') is distinct from 'number';
        v_options := jsonb_set(v_options, array[v_opt::text, 'stock'],
                               to_jsonb(greatest(0, (v_options -> v_opt ->> 'stock')::numeric - r.qty)));
        v_products := jsonb_set(v_products, array[v_idx::text, 'variants', 'options'], v_options);
        v_products := jsonb_set(v_products, array[v_idx::text, 'stock'], (
          select to_jsonb(coalesce(sum(greatest(0, (o ->> 'stock')::numeric)), 0))
            from jsonb_array_elements(v_options) o where jsonb_typeof(o -> 'stock') = 'number'));
      else
        v_products := jsonb_set(v_products, array[v_idx::text, 'stock'],
                                to_jsonb(greatest(0, (v_prod ->> 'stock')::numeric - r.qty)));
      end if;
      v_changed := true;
    end loop;

    if v_changed then
      update public.stores s set config = jsonb_set(s.config, '{products}', v_products) where s.slug = NEW.store_slug;
    end if;
  exception when others then
    raise warning 'decrement_stock_on_order: % (order %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

drop function if exists public.stock_move(jsonb, jsonb, boolean);
drop table if exists public.order_stock;

commit;
