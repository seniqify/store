-- ===========================================================================
--  App store, part 3: premium themes and product pages  --  FORWARD
--  (founder, 2027-01-02: "more theme ... we need premium theme and few product
--  page themes also")   Run after app-store-2-forward.sql.
--
--  Only new rows on the price list: six premium themes, and five designs for
--  the page a product opens on. Such a page is sold and worn like a widget, so
--  nothing else in the database changes. No shop's page changes either.
--
--  A price is where it was for everything else: here once, and then in
--  Admin > App store. Running this again never changes a price.
--
--  Safe to run again. Check: app-store-3-verify.sql. Undo: app-store-3-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_other text;
begin
  if to_regclass('public.store_items') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'store_items' and column_name = 'fits') then
    raise exception 'preflight: run app-store-2-forward.sql first - nothing changed';
  end if;
  -- None of these names may already be something else.
  select string_agg(i.id, ', ') into v_other
    from public.store_items i
    join (values ('dibbi', 'theme'), ('pallu', 'theme'), ('attar', 'theme'), ('kaanch', 'theme'), ('jaali', 'theme'), ('ramp', 'theme'),
                 ('page-lookbook', 'widget'), ('page-gallery', 'widget'), ('page-story', 'widget'), ('page-spec', 'widget'), ('page-trust', 'widget')) n(id, kind) on n.id = i.id
   where i.kind <> n.kind or i.fits <> '{product}';
  if v_other is not null then
    raise exception 'preflight: % is already something else in the store - nothing changed', v_other;
  end if;
end
$pre$;

insert into public.store_items (id, kind, name, price_paise, sort, fits) values
  ('dibbi',         'theme',  'Dibbi',    149900, 130, '{product}'),
  ('pallu',         'theme',  'Pallu',    149900, 140, '{product}'),
  ('attar',         'theme',  'Attar',    149900, 150, '{product}'),
  ('kaanch',        'theme',  'Kaanch',   149900, 160, '{product}'),
  ('jaali',         'theme',  'Jaali',    149900, 170, '{product}'),
  ('ramp',          'theme',  'Ramp',     149900, 180, '{product}'),
  ('page-lookbook', 'widget', 'Lookbook',  39900, 350, '{product}'),
  ('page-gallery',  'widget', 'Gallery',   39900, 355, '{product}'),
  ('page-story',    'widget', 'Story',     39900, 360, '{product}'),
  ('page-spec',     'widget', 'Details',   39900, 365, '{product}'),
  ('page-trust',    'widget', 'Trust',     39900, 370, '{product}')
on conflict (id) do nothing;

commit;
