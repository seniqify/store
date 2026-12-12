-- Delete a shop for good (2026-12-12)  --  ROLLBACK: removes the function.
-- Shops already deleted with it stay deleted: their kept records are on their
-- "removed-..." rows, which Admin still lists.
begin;
drop function if exists public.admin_delete_store_now(text, text, text);
commit;
