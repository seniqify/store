-- ===========================================================================
--  PocketLink Studio, part 2  --  ROLLBACK of studio-2-forward.sql
--
--  1. Run studio-1-forward.sql again: it puts its own studio_clean and
--     app_store_look back.
--  2. Run this file. Themes and shops keep what they have; a design longer than
--     12,000 characters can then not be saved again until it is shorter.
--     What owners filled in stays in the shops' settings and is not shown by the
--     page of part 1.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $undo$
begin
  if exists (select 1 from pg_proc p where p.oid in (to_regprocedure('public.studio_clean(jsonb)'), to_regprocedure('public.app_store_look(text,text,jsonb)')) and (p.prosrc like '%> 40000%' or p.prosrc like '%lookOwn%')) then
    raise exception 'run studio-1-forward.sql first - nothing changed';
  end if;
end;
$undo$;

drop policy if exists studio_photos_add on storage.objects;
drop policy if exists studio_photos_view on storage.objects;
drop policy if exists studio_photos_only_team_add on storage.objects;
drop policy if exists studio_photos_only_team_change on storage.objects;
drop policy if exists studio_photos_only_team_remove on storage.objects;
drop function if exists public.studio_photo_ok(text, text);

commit;
