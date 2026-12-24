-- Undo of size-stock-forward.sql: one count per product, as before. Counts the
-- owners typed for each size stay in the shop's settings.
begin;
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.decrement_stock_on_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Skip non-sales rows (abandoned checkouts, empty item lists).
  if NEW.status = 'abandoned'
     or NEW.items is null
     or jsonb_typeof(NEW.items) <> 'array'
     or jsonb_array_length(NEW.items) = 0 then
    return NEW;
  end if;

  update public.stores s
  set config = jsonb_set(
        s.config,
        '{products}',
        (
          select jsonb_agg(
            case
              when jsonb_typeof(prod->'stock') = 'number' then
                jsonb_set(
                  prod,
                  '{stock}',
                  to_jsonb( greatest(0, (prod->>'stock')::numeric - coalesce(dec.qty, 0)) )
                )
              else prod
            end
            order by ord
          )
          from jsonb_array_elements(s.config->'products') with ordinality as pa(prod, ord)
          left join (
            select item->>'name' as name,
                   sum(coalesce(nullif(item->>'qty','')::numeric, 1)) as qty
            from jsonb_array_elements(NEW.items) as item
            where item->>'name' is not null
            group by item->>'name'
          ) dec on dec.name = prod->>'name'
        )
      )
  where s.slug = NEW.store_slug
    and jsonb_typeof(s.config->'products') = 'array';

  return NEW;
end;
$function$;

commit;
