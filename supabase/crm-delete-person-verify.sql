-- ===========================================================================
--  Sales CRM: delete a person  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'P1 sales_staff.deleted_at exists' as check_name,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'sales_staff' and column_name = 'deleted_at'
                            and data_type = 'timestamp with time zone')
            then 'PASS' else 'FAIL' end as result
union all
select 'P2 a deleted person can never be switched on',
       case when exists (select 1 from pg_constraint
                          where conrelid = 'public.sales_staff'::regclass and conname = 'sales_staff_deleted_is_off')
            then 'PASS' else 'FAIL' end
union all
select 'P3 nobody is both deleted and active',
       case when not exists (select 1 from public.sales_staff where deleted_at is not null and active)
            then 'PASS' else 'FAIL' end;
