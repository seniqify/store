// Managers see only their own department (Admin runs people and money, part 2;
// founder, 2026-12-07). A manager with a department works with that
// department only; a manager with none sees everyone, as before. The SQL runs
// on local Postgres outside this suite (the full chain plus a Calling, a Field
// and an Ads & leads manager, undo and redo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fwd = read('supabase/crm-department-scope-forward.sql');
const back = read('supabase/crm-department-scope-ROLLBACK.sql');

const fnText = (src, name) => {
  const a = src.indexOf(`create or replace function public.${name}(`);
  return a < 0 ? null : src.slice(a, src.indexOf('\n$fn$;\n', a));
};
const FUNCS = ['sales_assign', 'sales_auto_assign', 'sales_day_set', 'sales_lead_feed', 'sales_leave_book', 'sales_leave_cancel', 'sales_leave_decide',
  'sales_pending_wins', 'sales_report_data', 'sales_review', 'sales_scoreboard', 'sales_signoff', 'sales_team_pay_status', 'sales_verify_lead',
  'sales_win_review', 'sales_work_days'];

test('helpers: who a manager manages', () => {
  assert.match(fwd, /me\.department is null or p_staff = me\.user_id\n\s+or exists \(select 1 from public\.sales_staff s where s\.user_id = p_staff and s\.department = me\.department\)/,
    'every department, or their own department');
  assert.match(fwd, /me\.department is null or p_assigned is null or p_assigned = me\.user_id/, 'leads given to nobody are shared');
  assert.match(fwd, /me\.department = 'ads'\n\s+and exists \(select 1 from public\.sales_staff s where s\.user_id in \(p_created, p_verified\) and s\.department = 'ads'\)/);
  for (const h of ['sales_my_department()', 'sales_is_wide_manager()', 'sales_manages(uuid)', 'sales_manages_lead(uuid, uuid, uuid)', 'sales_manages_folder(text)']) {
    assert.ok(fwd.includes(`revoke all on function public.${h} from public, anon;`) && fwd.includes(`grant execute on function public.${h} to authenticated;`), h);
  }
  assert.ok((fwd.match(/^security definer$/gm) || []).length >= 5, 'the helpers run as their owner');
});

test('every changed function checks the department, and the undo restores it exactly', () => {
  for (const name of FUNCS) {
    const now = fnText(fwd, name);
    const before = fnText(back, name);
    assert.ok(now && before, name);
    assert.notEqual(now, before, `${name} changes`);
    assert.match(now, /sales_manages|sales_is_wide_manager/, name);
    assert.doesNotMatch(before, /sales_manages|sales_is_wide_manager/, `${name}: the undo is the earlier text`);
  }
  assert.match(fnText(fwd, 'sales_assign'), /raise exception 'you can give leads only to people in your department'/);
  assert.match(fnText(fwd, 'sales_leave_decide'), /if not public\.sales_manages\(r\.staff_id\) then\n\s+raise exception 'only their manager decides this leave'/);
  assert.match(fnText(fwd, 'sales_scoreboard'), /and \(not public\.sales_is_manager\(\) or public\.sales_manages\(s\.user_id\)\)/, 'executives keep the whole board');
  assert.match(fnText(fwd, 'sales_report_data'), /v_wide := v_role = 'service_role' or public\.sales_is_wide_manager\(\);/, 'the WhatsApp report stays whole-team');
  assert.ok(back.indexOf('drop function if exists public.sales_manages(uuid);') > back.lastIndexOf('create policy'), 'rules go back before the helpers are dropped');
  assert.ok(!/drop table|delete from/i.test(back), 'the undo deletes nothing');
});

test('row security: people, leads and files follow the department; shared rules need a manager of every department', () => {
  for (const p of ['sales_attendance_read', 'sales_leave_read', 'sales_day_changes_read', 'sales_incentives_read']) {
    assert.match(fwd, new RegExp(`create policy ${p} on [\\s\\S]{0,120}using \\(public\\.sales_manages\\(staff_id\\) or \\(public\\.sales_is_staff\\(\\) and staff_id = auth\\.uid\\(\\)\\)\\);`), p);
  }
  assert.match(fwd, /create policy sales_leads_read on public\.sales_leads[\s\S]{0,80}using \(public\.sales_manages_lead\(assigned_to, created_by, verified_by\)/);
  assert.match(fwd, /create policy sales_staff_manage on public\.sales_staff[\s\S]{0,80}using \(public\.sales_manages\(user_id\)\)/);
  assert.match(fwd, /create policy sales_docs_upload on storage\.objects[\s\S]{0,80}with check \(bucket_id = 'sales-docs' and public\.sales_manages_folder\(name\)\);/);
  assert.match(fwd, /create policy sales_settings_edit[\s\S]{0,120}\(\(select public\.sales_is_wide_manager\(\)\) and key <> 'incentive'\)/, 'the incentive rule stays Admin’s');
  assert.match(fwd, /or \(public\.sales_my_department\(\) = 'ads' and key in \('ad_spend', 'lead_sources'\)\)/);
  assert.match(fwd, /create policy sales_holidays_add on public\.sales_holidays[\s\S]{0,60}with check \(\(select public\.sales_is_wide_manager\(\)\)\);/);
  assert.equal((fwd.match(/^create policy /gm) || []).length, 28);
  assert.equal((back.match(/^create policy /gm) || []).length, 28, 'the undo puts back all 28');
  assert.equal((read('supabase/crm-department-scope-verify.sql').match(/^select 'S\d/gm) || []).length, 8);
});

test('the CRM: a department manager works with their own people; shared rules are view only', () => {
  const app = read('src/crm/CrmApp.jsx');
  // Part 10: a manager can run several departments (managerDepts); myDept is the first.
  assert.match(app, /const myDepts = managerDepts\(me\);/);
  assert.match(app, /const scoped = myDepts \? staff\.filter\(\(s\) => myDepts\.includes\(s\.department\) \|\| s\.user_id === me\.user_id\) : staff;/);
  assert.match(app, /me, staff: scoped, allStaff: staff,/);
  assert.match(app, /nameOf: \(id\) => staff\.find\(\(s\) => s\.user_id === id\)\?\.name \|\| '',/, 'names of everyone stay readable on shared history');
  const set = read('src/crm/CrmSettings.jsx');
  assert.match(set, /<fieldset disabled=\{locked\}/);
  for (const id of ['score', 'work', 'holidays', 'training', 'reports']) assert.ok(set.includes(`<Section id="${id}" locked={locked} `), id);
  assert.ok(!set.includes('<Section id="people" locked'), 'shifts stay with the department manager');
  assert.match(read('src/crm/CrmRules.jsx'), /disabled=\{busy \|\| !wideManager\} onClick=\{save\}/);
  const help = read('src/crm/CrmHelp.jsx');
  assert.match(help, /\{wideManager && policy && policy !== 'incentive' && <PolicyEditor/);
  assert.ok(!help.includes("saveSetting('incentive'"), 'the FAQ never writes the incentive rule (Admin’s since part 1)');
  assert.match(read('src/crm/CrmAttendance.jsx'), /\{wideManager && \(\n\s+<div className="flex gap-2 pt-1">\n\s+<input aria-label="Holiday date"/);
  assert.match(read('src/crm/CrmSources.jsx'), /const canSet = wideManager \|\| !!myDepts\?\.includes\('ads'\);/);
  assert.match(read('src/crm/CrmReports.jsx'), /\{!wideManager \? null : !list\.length \?/);
});
