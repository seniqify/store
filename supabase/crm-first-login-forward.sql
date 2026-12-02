-- ===========================================================================
--  Sales CRM: first sign-in  --  FORWARD
--
--  The founder (2026-12-02): "a welcome greeting when someone logs in the
--  first time, and they should change the password the first time".
--
--  A manager gives a new person a starting password (Team > Add someone, or
--  Set a new password). That person then sees a welcome screen and must set a
--  password only they know before the CRM opens.
--
--    sales_staff.must_change_password  true = still on the password the
--                                      manager gave; the CRM asks for a new one
--    sales_staff.password_changed_at   when they last set their own password
--    sales_temp_passwords              a fingerprint (md5 of the stored hash) of
--                                      the password the manager gave. Nobody
--                                      can read it from the app.
--    sales_require_new_password(user)  the sales-staff edge function only
--                                      (service role): mark + fingerprint
--    sales_password_changed()          the signed-in person, after they set a
--                                      new password. It clears the mark ONLY
--                                      when the password really changed, so
--                                      nobody can skip the step from the
--                                      browser.
--
--  People already on the team are NOT asked (the default is false).
--
--  Order: this -> crm-first-login-verify.sql, then deploy the sales-staff edge
--  function. Undo: crm-first-login-ROLLBACK.sql. Safe to run twice.
-- ===========================================================================

begin;

alter table public.sales_staff add column if not exists must_change_password boolean not null default false;
alter table public.sales_staff add column if not exists password_changed_at timestamptz;

comment on column public.sales_staff.must_change_password is
  'Still on the password a manager gave them. The CRM shows the welcome screen and asks for their own password first.';
comment on column public.sales_staff.password_changed_at is
  'When they last set their own password in the CRM.';

create table if not exists public.sales_temp_passwords (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  fingerprint  text not null,
  set_at       timestamptz not null default now()
);
alter table public.sales_temp_passwords enable row level security;
revoke all on public.sales_temp_passwords from public, anon, authenticated;

comment on table public.sales_temp_passwords is
  'md5 of the stored hash of a password a manager gave. Only the two sales_*password* functions use it.';

-- The sales-staff edge function, right after it gives someone a password.
create or replace function public.sales_require_new_password(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_fp text;
begin
  select md5(u.encrypted_password) into v_fp
    from auth.users u
   where u.id = p_user and coalesce(u.encrypted_password, '') <> '';
  if v_fp is null then
    return false;
  end if;
  update public.sales_staff set must_change_password = true where user_id = p_user;
  if not found then
    return false;
  end if;
  insert into public.sales_temp_passwords (user_id, fingerprint, set_at)
  values (p_user, v_fp, now())
  on conflict (user_id) do update set fingerprint = excluded.fingerprint, set_at = excluded.set_at;
  return true;
end;
$fn$;

-- The signed-in person, after they set their own password.
-- false = the password is still the one the manager gave.
create or replace function public.sales_password_changed()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_now text;
  v_old text;
begin
  if auth.uid() is null then
    return false;
  end if;
  select md5(u.encrypted_password) into v_now from auth.users u where u.id = auth.uid();
  select t.fingerprint into v_old from public.sales_temp_passwords t where t.user_id = auth.uid();
  if v_old is not null and v_now is not distinct from v_old then
    return false;
  end if;
  update public.sales_staff
     set must_change_password = false, password_changed_at = now()
   where user_id = auth.uid();
  delete from public.sales_temp_passwords where user_id = auth.uid();
  return true;
end;
$fn$;

revoke all on function public.sales_require_new_password(uuid) from public, anon, authenticated;
grant execute on function public.sales_require_new_password(uuid) to service_role;
revoke all on function public.sales_password_changed() from public, anon;
grant execute on function public.sales_password_changed() to authenticated;

commit;
