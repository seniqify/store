-- PocketLink promo codes: once per number  --  ROLLBACK
-- Removes the claim function and the claims table (and who claimed TRY7).
begin;
drop function if exists public.claim_plan_coupon(text, text);
drop table if exists public.plan_coupon_claims;
commit;
