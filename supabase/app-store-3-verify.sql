-- ===========================================================================
--  App store, part 3  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with n(id, kind) as (
  values ('dibbi', 'theme'), ('pallu', 'theme'), ('attar', 'theme'), ('kaanch', 'theme'), ('jaali', 'theme'), ('ramp', 'theme'),
         ('page-lookbook', 'widget'), ('page-gallery', 'widget'), ('page-story', 'widget'), ('page-spec', 'widget'), ('page-trust', 'widget')
), checks(id, what, ok) as (
  select 'A1', 'six premium themes and five product pages are on the price list, each with a price, for shops that sell products',
         (select count(*) = 11 and bool_and(i.price_paise >= 100 and i.fits = '{product}') from n join public.store_items i on i.id = n.id and i.kind = n.kind)
  union all
  select 'A2', 'what was on the list before is still there',
         (select count(*) = 37 from public.store_items i
           where i.id in ('paithani', 'vitrine', 'mul', 'sprint', 'circuit', 'bazaar', 'handloom', 'studio', 'raat', 'masala', 'barfi', 'mela', 'haazir', 'aaina', 'mandap', 'safar', 'haveli', 'sahyadri', 'samudra',
                          'saved', 'offer-card', 'scratch', 'arrival', 'sizes', 'festive', 'videos', 'questions', 'before-after', 'day-plan', 'story',
                          'google-analytics', 'google-ads', 'clarity', 'google-search', 'product-feed', 'orders-sheet', 'orders-zapier'))
  union all
  select 'A3', 'no shop uses one of them without owning it',
         not exists (select 1 from public.stores s join n on n.kind = 'theme' and s.config #>> '{theme,look,id}' = n.id
                      where not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = n.id))
         and not exists (select 1 from public.stores s join n on n.kind = 'widget' and s.config -> 'apps' ? n.id
                          where not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = n.id))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
