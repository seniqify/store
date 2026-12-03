-- ===========================================================================
--  Admin: manage the Sales CRM team from People and access  --  FORWARD
--
--  The founder (2026-12-03): "in admin I can't do anything, neither can I
--  remove anyone from the CRM". Admin's Sales CRM team list was read-only and
--  still listed people already deleted in the CRM. Now an Owner or Admin can:
--
--    switch a CRM person off or on   admin_sales_set_active (this file)
--    delete a CRM person             the sales-staff edge function, action
--                                    'delete' with from: 'admin'; logged here
--                                    through admin_note('crm_person_deleted')
--
--  Changes:
--    admin_people()        the sales list carries user_id and open leads,
--                          and leaves out people deleted in the CRM
--                          (sales_deleted = how many)
--    admin_note(...)       also accepts 'crm_person_deleted'
--    admin_sales_set_active(user, active, reason)   new; Owner / Admin with
--                          2-step; never yourself; the CRM keeps one active
--                          manager; written to the audit log
--
--  Needs: admin-part1..3 and crm-delete-person (sales_staff.deleted_at).
--  Order: this -> admin-crm-people-verify.sql, then deploy sales-staff.
--  Undo: admin-crm-people-ROLLBACK.sql. Safe to run twice.
-- ===========================================================================

begin;

create or replace function public.admin_people()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('see');
  return jsonb_build_object(
    'team', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', t.user_id, 'name', t.name, 'email', u.email, 'role', t.role, 'active', t.active, 'created_at', t.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'two_step', exists (select 1 from auth.mfa_factors f where f.user_id = t.user_id and f.status = 'verified'),
        'may_manage', public.admin_may_manage(t.user_id)) order by t.active desc, t.role, t.name)
      from public.admin_team t left join auth.users u on u.id = t.user_id), '[]'::jsonb),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.name, 'role', s.role, 'active', s.active, 'email', u.email,
                                                           'last_sign_in_at', u.last_sign_in_at,
                                                           'open_leads', (select count(*) from public.sales_leads l
                                                                           where l.assigned_to = s.user_id and l.stage not in ('won', 'lost')))
                                                 order by s.active desc, s.name)
      from public.sales_staff s left join auth.users u on u.id = s.user_id
      where s.deleted_at is null), '[]'::jsonb),
    'sales_deleted', (select count(*) from public.sales_staff s where s.deleted_at is not null),
    'hub', coalesce((select jsonb_agg(jsonb_build_object('user_id', c.user_id, 'name', c.name, 'role', c.role, 'email', u.email,
                                                         'last_sign_in_at', u.last_sign_in_at) order by c.role, c.name)
      from public.crm_team c left join auth.users u on u.id = c.user_id), '[]'::jsonb),
    'me', auth.uid()
  );
end;
$fn$;

create or replace function public.admin_note(p_need text, p_action text, p_kind text, p_target text, p_after jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require(p_need);
  if p_action not in ('refund', 'password', 'reset_2step', 'person_added', 'purge_photos', 'crm_person_deleted') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'purge_photos' and p_need is distinct from 'delete' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'crm_person_deleted' and p_need is distinct from 'people' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  perform public.admin_log(p_action, p_kind, p_target, null, p_after, p_reason);
end;
$fn$;

-- Switch a Sales CRM person off (they can no longer open the CRM) or on.
create or replace function public.admin_sales_set_active(p_user uuid, p_active boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old   record;
  v_email text;
begin
  perform public.admin_require('people');
  if p_user is null or p_active is null then
    raise exception 'pick a person' using errcode = '22023';
  end if;
  if p_user = auth.uid() then
    raise exception 'you cannot switch yourself off or on' using errcode = '42501';
  end if;
  select s.name, s.role, s.active, s.deleted_at into v_old
    from public.sales_staff s where s.user_id = p_user for update;
  if not found or v_old.deleted_at is not null then
    raise exception 'this person is not in the CRM any more' using errcode = '22023';
  end if;
  if v_old.active = p_active then
    return;
  end if;
  if not p_active and v_old.role = 'manager' and not exists (
       select 1 from public.sales_staff s
        where s.role = 'manager' and s.active and s.deleted_at is null and s.user_id <> p_user) then
    raise exception 'the CRM needs at least one active manager' using errcode = '42501';
  end if;
  update public.sales_staff set active = p_active where user_id = p_user;
  select u.email into v_email from auth.users u where u.id = p_user;
  perform public.admin_log(case when p_active then 'crm_person_on' else 'crm_person_off' end, 'sales_staff',
                           coalesce(v_email, v_old.name),
                           jsonb_build_object('active', v_old.active),
                           jsonb_build_object('active', p_active, 'name', v_old.name, 'role', v_old.role),
                           p_reason);
end;
$fn$;

revoke all on function public.admin_people() from public, anon;
revoke all on function public.admin_note(text, text, text, text, jsonb, text) from public, anon;
revoke all on function public.admin_sales_set_active(uuid, boolean, text) from public, anon;
grant execute on function public.admin_people() to authenticated;
grant execute on function public.admin_note(text, text, text, text, jsonb, text) to authenticated;
grant execute on function public.admin_sales_set_active(uuid, boolean, text) to authenticated;

commit;
