-- Undo shop-isolation-forward.sql: everything is as open as it was before.
-- whatsapp_consents.ip_h stays (empty column, nothing reads it).
begin;
set local lock_timeout = '3s';
set local search_path = public, pg_temp;

drop trigger if exists orders_browser_guard on public.orders;
drop function if exists public.orders_browser_guard();

grant execute on function public.get_store_view_stats(text) to anon, authenticated;
drop function if exists public.get_store_view_stats(text, text);

create or replace function public.record_whatsapp_consent(p_slug text, p_phone text, p_granted boolean, p_wording text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_last  boolean;
begin
  if p_granted is null or v_phone !~ '^[6-9][0-9]{9}$' then
    return false;
  end if;
  if not exists (select 1 from public.stores s where s.slug = p_slug) then
    return false;
  end if;

  select c.granted into v_last
    from public.whatsapp_consents c
   where c.store_slug = p_slug and c.phone = v_phone
   order by c.id desc
   limit 1;
  if v_last is not distinct from p_granted then
    return true;
  end if;

  insert into public.whatsapp_consents (store_slug, phone, granted, source, wording)
  values (p_slug, v_phone, p_granted, 'checkout', left(nullif(trim(coalesce(p_wording, '')), ''), 300));
  return true;
end;
$function$;

grant select on public.orders, public.store_views to anon;
do $grants$
begin
  if to_regclass('public.ai_searches') is not null then
    grant select, insert on public.ai_searches to anon, authenticated;
  end if;
  if to_regclass('public.crm_team') is not null then
    grant select on public.crm_team to anon;
  end if;
  if to_regclass('public.console_audit') is not null then
    grant select on public.console_audit to anon;
  end if;
  if to_regprocedure('public.increment_otp_attempts(text)') is not null then
    grant execute on function public.increment_otp_attempts(text) to anon, authenticated;
  end if;
end
$grants$;

notify pgrst, 'reload schema';
commit;
