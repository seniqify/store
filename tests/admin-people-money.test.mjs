// Admin runs people and money (founder, 2026-12-07): salary, incentives,
// advances, expenses and adding/moving people are decided only in Admin; a
// CRM manager asks. Three departments (Calling, Field, Ads & leads). Mockup:
// claude.ai/artifact/TUZTGmnjhyPyXjoS5ChfTP. The SQL runs on local Postgres
// outside this suite (PGlite chain, on top of CRM parts 1-6, salary, profile,
// first login, Admin people and leave v2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computePay, monthPays, orderedLines, EXPENSE_WORD } from '../src/utils/payroll.js';
import { DEPARTMENTS, deptOf, deptOfRole, levelOf, teamTree, bossesFor, canDo } from '../src/admin/adminLogic.js';
import { istInstant, DEPT_LABEL, INCENTIVE_STATUS } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const iso = (day, h, m = 0) => new Date(istInstant(day, h, m)).toISOString();
const JAN = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
const sun = (d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;
const staff = { user_id: 'u1', name: 'Sneha K', role: 'caller', weekly_off: 0, shift_start: '10:00', shift_end: '18:30', created_at: '2026-12-01T04:00:00Z' };
const person = { user_id: 'u1', base_monthly: 14000, joined_on: '2026-12-01', prof_tax: 'none', active: true };
const rows = JAN.filter((d) => !sun(d)).map((d) => ({ staff_id: 'u1', day: d, first_seen_at: iso(d, 9, 50), last_seen_at: iso(d, 18, 30) }));
const jan = (over = {}) => ({
  month: '2027-01-01', today: '2027-02-01', staff, person, rules: {}, workRules: {}, attendance: rows,
  holidays: [], leaves: [], works: [], visits: [], incentives: [], advances: [], leaveLeft: 0, ...over,
});

test('an approved expense is paid back on the salary as its own line', () => {
  const ex = [
    { id: 'e1', user_id: 'u1', amount: 349, day: '2027-01-12', category: 'phone', note: 'Work SIM' },
    { id: 'e2', user_id: 'u1', amount: 120, day: '2027-01-05', category: 'printing', note: null },
    { id: 'e3', user_id: 'u2', amount: 999, day: '2027-01-05', category: 'fuel' },
    { id: 'e4', user_id: 'u1', amount: 50, day: '2027-02-03', category: 'travel' },
  ];
  const base = computePay(jan());
  const p = computePay(jan({ expenses: ex }));
  const lines = p.lines.filter((l) => l.kind === 'expense');
  assert.deepEqual(lines.map((l) => l.expense_id), ['e2', 'e1'], 'mine only, up to the month end, oldest first');
  assert.equal(lines[1].label, 'Expense paid back');
  assert.match(lines[1].how, /^Phone recharge · .*12 Jan · Work SIM$/);
  assert.equal(lines[0].amount, 120);
  assert.equal(p.net - base.net, 469, 'added to the pay, not taxed or cut');
  assert.deepEqual(orderedLines(p.lines).map((l) => l.kind).filter((k, i, a) => a.indexOf(k) === i).slice(0, 2), ['base', 'expense']);
  assert.equal(EXPENSE_WORD.travel, 'Bus or auto');
  const d = { month: '2027-01-01', today: '2027-02-01', staff: [staff], people: [person], settings: {}, attendance: rows, holidays: [], leaves: [], works: [], visits: [], incentives: [], advances: [] };
  assert.equal(monthPays(d, { expenses: ex })[0].lines.filter((l) => l.kind === 'expense').length, 2, 'Admin › Salary passes them in');
  assert.equal(monthPays(d)[0].lines.filter((l) => l.kind === 'expense').length, 0);
});

test('departments: three, each with its role; the team as a tree of who reports to whom', () => {
  assert.deepEqual(DEPARTMENTS.map((d) => [d.key, d.label, d.role]), [['calling', 'Calling', 'caller'], ['field', 'Field', 'field'], ['ads', 'Ads & leads', 'ads']]);
  assert.equal(deptOf('field').label, 'Field');
  assert.equal(deptOfRole('ads'), 'ads');
  assert.equal(deptOfRole('manager'), null);
  assert.deepEqual(DEPT_LABEL, { calling: 'Calling', field: 'Field', ads: 'Ads & leads' }, 'the CRM uses the same words');
  const P = (id, name, role, department, reports_to = null, x = {}) => ({ user_id: id, name, role, department, reports_to, active: true, ...x });
  const people = [
    P('boss', 'Rohit', 'manager', null),
    P('cm', 'Kavya', 'manager', 'calling', 'boss'),
    P('tl', 'Amit', 'caller', 'calling', 'cm', { team_lead: true }),
    P('c1', 'Zoya', 'caller', 'calling', 'tl'),
    P('c2', 'Bilal', 'caller', 'calling', 'cm'),
    P('f1', 'Neha', 'field', 'field', 'boss'),
    P('gone', 'Old', 'caller', 'calling', 'cm', { deleted_at: '2026-11-01' }),
    P('x', 'Loose', 'caller', null),
  ];
  const t = teamTree(people);
  assert.deepEqual(t.wide.map((p) => p.user_id), ['boss'], 'a manager with no department sees every department');
  assert.deepEqual(t.loose.map((p) => p.user_id), ['x']);
  const calling = t.depts.find((d) => d.key === 'calling').people;
  assert.deepEqual(calling.map((p) => [p.user_id, p.depth]), [['cm', 0], ['tl', 1], ['c1', 2], ['c2', 1]], 'manager, then team lead and their people, then the rest');
  assert.deepEqual(t.depts.find((d) => d.key === 'field').people.map((p) => [p.user_id, p.depth]), [['f1', 0]], 'a boss outside the department starts a branch');
  assert.equal(levelOf(people[2]), 'Team lead');
  assert.equal(levelOf(people[1]), 'Manager');
  assert.equal(levelOf(people[3]), 'Executive');
  assert.deepEqual(bossesFor(people, 'calling', 'c1').map((p) => p.user_id).sort(), ['boss', 'cm', 'tl']);
  assert.deepEqual(bossesFor(people, 'field', 'f1').map((p) => p.user_id), ['boss'], 'never a calling lead for field');
  assert.ok(!bossesFor(people, 'calling', 'tl').some((p) => p.user_id === 'c1'), 'never someone who reports to you');
});

test('who may do what in Admin: people for Owner/Admin, money for Owner/Finance, the rule for the Owner', () => {
  assert.ok(canDo('admin', 'people') && canDo('owner', 'people') && !canDo('finance', 'people'));
  assert.ok(canDo('finance', 'salary') && !canDo('admin', 'salary') && !canDo('support', 'salary'));
  assert.ok(canDo('owner', 'salary_approve') && !canDo('finance', 'salary_approve'));
  const app = read('src/admin/AdminApp.jsx');
  for (const [p, page] of [['team', 'AdminSalesTeam'], ['team/new', 'AdminAddPerson'], ['requests', 'AdminRequests'], ['incentives', 'AdminIncentives']]) {
    assert.ok(app.includes(`<Route path="${p}" element={<${page} />} />`), p);
  }
  assert.match(app, /team: \(r\) => canDo\(r, 'people'\) \|\| canDo\(r, 'salary'\), requests: \(r\) => canDo\(r, 'people'\) \|\| canDo\(r, 'salary'\),/);
  assert.match(app, /salary: \(r\) => canDo\(r, 'salary'\), incentives: \(r\) => canDo\(r, 'salary'\),/);
  assert.match(app, /\{p === 'requests' && waiting > 0 && <span aria-label=\{`\$\{waiting\} waiting`\}/, 'a number on Requests');
});

test('Admin screens: add with a temporary password shown once; requests; incentives; salary takes expenses', () => {
  const add = read('src/admin/AdminAddPerson.jsx');
  assert.match(add, /await crmAddPerson\(\{/);
  assert.match(add, /requestId: asked\?\.id \|\| null/, 'adding from a request approves it');
  assert.match(add, /It is not shown again\./);
  assert.match(add, /if \(owner && Number\(f\.base\) > 0\)/, 'only the Owner sets the salary here');
  const team = read('src/admin/AdminSalesTeam.jsx');
  assert.match(team, /await salesPersonSet\(p\.user_id, \{ department: dept, role, teamLead: f\.level === 'Team lead', reportsTo: f\.reportsTo \|\| null \}, f\.why\.trim\(\)\)/);
  assert.match(team, /canChange=\{canChange && p\.user_id !== me\.user_id\}/, 'never your own row');
  const req = read('src/admin/AdminRequests.jsx');
  assert.match(req, /Field executives already get a travel allowance on their salary\./);
  assert.match(req, /disabled=\{busy \|\| note\.trim\(\)\.length < 3\} onClick=\{\(\) => decide\(false\)\}/, 'a no needs a reason they see');
  assert.match(req, /<Link to=\{`\$\{path\('team\/new'\)\}\?request=\$\{r\.id\}`\}/);
  const inc = read('src/admin/AdminIncentives.jsx');
  assert.match(inc, /const mayCancel = canAct && !r\.in_salary && \['check', 'waiting', 'earned'\]\.includes\(r\.status\);/);
  assert.match(inc, /canRule=\{!!d\.can_rule\}/);
  const sal = read('src/admin/AdminSalary.jsx');
  assert.match(sal, /payrollExpensesOpen\(\)\]\);/);
  assert.match(sal, /const open = expenses\.filter\(\(e\) => !e\.draft_month \|\| monthOf\(e\.draft_month\) === first\);/, 'one already in another month’s draft stays there');
  assert.match(read('src/admin/adminService.js'), /export const payrollExpensesOpen = async \(\) => \{ try \{ return \(await rpc\('admin_payroll_expenses_open'\)\) \|\| \[\]; \} catch \{ return \[\]; \} \};/);
});

test('the CRM asks; it no longer decides', () => {
  const team = read('src/crm/CrmTeam.jsx');
  assert.match(team, /await askPerson\(\{ \.\.\.f, department: dept \}\);/);
  assert.ok(!/addStaff|Starting password/.test(team), 'no Add person form');
  const person = read('src/crm/CrmTeamPerson.jsx');
  assert.match(person, /area: f\.area\.trim\(\) \|\| null, phone: ph \|\| null,\n/, 'role, reports to and on/off are not sent');
  assert.ok(!/active: f\.active|reports_to: f\.reports_to|role: f\.role/.test(person));
  const svc = read('src/crm/crmService.js');
  assert.ok(!/export async function (addStaff|deleteStaff|setIncentive|payrollBankSave)\b/.test(svc));
  assert.match(svc, /\.from\('sales-bills'\)\.upload\(path, blob, \{ contentType: 'image\/jpeg', upsert: false \}\)/);
  assert.match(svc, /if \(error\) \{ await supabase\.storage\.from\('sales-bills'\)\.remove\(\[path\]\); sentence\(error\); \}/, 'a refused claim leaves no photo');
  const pay = read('src/crm/CrmMyPay.jsx');
  assert.match(pay, /<CrmRequests me=\{me\} reqs=\{d\.reqs\} reload=\{load\} \/>/);
  const hook = read('src/crm/useMyPay.js');
  assert.match(hook, /r\.kind === 'expense' && r\.status === 'approved' && r\.result\?\.expense_id && !onSlips\.has\(r\.result\.expense_id\)/, 'My pay counts what the payslip will');
  const reqs = read('src/crm/CrmRequests.jsx');
  assert.match(reqs, /capture="environment" required/);
  assert.match(reqs, /Your travel allowance is already on your salary\./);
  assert.equal(INCENTIVE_STATUS.check.label, 'Admin to confirm');
  assert.ok(!/setIncentive|Mark paid|Change the rule/.test(read('src/crm/CrmIncentives.jsx')));
  assert.ok(!/saveSetting\('incentive'/.test(read('src/crm/CrmSettings.jsx')));
  assert.match(read('src/crm/crmFaq.js'), /My pay → Advance & expenses/);
});

test('SQL: Admin-only changes, requests, expenses paid back once, and a full undo', () => {
  const sql = read('supabase/admin-people-money-forward.sql');
  assert.match(sql, /check \(department is null or department in \('calling', 'field', 'ads'\)\)/);
  assert.match(sql, /if current_user not in \('authenticated', 'anon'\) or public\.admin_can\('people'\) then/, 'the guard lets Admin and the database through');
  assert.match(sql, /raise exception 'Incentives are confirmed in Admin now\.'/);
  assert.match(sql, /with check \(\(public\.sales_is_manager\(\) and key <> 'incentive'\) or \(public\.sales_is_ads\(\) and key = 'ad_spend'\)\);/);
  // An expense is paid back once: refused in two months' drafts, re-checked on approval.
  assert.match(sql, /where s2\.month <> v_from and s2\.status = 'draft' and l2->>'kind' = 'expense' and l2->>'expense_id' = l->>'expense_id'/);
  const approve = sql.slice(sql.indexOf('create or replace function public.admin_payroll_approve('));
  assert.match(approve.slice(0, 3000), /public\.payroll_expense_taken\(\(x->>'expense_id'\)::uuid\)/);
  assert.match(approve.slice(0, 3000), /perform public\.admin_require\('salary_approve'\);/);
  assert.match(sql, /grant execute on function public\.admin_payroll_approve\(date, uuid\[\], text\) to authenticated;/);
  assert.match(sql, /'draft_month', \(select min\(s\.month\)/);
  // Each request kind is decided by its own Admin role.
  assert.match(sql, /perform public\.admin_require\(case r\.kind when 'person' then 'people' else 'salary' end\);/);
  assert.match(sql, /raise exception 'write why, the person sees it'/);
  const back = read('supabase/admin-people-money-ROLLBACK.sql');
  const before = read('supabase/salary-forward.sql');
  const fnText = (src, name) => { const a = src.indexOf(`create or replace function public.${name}(`); return src.slice(a, src.indexOf('\n$fn$;\n', a)); };
  for (const name of ['admin_payroll_approve', 'admin_payroll_save_drafts', 'payroll_check_lines']) {
    assert.equal(fnText(back, name), fnText(before, name), `${name} goes back exactly`);
  }
  assert.ok(back.indexOf('admin_payroll_approve(p_month') < back.indexOf('drop function if exists public.payroll_expense_taken(uuid);'), 'restored before its helper is dropped');
  assert.ok(!/drop table/i.test(back), 'the undo keeps the requests and expenses');
  assert.ok((read('supabase/admin-people-money-verify.sql').match(/^select 'P\d/gm) || []).length >= 9);
});
