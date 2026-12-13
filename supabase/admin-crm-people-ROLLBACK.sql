-- ===========================================================================
--  Admin: manage the Sales CRM team  --  ROLLBACK
--  Puts admin_people (admin-part2) and admin_note (admin-part3) back as they
--  were and drops admin_sales_set_active: Admin's Sales CRM list is read-only
--  again. People already switched off or deleted stay that way. Deploy the
--  previous sales-staff edge function as well (or Delete from Admin fails on
--  the log step after deleting).
-- ===========================================================================
begin;

drop function if exists public.admin_sales_set_active(uuid, boolean, text);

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
    'sales', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'role', s.role, 'active', s.active, 'email', u.email,
                                                           'last_sign_in_at', u.last_sign_in_at) order by s.active desc, s.name)
      from public.sales_staff s left join auth.users u on u.id = s.user_id), '[]'::jsonb),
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
  if p_action not in ('refund', 'password', 'reset_2step', 'person_added', 'purge_photos') then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if p_action = 'purge_photos' and p_need is distinct from 'delete' then
    raise exception 'unknown action' using errcode = '22023';
  end if;
  perform public.admin_log(p_action, p_kind, p_target, null, p_after, p_reason);
end;
$fn$;

revoke all on function public.admin_people() from public, anon;
revoke all on function public.admin_note(text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.admin_people() to authenticated;
grant execute on function public.admin_note(text, text, text, text, jsonb, text) to authenticated;

commit;
