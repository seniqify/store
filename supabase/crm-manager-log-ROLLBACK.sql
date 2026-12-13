-- crm-manager-log-ROLLBACK.sql: undoes crm-manager-log-forward.sql (Sales CRM part 8, 2026-12-10).
-- Removes Admin's read-only manager log. Nothing else changed in the database:
-- days marked by hand and their log (sales_day_changes) stay as they are.

begin;
drop function if exists public.admin_manager_log(date, date, uuid, text);
commit;
