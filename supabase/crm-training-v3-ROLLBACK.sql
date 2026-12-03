-- ===========================================================================
--  Sales CRM: training v3  --  ROLLBACK
--  Drops the module-test and final-exam functions. The question bank and the
--  attempts stay (a forward run later brings them back) but the app can no
--  longer read the attempts. Put the previous app back as well (the old
--  Training page and its exam, sales_exam_*, are untouched in the database).
--  People who passed keep qualified_at.
-- ===========================================================================
begin;
drop function if exists public.sales_quiz_submit(uuid, jsonb);
drop function if exists public.sales_final_start();
drop function if exists public.sales_quiz_start(text);
drop function if exists public.sales_quiz_paper(uuid);
drop function if exists public.sales_quiz_pass_pct();
drop function if exists public.sales_quiz_passed(uuid, text);
drop function if exists public.sales_training_track(text);
revoke all on public.sales_quiz_attempts from public, anon, authenticated;
commit;
