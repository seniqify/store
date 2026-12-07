// Team leads see their own people (Admin runs people and money, part 3;
// founder, 2026-12-07 "make it all complete"). View only: the manager decides.
// The SQL runs on local Postgres outside this suite (on top of parts 1-2 and
// training v3: a team lead, their caller, the caller's new person, undo and redo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { myPeople } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fwd = read('supabase/crm-team-lead-forward.sql');
const back = read('supabase/crm-team-lead-ROLLBACK.sql');

test('a team lead’s people: anyone whose line of managers reaches them', () => {
  const P = (user_id, reports_to, x = {}) => ({ user_id, name: user_id.toUpperCase(), reports_to, active: true, ...x });
  const all = [P('boss', null), P('lead', 'boss'), P('c1', 'lead'), P('c2', 'c1'), P('c3', 'c2'), P('other', 'boss'),
    P('off', 'lead', { active: false }), P('gone', 'lead', { deleted_at: '2026-11-01', active: false }), P('loopa', 'loopb'), P('loopb', 'loopa')];
  assert.deepEqual(myPeople(all, 'lead').map((s) => s.user_id), ['c1', 'c2', 'c3'], 'direct and through someone, never others, off or deleted');
  assert.deepEqual(myPeople(all, 'c1').map((s) => s.user_id), ['c2', 'c3']);
  assert.deepEqual(myPeople(all, 'loopa').map((s) => s.user_id), ['loopb'], 'a loop ends instead of climbing for ever');
  assert.ok(!myPeople(all, 'boss').some((s) => s.user_id.startsWith('loop')));
  const deep = [P('t', null), ...Array.from({ length: 8 }, (_, i) => P(`d${i}`, i ? `d${i - 1}` : 't'))];
  assert.equal(myPeople(deep, 't').length, 6, 'six steps at most, like the database');
});

test('SQL: read only, for the people who report to the team lead', () => {
  assert.match(fwd, /select exists \(select 1 from public\.sales_staff s\n\s+where s\.user_id = auth\.uid\(\) and s\.active and s\.deleted_at is null and s\.team_lead and s\.role <> 'manager'\)/);
  assert.match(fwd, /with recursive up \(boss, depth\) as \([\s\S]*?where up\.depth < 6[\s\S]*?select p_staff is not null and p_staff <> auth\.uid\(\) and public\.sales_is_team_lead\(\)/);
  for (const p of ['sales_attendance_read', 'sales_leave_read', 'sales_day_changes_read', 'sales_training_read', 'sales_exam_attempts_read', 'sales_quiz_attempts_read']) {
    const i = fwd.indexOf(`create policy ${p} on `);
    assert.ok(i > 0, p);
    assert.match(fwd.slice(i, fwd.indexOf(';\n', i)), /for select[\s\S]*\(\(select public\.sales_is_team_lead\(\)\) and public\.sales_leads_person\(staff_id\)\)/, `${p}: read only`);
  }
  assert.ok(!/for (insert|update|delete)/.test(fwd), 'no writing anything');
  assert.match(fwd, /create policy sales_quiz_attempts_read[\s\S]{0,120}using \(public\.sales_manages\(staff_id\)/, 'test attempts follow the department (part 2 gap)');
  assert.match(fwd, /if v_lead and not v_all then\n\s+return query select \* from public\.sales_work_rows\(null, p_from, p_to\) w\n\s+where w\.staff_id = auth\.uid\(\) or public\.sales_leads_person\(w\.staff_id\);/);
  assert.ok(fwd.includes('case when v_all then null else auth.uid() end'), 'the earlier line stays (part 6 verify)');
  assert.ok(back.includes('using (public.sales_is_manager() or staff_id = auth.uid());'), 'the undo puts the training v3 rule back');
  assert.ok(back.indexOf('drop function if exists public.sales_leads_person(uuid);') > back.lastIndexOf('create policy'));
  assert.equal((read('supabase/crm-team-lead-verify.sql').match(/^select 'T\d/gm) || []).length, 6);
});

test('the CRM: My team for team leads only, view only', () => {
  const app = read('src/crm/CrmApp.jsx');
  assert.match(app, /const items = me\.team_lead && me\.role !== 'manager'\n\s+\? roleItems\.flatMap\(\(x\) => \(x\[0\] === 'performance' \? \[x, \['my-team', 'My team', 'team'\]\] : \[x\]\)\)/);
  assert.match(app, /<Route path="my-team" element=\{me\.team_lead && me\.role !== 'manager' \? <CrmMyTeam \/> : home\} \/>/);
  const page = read('src/crm/CrmMyTeam.jsx');
  assert.match(page, /const people = useMemo\(\(\) => myPeople\(allStaff \|\| \[\], me\.user_id\), \[allStaff, me\.user_id\]\);/);
  assert.ok(!/leaveDecide|setDay|signOff|updateStaff|saveSetting/.test(page), 'nothing on it changes anything');
  assert.match(page, /your manager decides leave, days and sign-off/);
  assert.match(read('src/crm/crmFaq.js'), /I am a team lead\. What can I see\?/);
  assert.match(read('src/admin/AdminSalesTeam.jsx'), /A team lead sees their people’s day, attendance, leave, score and training in the CRM \(My team\)/);
});
