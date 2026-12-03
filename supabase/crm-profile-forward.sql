-- ===========================================================================
--  Sales CRM: the full employee profile  --  FORWARD
--
--  The founder (2026-12-03): "set the full details of the employee through
--  the manager, like salary and their bank account number", and "the profile
--  section looks very empty". Mockup: claude.ai/artifact/EfqGGjjiYHgsKVRR3Smg2k
--  (Team > person, My account). Who sees what:
--
--    everyone on the team   name, role, area, shift, weekly off, reports to
--                           (sales_staff, as before, plus reports_to)
--    managers + the person  private details: name as on the bank account,
--                           date of birth, address, emergency contact, PAN,
--                           Aadhaar (last 4 digits only) and document photos
--                           (sales_staff_private, bucket sales-docs)
--    the person             can fill in their own date of birth, address and
--                           emergency contact (sales_my_profile_save)
--    Owner (Finance sees)   salary, joining date and bank (payroll_people, in
--                           Admin or in the CRM after the 2-step code):
--                           admin_payroll_person_get / admin_payroll_bank_save
--    managers               only whether salary and bank are set, and the
--                           joining date and employee no. (sales_team_pay_status)
--    the person             their own bank, account shown as the last 4 digits
--                           (sales_my_pay)
--
--  Needs: sales-crm parts 1-6, salary-forward.sql, crm-delete-person.
--  Order: this -> crm-profile-verify.sql. Undo: crm-profile-ROLLBACK.sql.
--  Safe to run twice.
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Who someone reports to (any manager on the team)
-- ---------------------------------------------------------------------------
alter table public.sales_staff add column if not exists reports_to uuid
  references public.sales_staff (user_id) on delete set null;
alter table public.sales_staff drop constraint if exists sales_staff_reports_not_self;
alter table public.sales_staff add constraint sales_staff_reports_not_self check (reports_to is distinct from user_id);

-- ---------------------------------------------------------------------------
-- 2. Private details: the person and managers only
-- ---------------------------------------------------------------------------
create table if not exists public.sales_staff_private (
  user_id          uuid primary key references public.sales_staff (user_id) on delete cascade,
  legal_name       text check (legal_name is null or length(btrim(legal_name)) between 2 and 80),
  dob              date check (dob is null or dob between date '1940-01-01' and date '2015-12-31'),
  address          text check (address is null or length(btrim(address)) between 5 and 300),
  emergency_name   text check (emergency_name is null or length(btrim(emergency_name)) between 2 and 80),
  emergency_phone  text check (emergency_phone is null or emergency_phone ~ '^[0-9]{10}$'),
  pan              text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  aadhaar_last4    text check (aadhaar_last4 is null or aadhaar_last4 ~ '^[0-9]{4}$'),
  aadhaar_path     text,
  pan_path         text,
  photo_path       text,
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  constraint sales_staff_private_paths check (
    (aadhaar_path is null or aadhaar_path like user_id::text || '/%')
    and (pan_path is null or pan_path like user_id::text || '/%')
    and (photo_path is null or photo_path like user_id::text || '/%')
    and length(coalesce(aadhaar_path, '') || coalesce(pan_path, '') || coalesce(photo_path, '')) <= 600)
);

create or replace function public.sales_private_stamp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$fn$;
drop trigger if exists sales_private_stamp on public.sales_staff_private;
create trigger sales_private_stamp
  before insert or update on public.sales_staff_private
  for each row execute function public.sales_private_stamp();

alter table public.sales_staff_private enable row level security;
revoke all on public.sales_staff_private from public, anon, authenticated;
grant select, insert, update on public.sales_staff_private to authenticated;

drop policy if exists sales_private_read on public.sales_staff_private;
create policy sales_private_read on public.sales_staff_private
  for select to authenticated
  using (public.sales_is_manager() or user_id = auth.uid());

drop policy if exists sales_private_add on public.sales_staff_private;
create policy sales_private_add on public.sales_staff_private
  for insert to authenticated
  with check (public.sales_is_manager());

drop policy if exists sales_private_edit on public.sales_staff_private;
create policy sales_private_edit on public.sales_staff_private
  for update to authenticated
  using (public.sales_is_manager())
  with check (public.sales_is_manager());

-- The person fills in their own date of birth, address and emergency contact.
create or replace function public.sales_my_profile_save(p_dob date, p_address text, p_emergency_name text, p_emergency_phone text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_me    uuid := auth.uid();
  v_addr  text := nullif(btrim(coalesce(p_address, '')), '');
  v_name  text := nullif(btrim(coalesce(p_emergency_name, '')), '');
  v_phone text := nullif(regexp_replace(coalesce(p_emergency_phone, ''), '\D', '', 'g'), '');
begin
  if v_me is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  if length(v_phone) > 10 then
    v_phone := right(v_phone, 10);
  end if;
  if p_dob is not null and (p_dob < date '1940-01-01' or p_dob > date '2015-12-31') then
    raise exception 'check the date of birth' using errcode = '22023';
  end if;
  if v_addr is not null and length(v_addr) not between 5 and 300 then
    raise exception 'write the full address (5 to 300 letters)' using errcode = '22023';
  end if;
  if v_name is not null and length(v_name) not between 2 and 80 then
    raise exception 'write the emergency contact''s name' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^[0-9]{10}$' then
    raise exception 'the emergency mobile needs 10 digits' using errcode = '22023';
  end if;
  insert into public.sales_staff_private (user_id, dob, address, emergency_name, emergency_phone)
  values (v_me, p_dob, v_addr, v_name, v_phone)
  on conflict (user_id) do update
     set dob = excluded.dob, address = excluded.address,
         emergency_name = excluded.emergency_name, emergency_phone = excluded.emergency_phone;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Bank details with the salary (payroll_people: Owner sets, Finance sees)
-- ---------------------------------------------------------------------------
alter table public.payroll_people add column if not exists bank_holder  text;
alter table public.payroll_people add column if not exists bank_account text;
alter table public.payroll_people add column if not exists bank_ifsc    text;
alter table public.payroll_people add column if not exists bank_name    text;
alter table public.payroll_people add column if not exists upi          text;
alter table public.payroll_people drop constraint if exists payroll_people_bank_ok;
alter table public.payroll_people add constraint payroll_people_bank_ok check (
  (bank_holder is null or length(btrim(bank_holder)) between 2 and 80)
  and (bank_account is null or bank_account ~ '^[0-9]{6,18}$')
  and (bank_ifsc is null or bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
  and (bank_name is null or length(bank_name) <= 120)
  and (upi is null or upi ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.]{1,63}$'));

-- One person's salary row, for the CRM's Pay & bank card (Owner and Finance).
create or replace function public.admin_payroll_person_get(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('salary');
  return (select to_jsonb(pp) - 'updated_by' from public.payroll_people pp where pp.user_id = p_user);
end;
$fn$;

-- Bank and UPI. p_account null = keep the number already saved; '' = remove it.
create or replace function public.admin_payroll_bank_save(p_user uuid, p_holder text, p_account text, p_ifsc text,
                                                          p_bank text, p_upi text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_old    record;
  v_name   text;
  v_acc    text;
  v_holder text := nullif(btrim(coalesce(p_holder, '')), '');
  v_ifsc   text := nullif(upper(btrim(coalesce(p_ifsc, ''))), '');
  v_bank   text := nullif(btrim(coalesce(p_bank, '')), '');
  v_upi    text := nullif(btrim(coalesce(p_upi, '')), '');
begin
  perform public.admin_require('salary_approve');
  select * into v_old from public.payroll_people pp where pp.user_id = p_user for update;
  if not found then
    raise exception 'set their salary first' using errcode = 'P0002';
  end if;
  select s.name into v_name from public.sales_staff s where s.user_id = p_user;
  v_acc := case when p_account is null then v_old.bank_account
                else nullif(regexp_replace(p_account, '\s', '', 'g'), '') end;
  if v_acc is not null and v_acc !~ '^[0-9]{6,18}$' then
    raise exception 'bank account: 6 to 18 digits' using errcode = '22023';
  end if;
  if v_ifsc is not null and v_ifsc !~ '^[A-Z]{4}0[A-Z0-9]{6}$' then
    raise exception 'IFSC looks wrong (11 characters, like SBIN0001234)' using errcode = '22023';
  end if;
  if v_holder is not null and length(v_holder) not between 2 and 80 then
    raise exception 'write the account holder''s name' using errcode = '22023';
  end if;
  if v_bank is not null and length(v_bank) > 120 then
    raise exception 'bank and branch: too long' using errcode = '22023';
  end if;
  if v_upi is not null and v_upi !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.]{1,63}$' then
    raise exception 'UPI id looks wrong (like name@okaxis)' using errcode = '22023';
  end if;
  if v_acc is not null and (v_ifsc is null or v_holder is null) then
    raise exception 'with a bank account, add the IFSC and the account holder''s name' using errcode = '22023';
  end if;
  update public.payroll_people
     set bank_holder = v_holder, bank_account = v_acc, bank_ifsc = v_ifsc, bank_name = v_bank, upi = v_upi,
         updated_at = now(), updated_by = auth.uid()
   where user_id = p_user;
  perform public.admin_log('salary_bank', 'salary', coalesce(v_name, p_user::text),
    jsonb_build_object('holder', v_old.bank_holder, 'account', public.payroll_mask(v_old.bank_account),
                       'ifsc', v_old.bank_ifsc, 'upi', public.payroll_mask(v_old.upi)),
    jsonb_build_object('holder', v_holder, 'account', public.payroll_mask(v_acc), 'ifsc', v_ifsc, 'upi', public.payroll_mask(v_upi)),
    p_reason);
end;
$fn$;

-- Managers: whether salary and bank are set (never the amounts or numbers),
-- and the joining date and employee no.
create or replace function public.sales_team_pay_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_manager() then
    raise exception 'managers only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'joined_on', p.joined_on, 'employee_no', p.employee_no,
             'has_salary', p.user_id is not null,
             'has_bank', coalesce(p.bank_account is not null or p.upi is not null or p.pay_to is not null, false)))
      from public.sales_staff s left join public.payroll_people p on p.user_id = s.user_id
     where s.deleted_at is null), '[]'::jsonb);
end;
$fn$;

-- My pay: as salary-forward.sql made it, plus the person's own bank details
-- (account number as its last 4 digits).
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
                'employee_no', p.employee_no, 'prof_tax', p.prof_tax, 'pay_to', public.payroll_mask(p.pay_to), 'active', p.active,
                'bank', jsonb_build_object('holder', p.bank_holder, 'account', public.payroll_mask(p.bank_account),
                                           'ifsc', p.bank_ifsc, 'bank_name', p.bank_name, 'upi', p.upi)) end,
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

-- ---------------------------------------------------------------------------
-- 4. Document photos: a private bucket, one folder per person. Managers add
--    and remove; the person can look at their own.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sales-docs', 'sales-docs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists sales_docs_upload on storage.objects;
create policy sales_docs_upload on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sales-docs' and public.sales_is_manager());

drop policy if exists sales_docs_view on storage.objects;
create policy sales_docs_view on storage.objects
  for select to authenticated
  using (bucket_id = 'sales-docs'
         and (public.sales_is_manager()
              or (public.sales_is_staff() and (storage.foldername(name))[1] = auth.uid()::text)));

drop policy if exists sales_docs_remove on storage.objects;
create policy sales_docs_remove on storage.objects
  for delete to authenticated
  using (bucket_id = 'sales-docs' and public.sales_is_manager());

-- ---------------------------------------------------------------------------
-- 5. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_private_stamp() from public, anon, authenticated;
revoke all on function public.sales_my_profile_save(date, text, text, text) from public, anon;
revoke all on function public.admin_payroll_person_get(uuid) from public, anon;
revoke all on function public.admin_payroll_bank_save(uuid, text, text, text, text, text, text) from public, anon;
revoke all on function public.sales_team_pay_status() from public, anon;
revoke all on function public.sales_my_pay() from public, anon;
grant execute on function public.sales_my_profile_save(date, text, text, text) to authenticated;
grant execute on function public.admin_payroll_person_get(uuid) to authenticated;
grant execute on function public.admin_payroll_bank_save(uuid, text, text, text, text, text, text) to authenticated;
grant execute on function public.sales_team_pay_status() to authenticated;
grant execute on function public.sales_my_pay() to authenticated;

commit;
