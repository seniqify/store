-- =============================================================================
--  Hotel: what a guest asks for one dish  --  FORWARD
--  (less spicy, extra spicy, no onion, no garlic, Jain)
--
--  On the table page these are taps, not typing, so a guest who reads Tamil is
--  understood by a kitchen that reads Marathi. Each order line may now carry
--  "asks": a list of those five words. Anything else is dropped.
--
--  Only dine_price_items changes (the one place a line is built from the menu).
--  Prices, options, stock checks and every message stay word for word. The bill
--  is untouched: dine_bill_lines never reads asks, so the same dish asked two
--  ways is still one bill line.
--
--  Run once; safe to run again. Then hotel-asks-verify.sql. Undo:
--  hotel-asks-ROLLBACK.sql.
-- =============================================================================

begin;

do $preflight$
declare
  v_md5 text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p
   where p.oid = to_regprocedure('public.dine_price_items(text,jsonb)');
  if v_md5 is null or v_md5 not in ('7ac527c89dbb8f53d387b75bfd2eef7d', '337f964300f452b8b310072424d04c16') then
    raise exception 'preflight: dine_price_items is not the version main has (md5 %) - nothing changed', v_md5;
  end if;
end;
$preflight$;

create or replace function public.dine_price_items(p_slug text, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_products jsonb;
  it         jsonb;
  p          jsonb;
  g          jsonb;
  v_opt      jsonb;
  v_qty      integer;
  v_price    numeric;
  v_want     text;
  v_picks    text[];
  v_asks     jsonb;
  gi         integer;
  v_lines    jsonb := '[]'::jsonb;
  v_sub      numeric := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one dish.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 40 then
    raise exception 'Too many dishes in one order. Send it in two parts.' using errcode = '22023';
  end if;
  select s.config -> 'products' into v_products from public.stores s where s.slug = p_slug;
  if v_products is null or jsonb_typeof(v_products) <> 'array' then
    raise exception 'The menu could not be found.' using errcode = 'P0002';
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    p := null;
    select x.value into p from jsonb_array_elements(v_products) x where x.value ->> 'id' = it ->> 'id' limit 1;
    if p is null then
      raise exception 'A dish is no longer on the menu. Refresh the menu and try again.' using errcode = 'P0001';
    end if;
    v_qty := case when (it ->> 'qty') ~ '^[0-9]{1,3}$' then (it ->> 'qty')::integer else 0 end;
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Quantity of % must be 1 to 50.', p ->> 'name' using errcode = '22023';
    end if;
    if lower(coalesce(p ->> 'inStock', '')) = 'false' then
      raise exception '% is not available right now.', p ->> 'name' using errcode = 'P0001';
    end if;
    if (p ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$' and (p ->> 'stock')::numeric <= 0 then
      raise exception '% is sold out.', p ->> 'name' using errcode = 'P0001';
    end if;

    v_price := case when (p ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then (p ->> 'price')::numeric end;
    v_picks := array[]::text[];
    v_want  := nullif(it ->> 'variant', '');

    if jsonb_typeof(p -> 'variants' -> 'options') = 'array' and jsonb_array_length(p -> 'variants' -> 'options') > 0 then
      v_opt := null;
      if v_want is null then
        v_opt := p -> 'variants' -> 'options' -> 0;
      else
        select o.value into v_opt from jsonb_array_elements(p -> 'variants' -> 'options') o
         where o.value ->> 'name' = v_want limit 1;
      end if;
      if v_opt is null then
        raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
      end if;
      if (v_opt ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then
        v_price := (v_opt ->> 'price')::numeric;
      end if;
      if coalesce(v_opt ->> 'name', '') <> '' then
        v_picks := v_picks || (v_opt ->> 'name');
      end if;
    elsif v_want is not null then
      raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
    end if;

    gi := 0;
    if jsonb_typeof(p -> 'variantExtras') = 'array' then
      for g in
        select x.value from jsonb_array_elements(p -> 'variantExtras') with ordinality x(value, n)
         where coalesce(x.value ->> 'label', '') <> ''
           and jsonb_typeof(x.value -> 'options') = 'array'
           and exists (select 1 from jsonb_array_elements(x.value -> 'options') o where coalesce(o.value ->> 'name', '') <> '')
         order by x.n
      loop
        v_want := case when jsonb_typeof(it -> 'extras') = 'array' then nullif(it -> 'extras' ->> gi, '') end;
        v_opt := null;
        if v_want is null then
          select o.value into v_opt from jsonb_array_elements(g -> 'options') with ordinality o(value, n)
           where coalesce(o.value ->> 'name', '') <> '' order by o.n limit 1;
        else
          select o.value into v_opt from jsonb_array_elements(g -> 'options') o
           where o.value ->> 'name' = v_want limit 1;
        end if;
        if v_opt is null then
          raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
        end if;
        v_picks := v_picks || (v_opt ->> 'name');
        if (v_opt ->> 'addPrice') ~ '^-?[0-9]+(\.[0-9]+)?$' then
          v_price := coalesce(v_price, 0) + (v_opt ->> 'addPrice')::numeric;
        end if;
        gi := gi + 1;
      end loop;
    end if;

    if v_price is null or v_price < 0 or v_price > 1000000 then
      raise exception '% has no price on the menu.', p ->> 'name' using errcode = 'P0001';
    end if;

    -- What the guest tapped for this dish (never free text): only the known
    -- words, in the order tapped, once each. The kitchen reads them in its own
    -- language (src/utils/menuText.js, ASKS).
    v_asks := (
      select jsonb_agg(z.ask order by z.n)
        from (select a.ask, min(a.n) as n
                from jsonb_array_elements_text(case when jsonb_typeof(it -> 'asks') = 'array' then it -> 'asks' else '[]'::jsonb end)
                     with ordinality a(ask, n)
               where a.ask in ('less_spicy', 'extra_spicy', 'no_onion', 'no_garlic', 'jain')
               group by a.ask) z);

    v_lines := v_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'productId', p ->> 'id',
      'name',      left(coalesce(p ->> 'name', ''), 120),
      'price',     v_price,
      'qty',       v_qty,
      'variant',   case when cardinality(v_picks) > 0 then array_to_string(v_picks, ', ') end,
      'foodType',  nullif(p ->> 'foodType', ''),
      'asks',      v_asks
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
$fn$;

revoke all on function public.dine_price_items(text, jsonb) from public, anon, authenticated;

commit;
