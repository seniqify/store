-- A cancelled order gives its items back to the stock (25 December 2026).
--
-- When an order is saved, what it really took is noted in order_stock (an order
-- for 2 when 1 was left took 1). When that order is cancelled, exactly that goes
-- back, once. When it is restored, it is taken again.
--
-- Orders saved before this file have no note, so cancelling them changes no
-- stock. A status change is never lost over a stock count.
--
-- Safe to run again. Undo: stock-back-ROLLBACK.sql. Check: stock-back-verify.sql.
-- After this file, do not run size-stock-forward.sql again.
begin;
set local lock_timeout = '3s';

do $pre$
declare v text;
begin
  if to_regprocedure('public.decrement_stock_on_order()') is null then
    raise exception 'preflight: decrement_stock_on_order() is missing - nothing changed';
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.decrement_stock_on_order()');
  if v not in ('fe6f55e4a549501b1bd9dc9991b6716d', '26a398814a7ba93f8715f1679f9c36bf') then
    raise exception 'preflight: decrement_stock_on_order() is not the version this file was made for (%) - nothing changed', v;
  end if;
end
$pre$;

-- What each order took. Only the database's own functions read or write it.
create table if not exists public.order_stock (
  order_id uuid primary key references public.orders (id) on delete cascade,
  taken    jsonb not null default '[]'::jsonb,
  back_at  timestamptz
);
alter table public.order_stock enable row level security;
revoke all on table public.order_stock from public, anon, authenticated;

-- One rule for both ways. p_lines are order lines (productId, name, variant,
-- qty). Returns the products with their new counts, and what was really moved.
create or replace function public.stock_move(p_products jsonb, p_lines jsonb, p_back boolean)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  v_products jsonb := p_products;
  v_moved    jsonb := '[]'::jsonb;
  v_options  jsonb;
  v_idx      integer;
  v_opt      integer;
  v_prod     jsonb;
  v_left     numeric;
  v_qty      numeric;
  r          record;
begin
  if jsonb_typeof(p_products) is distinct from 'array' or jsonb_typeof(p_lines) is distinct from 'array' then
    return jsonb_build_object('products', p_products, 'lines', v_moved);
  end if;

  for r in
    select nullif(i ->> 'productId', '') as pid, i ->> 'name' as name, btrim(coalesce(i ->> 'variant', '')) as variant,
           sum(case when coalesce(i ->> 'qty', '') = '' then 1
                    when i ->> 'qty' ~ '^[0-9]{1,6}(\.[0-9]+)?$' then (i ->> 'qty')::numeric
                    else 0 end) as qty
      from jsonb_array_elements(p_lines) i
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
      v_left := greatest(0, (v_options -> v_opt ->> 'stock')::numeric);
      v_qty := case when p_back then r.qty else least(v_left, r.qty) end;
      v_options := jsonb_set(v_options, array[v_opt::text, 'stock'], to_jsonb(case when p_back then v_left + v_qty else v_left - v_qty end));
      v_products := jsonb_set(v_products, array[v_idx::text, 'variants', 'options'], v_options);
      v_products := jsonb_set(v_products, array[v_idx::text, 'stock'], (
        select to_jsonb(coalesce(sum(greatest(0, (o ->> 'stock')::numeric)), 0))
          from jsonb_array_elements(v_options) o where jsonb_typeof(o -> 'stock') = 'number'));
    else
      v_left := greatest(0, (v_prod ->> 'stock')::numeric);
      v_qty := case when p_back then r.qty else least(v_left, r.qty) end;
      v_products := jsonb_set(v_products, array[v_idx::text, 'stock'], to_jsonb(case when p_back then v_left + v_qty else v_left - v_qty end));
    end if;
    if v_qty > 0 then
      v_moved := v_moved || jsonb_build_object('productId', v_prod ->> 'id', 'name', v_prod ->> 'name', 'variant', r.variant, 'qty', v_qty);
    end if;
  end loop;
  return jsonb_build_object('products', v_products, 'lines', v_moved);
end;
$fn$;

-- After every new order (trg_decrement_stock): take it from the stock, note it.
create or replace function public.decrement_stock_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_products jsonb;
  v_move     jsonb;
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
    v_move := public.stock_move(v_products, NEW.items, false);
    if v_move -> 'lines' <> '[]'::jsonb then
      update public.stores s set config = jsonb_set(s.config, '{products}', v_move -> 'products') where s.slug = NEW.store_slug;
      insert into public.order_stock (order_id, taken) values (NEW.id, v_move -> 'lines') on conflict (order_id) do nothing;
    end if;
  exception when others then
    raise warning 'decrement_stock_on_order: % (order %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

-- After an order is cancelled, or a cancelled one is restored.
create or replace function public.stock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_products jsonb;
  v_note     public.order_stock%rowtype;
  v_move     jsonb;
  v_back     boolean := coalesce(NEW.status = 'cancelled', false);
begin
  begin
    select * into v_note from public.order_stock n where n.order_id = NEW.id for update;
    -- No note: it took nothing. Already given back, or already taken: once is enough.
    if not found or v_back = (v_note.back_at is not null) or NEW.status = 'abandoned' then
      return NEW;
    end if;

    select s.config -> 'products' into v_products
      from public.stores s where s.slug = NEW.store_slug for no key update;
    v_move := public.stock_move(v_products, case when v_back then v_note.taken else NEW.items end, v_back);
    if v_move -> 'lines' <> '[]'::jsonb then
      update public.stores s set config = jsonb_set(s.config, '{products}', v_move -> 'products') where s.slug = NEW.store_slug;
    end if;
    update public.order_stock n
       set back_at = case when v_back then now() end,
           taken   = case when v_back then n.taken else v_move -> 'lines' end
     where n.order_id = NEW.id;
  exception when others then
    raise warning 'stock_on_cancel: % (order %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

revoke all on function public.stock_move(jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.stock_on_cancel() from public, anon, authenticated;

drop trigger if exists trg_stock_on_cancel on public.orders;
create trigger trg_stock_on_cancel
  after update on public.orders
  for each row
  when ((old.status is not distinct from 'cancelled') is distinct from (new.status is not distinct from 'cancelled'))
  execute function public.stock_on_cancel();

commit;
