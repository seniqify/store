// Sales CRM part 10 (founder, 2026-12-10): "if nitin is a manager and we want to
// assign him calling and field work both we cant do that". Founder's answer: Nitin
// runs the Calling + Field teams (not Ads & leads). A manager can now run one or
// more departments; department stays the first of them.
// The SQL runs on local Postgres outside this suite (on top of parts 1-9).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deptsOf, deptWords, teamTree, bossesFor } from '../src/admin/adminLogic.js';
import { managerDepts, deptNames } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const P = (id, name, role, department, extra = {}) => ({ user_id: id, name, role, department, active: true, team_lead: false, reports_to: null, ...extra });
const nitin = P('n', 'Nitin', 'manager', 'calling', { departments: ['calling', 'field'] });
const rohan = P('r', 'Rohan', 'manager', null);
const one = P('o', 'Ojas', 'manager', 'ads');
const people = [nitin, rohan, one, P('c', 'Gayatri', 'caller', 'calling', { reports_to: 'n' }), P('f', 'Ravi', 'field', 'field', { reports_to: 'n' }), P('a', 'Tahura', 'ads', 'ads')];

test('the departments a manager runs', () => {
  assert.deepEqual(deptsOf(nitin), ['calling', 'field']);
  assert.deepEqual(deptsOf(one), ['ads']);
  assert.deepEqual(deptsOf(rohan), [], 'every department');
  assert.deepEqual(deptsOf(people[3]), ['calling']);
  assert.deepEqual(managerDepts(nitin), ['calling', 'field']);
  assert.deepEqual(managerDepts(one), ['ads']);
  assert.equal(managerDepts(rohan), null);
  assert.equal(managerDepts(people[3]), null, 'not a manager');
  assert.equal(deptWords(['calling', 'field']), 'Calling and Field');
  assert.equal(deptWords(['calling', 'field', 'ads']), 'Calling, Field and Ads & leads');
  assert.equal(deptNames(['field']), 'Field');
  assert.equal(deptNames(['calling', 'field']), 'Calling and Field');
});

test('Admin › Sales team shows Nitin at the top of both of his teams', () => {
  const t = teamTree(people);
  const calling = t.depts.find((d) => d.key === 'calling').people.map((p) => [p.name, p.depth]);
  const field = t.depts.find((d) => d.key === 'field').people.map((p) => [p.name, p.depth]);
  const ads = t.depts.find((d) => d.key === 'ads').people.map((p) => p.name);
  assert.deepEqual(calling, [['Nitin', 0], ['Gayatri', 1]]);
  assert.deepEqual(field, [['Nitin', 0], ['Ravi', 1]]);
  assert.ok(!ads.includes('Nitin') && ads.includes('Ojas'));
  assert.deepEqual(t.wide.map((p) => p.name), ['Rohan']);
});

test('who someone can report to: a manager of any of their departments', () => {
  assert.ok(bossesFor(people, 'field').some((b) => b.user_id === 'n'), 'a field person can report to Nitin');
  assert.ok(!bossesFor(people, 'ads').some((b) => b.user_id === 'n'), 'an ads person cannot');
  assert.ok(bossesFor(people, 'ads').some((b) => b.user_id === 'r'), 'a manager of every department fits anyone');
});

test('SQL: any department the manager runs; Admin only; undo word for word', () => {
  const fwd = read('supabase/crm-multi-dept-forward.sql');
  assert.match(fwd, /add column if not exists departments text\[\]/);
  assert.match(fwd, /department = departments\[1\]/, 'the first of the list is the department');
  assert.match(fwd, /s\.department = any\(coalesce\(me\.departments, array\[me\.department\]\)\)/);
  assert.match(fwd, /create or replace function public\.admin_sales_manager_departments\(p_user uuid, p_departments text\[\], p_reason text\)/);
  assert.match(fwd, /perform public\.admin_require\('people'\);/);
  assert.match(fwd, /new\.departments/);
  assert.doesNotMatch(fwd.slice(fwd.indexOf('-- from crm-department-scope')), /sales_my_department\(\) = 'ads'/, 'no "the one department is ads" left');
  assert.match(fwd, /you can ask only for your own departments/);
  const back = read('supabase/crm-multi-dept-ROLLBACK.sql');
  const dsManages = read('supabase/crm-department-scope-forward.sql').match(/create or replace function public\.sales_manages\(p_staff uuid\)[\s\S]*?\n\$fn\$;\n/)[0];
  assert.ok(back.includes(dsManages), 'rollback has sales_manages word for word');
  assert.match(back, /drop column if exists departments/);
});

test('screens: tick boxes in Admin, the CRM follows every department', () => {
  assert.match(read('src/admin/ManagerDepts.jsx'), /aria-label="Departments this manager runs"/);
  const team = read('src/admin/AdminSalesTeam.jsx');
  assert.match(team, /managerDepartmentsSet\(p\.user_id, f\.depts, f\.why\.trim\(\)\)/);
  assert.match(team, /runs \$\{deptWords\(deptsOf\(p\)\)\}/);
  assert.match(read('src/admin/AdminAddPerson.jsx'), /managerDepartmentsSet\(r\.user_id, f\.depts/);
  assert.match(read('src/crm/CrmApp.jsx'), /myDepts\.includes\(s\.department\)/);
  assert.match(read('src/crm/CrmSources.jsx'), /myDepts\?\.includes\('ads'\)/);
  assert.match(read('supabase/functions/sales-staff/index.ts'), /boss\.departments/);
});
