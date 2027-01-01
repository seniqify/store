-- ===========================================================================
--  App store, part 1  --  ROLLBACK of app-store-forward.sql
--
--  Takes the App store away: the screens' functions, the rule about a shop's
--  theme, and Admin's part. What was PAID is never thrown away: the three
--  tables stay when anything was bought (dropped only when nothing was).
--  The invoice functions go back only when no 'app' invoice exists.
--  A shop that wears a theme keeps the setting; without the App store's code
--  the page shows its ordinary look.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

drop trigger if exists stores_look_guard on public.stores;
drop function if exists public.stores_look_guard();
drop function if exists public.app_store(text, text);
drop function if exists public.app_store_look(text, text, jsonb);
drop function if exists public.app_store_start(text, text, text);
drop function if exists public.app_store_paid(text, text, integer);
drop function if exists public.app_store_fits(jsonb);
drop function if exists public.admin_app_store();
drop function if exists public.admin_app_store_set(text, integer, boolean, text);

do $undo$
declare
  r record;
begin
  if to_regclass('public.store_item_orders') is not null
     and not exists (select 1 from public.store_item_orders) then
    drop table public.store_item_owned;
    drop table public.store_item_orders;
    drop table public.store_items;
  end if;

  if not exists (select 1 from public.pl_invoices where kind = 'app') then
    for r in
      select * from (values
        ('public.pl_invoice_record(text,text,text,text,text,integer,timestamptz,text,text,date,date,text)',
         'p_kind not in (''plan'', ''coins'', ''app'')',
         'p_kind not in (''plan'', ''coins'')'),
        ('public.pl_invoice_issue(uuid)',
         'case v_inv.kind when ''plan'' then v_sel.sac_plan when ''coins'' then v_sel.sac_coins end',
         'case when v_inv.kind = ''plan'' then v_sel.sac_plan else v_sel.sac_coins end')) t(fn, was, now)
    loop
      execute replace(pg_get_functiondef(to_regprocedure(r.fn)), r.was, r.now);
    end loop;
    alter table public.pl_invoices drop constraint if exists pl_invoices_kind_check;
    alter table public.pl_invoices add constraint pl_invoices_kind_check check (kind in ('plan', 'coins'));
  end if;
end;
$undo$;

commit;
