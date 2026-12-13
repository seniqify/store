-- ===========================================================================
--  Sales CRM: the full employee profile  --  ROLLBACK
--  The CRM stops showing and saving the new details: the functions and the
--  document rules go, sales_my_pay is put back as salary-forward.sql made it,
--  and the private table is locked. The DATA STAYS (private details, bank
--  columns, reports_to, document photos in the sales-docs bucket), so a
--  forward run later brings everything back.
-- ===========================================================================
begin;

drop function if exists public.sales_my_profile_save(date, text, text, text);
drop function if exists public.admin_payroll_person_get(uuid);
drop function if exists public.admin_payroll_bank_save(uuid, text, text, text, text, text, text);
drop function if exists public.sales_team_pay_status();

drop policy if exists sales_docs_upload on storage.objects;
drop policy if exists sales_docs_view on storage.objects;
drop policy if exists sales_docs_remove on storage.objects;

revoke all on public.sales_staff_private from public, anon, authenticated;

create or replace function public.sales_my_pay()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_me uuid := auth.uid();
  p    record;
begin
  if v_me is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  select * into p from public.payroll_people pp where pp.user_id = v_me;
  return jsonb_build_object(
    'person', case when p.user_id is null then null else jsonb_build_object('base_monthly', p.base_monthly, 'joined_on', p.joined_on,
                'employee_no', p.employee_no, 'prof_tax', p.prof_tax, 'pay_to', public.payroll_mask(p.pay_to), 'active', p.active) end,
    'settings', public.payroll_settings_get(),
    'slips', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'month', s.month, 'status', s.status, 'name', s.name, 'role', s.role,
               'base_monthly', s.base_monthly, 'days', s.days, 'lines', s.lines, 'incentives', s.incentives,
               'earnings', s.earnings, 'deductions', s.deductions, 'net', s.net, 'approved_at', s.approved_at,
               'paid_on', s.paid_on, 'paid_method', s.paid_method, 'paid_ref', s.paid_ref,
               'approved_by_name', (select t.name from public.admin_team t where t.user_id = s.approved_by)) order by s.month desc)
        from (select * from public.payroll_slips x where x.user_id = v_me and x.status in ('approved', 'paid') order by x.month desc limit 24) s), '[]'::jsonb),
    'advances', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'amount', a.amount, 'given_on', a.given_on, 'per_month', a.per_month,
               'left', a.amount - public.payroll_advance_taken(a.id)) order by a.given_on)
        from public.payroll_advances a where a.user_id = v_me), '[]'::jsonb),
    'leave_left', (select s.days->'leave_left' from public.payroll_slips s
                    where s.user_id = v_me and s.status in ('approved', 'paid') order by s.month desc limit 1)
  );
end;
$fn$;

revoke all on function public.sales_my_pay() from public, anon;
grant execute on function public.sales_my_pay() to authenticated;

commit;
