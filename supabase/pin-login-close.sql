-- pin-login, last step: the old PIN hash stops working.
--
-- Run a day after the app with pin-login is live. Anyone with a page still open
-- from before then types their PIN once more. Nobody has to reset a PIN.
--
-- It also moves the PINs of shops that have not signed in since to bcrypt (no
-- PIN changes). 50 at a time, so saving a shop never waits long: run it again
-- until "still_old" is 0.
-- Undo: pin-login-ROLLBACK.sql.
begin;
set local lock_timeout = '3s';
update public.store_auth_settings set accept_old_hash = false;
delete from public.store_sessions where token_hash like 'old:%';
with batch as (
  select slug from public.stores where pin ~ '^[0-9a-f]{64}$' order by slug limit 50 for update
)
update public.stores s set pin = extensions.crypt(s.pin, extensions.gen_salt('bf', 10)) from batch where s.slug = batch.slug;
commit;
select count(*) filter (where pin !~ '^\$2a\$') as still_old, count(*) as shops from public.stores;
