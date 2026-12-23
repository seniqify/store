-- =============================================================================
--  PocketLink promo codes: a free-week code works once per phone number
--  FORWARD   (2026-12-23)
--
--  TRY7 gives every feature free for 7 days (shared/plan-coupons.mjs). The
--  checkout claims it here first: the first claim for a number says 'ok', every
--  later one says 'used', so the same number cannot take a free week again and
--  again. Nothing else changes.
--
--  Run once; safe to run again. Then plan-coupon-claims-verify.sql.
--  Undo: plan-coupon-claims-ROLLBACK.sql.
-- =============================================================================

begin;

create table if not exists public.plan_coupon_claims (
  code       text        not null,
  phone      text        not null,
  claimed_at timestamptz not null default now(),
  primary key (code, phone)
);
alter table public.plan_coupon_claims enable row level security;
-- No policies: nobody reads or writes the table directly, only the function below.
revoke all on table public.plan_coupon_claims from public, anon, authenticated;

-- 'ok' (claimed now), 'used' (this number claimed it before) or 'bad' (not a
-- once-only code, or not a 10-digit Indian mobile number).
create or replace function public.claim_plan_coupon(p_code text, p_phone text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_code  text := upper(btrim(coalesce(p_code, '')));
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
begin
  if v_code not in ('TRY7') or v_phone !~ '^[6-9][0-9]{9}$' then
    return 'bad';
  end if;
  insert into public.plan_coupon_claims (code, phone) values (v_code, v_phone)
  on conflict (code, phone) do nothing;
  if found then
    return 'ok';
  end if;
  return 'used';
end;
$fn$;

revoke all on function public.claim_plan_coupon(text, text) from public;
grant execute on function public.claim_plan_coupon(text, text) to anon, authenticated;

commit;
