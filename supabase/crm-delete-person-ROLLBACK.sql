-- ===========================================================================
--  Sales CRM: delete a person  --  ROLLBACK
--  Drops the mark. People deleted with their record kept show again in Team
--  as switched off ("left or paused"); their logins stay blocked. Deploy the
--  previous sales-staff edge function as well, or Delete stops working.
-- ===========================================================================
begin;
alter table public.sales_staff drop constraint if exists sales_staff_deleted_is_off;
alter table public.sales_staff drop column if exists deleted_at;
commit;
