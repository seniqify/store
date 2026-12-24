-- Undo shop-rules-2-forward.sql: the sign-up, plan, photo and public shop rules
-- go back to how they were on 24 December 2026. Run this BEFORE
-- shop-rules-1-ROLLBACK.sql. The unused rights are not given back.
begin;
set local lock_timeout = '3s';

drop trigger if exists stores_signup_plan on public.stores;
drop function if exists public.stores_signup_plan();

grant execute on function public.upgrade_store_plan(text, text, text, text) to anon, authenticated;

grant select, insert, update, delete on public.pending_signups to anon, authenticated;
drop policy if exists "pending select" on public.pending_signups;
drop policy if exists "pending insert" on public.pending_signups;
drop policy if exists "pending update" on public.pending_signups;
drop policy if exists "pending delete" on public.pending_signups;
create policy "pending select" on public.pending_signups for select to anon, authenticated using (true);
create policy "pending insert" on public.pending_signups for insert to anon, authenticated with check (true);
create policy "pending update" on public.pending_signups for update to anon, authenticated using (true) with check (true);
create policy "pending delete" on public.pending_signups for delete to anon, authenticated using (true);

drop policy if exists "Public can update images" on storage.objects;
create policy "Public can update images" on storage.objects for update to anon, authenticated using (bucket_id = 'product-images');

alter table public.stores alter column public_config set expression as (config - 'ownerPhone'::text);
drop function if exists public.shop_public_config(jsonb);

commit;
notify pgrst, 'reload schema';
