-- Undo shop-rules-1-forward.sql. Run shop-rules-2-ROLLBACK.sql first, and put the
-- earlier site back: the new one asks for these functions. The list of used
-- codes (plan_code_claims) is kept.
begin;
set local lock_timeout = '3s';

create or replace function public.update_store_config(p_slug text, p_hashed_pin text, p_config jsonb)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare n integer;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return false;
  end if;

  update public.stores s
     set config = p_config || jsonb_build_object(
                    'plan',                   s.config->'plan',
                    'planExpiresAt',          s.config->'planExpiresAt',
                    'razorpaySubscriptionId', s.config->'razorpaySubscriptionId',
                    'ownerPhone',             s.config->'ownerPhone'
                  ),
         updated_at = now()
   where s.slug = p_slug;

  get diagnostics n = row_count;
  return n > 0;
end;
$function$;

drop function if exists public.store_private(text, text);
drop function if exists public.store_remove(text, text);
drop function if exists public.shop_keep_private(jsonb, jsonb);
drop function if exists public.shop_private(jsonb);
drop function if exists public.shop_keep_costs(jsonb, jsonb);
drop function if exists public.shop_costs(jsonb);
drop function if exists public.plan_code_claim(text, text);
drop function if exists public.plan_code_check(text);
drop function if exists public.plan_end_of(jsonb);
drop function if exists public.pending_signup_get(text);
drop function if exists public.console_store_notes();
do $cron$
begin
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'pocketlink-tidy';
end
$cron$;
drop function if exists public.tidy_old_records();
drop index if exists public.orders_new_by_shop;
update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'product-images';

commit;
