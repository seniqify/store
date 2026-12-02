-- ===========================================================================
--  Sales CRM: first sign-in  --  ROLLBACK
--  Drops the welcome / new-password step: nobody is asked to change their
--  password any more. Deploy the previous sales-staff edge function as well
--  (the new one calls sales_require_new_password; without it adding people
--  still works, the call just fails quietly).
-- ===========================================================================
begin;
drop function if exists public.sales_password_changed();
drop function if exists public.sales_require_new_password(uuid);
drop table if exists public.sales_temp_passwords;
alter table public.sales_staff drop column if exists password_changed_at;
alter table public.sales_staff drop column if exists must_change_password;
commit;
