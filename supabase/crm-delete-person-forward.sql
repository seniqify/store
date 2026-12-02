-- ===========================================================================
--  Sales CRM: delete a person  --  FORWARD
--
--  The founder (2026-12-02): "please add delete button" in CRM > Team.
--  The delete itself is the sales-staff edge function (action 'delete',
--  supabase/functions/sales-staff/remove.js). Someone with nothing on record
--  is erased with their login. Someone who has worked is REMOVED: this column
--  marks them, they leave every CRM list, their login is blocked, and their
--  calls, attendance, incentives, referrals and pay stay for reports and
--  salary.
--
--    sales_staff.deleted_at   when they were deleted (null = on the team)
--    sales_staff_deleted_is_off  a deleted person can never be switched on
--
--  Order: this -> crm-delete-person-verify.sql. Undo: crm-delete-person-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

alter table public.sales_staff add column if not exists deleted_at timestamptz;

alter table public.sales_staff drop constraint if exists sales_staff_deleted_is_off;
alter table public.sales_staff add constraint sales_staff_deleted_is_off
  check (deleted_at is null or not active);

comment on column public.sales_staff.deleted_at is
  'Deleted from the CRM (Team > Delete). Their record stays for reports and salary; they cannot sign in or be switched on.';

commit;
