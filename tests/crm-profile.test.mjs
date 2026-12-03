// CRM full employee profile + My pay from the joining day (founder, 2026-12-03;
// mockup EfqGGjjiYHgsKVRR3Smg2k).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { payFromJoining, payoutOf } from '../src/utils/payroll.js';
import { profileChecklist, cleanPan } from '../src/crm/crmLogic.js';
import { cleanIfsc } from '../src/utils/ifsc.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('My pay counts from the joining day', () => {
  const before = payFromJoining({ month: '2026-12-01', today: '2026-12-03', joinedOn: '2026-12-08', base: 14000 });
  assert.deepEqual(before, { startN: 8, daysForYou: 24, inMonth: 31, gone: 0, before: true, startsIn: 5, joinedThisMonth: true, notYet: false, fullForYou: 10839 });
  const after = payFromJoining({ month: '2026-12-01', today: '2026-12-15', joinedOn: '2026-12-08', base: 14000 });
  assert.equal(after.gone, 8); assert.equal(after.before, false); assert.equal(after.startsIn, 0);
  const joinDay = payFromJoining({ month: '2026-12-01', today: '2026-12-08', joinedOn: '2026-12-08', base: 14000 });
  assert.equal(joinDay.gone, 1); assert.equal(joinDay.before, false);
  const old = payFromJoining({ month: '2026-12-01', today: '2026-12-03', joinedOn: '2026-11-08', base: 14000 });
  assert.equal(old.startN, 1); assert.equal(old.daysForYou, 31); assert.equal(old.gone, 3); assert.equal(old.joinedThisMonth, false); assert.equal(old.fullForYou, 14000);
  const future = payFromJoining({ month: '2026-12-01', today: '2026-12-03', joinedOn: '2027-01-04', base: 14000 });
  assert.equal(future.notYet, true); assert.equal(future.before, true); assert.equal(future.daysForYou, 0);
  assert.equal(payFromJoining({ month: '2026-12-01', today: '2026-12-03', joinedOn: '2026-12-08', base: 14000, rules: { day_rate: '30' } }).fullForYou, 11200);
  assert.equal(payFromJoining({ month: '2026-11-01', today: '2026-12-03', joinedOn: '2026-11-20', base: 15000 }).gone, 11, 'a month that is over counts to its end');
});

test('where a salary goes: bank, then UPI, then the old note', () => {
  const bank = payoutOf({ bank_account: '123456789012', bank_ifsc: 'SBIN0001234', bank_holder: 'Kavya S', bank_name: 'State Bank of India, Navi Peth', upi: 'kavya@okaxis' });
  assert.equal(bank.has, true);
  assert.equal(bank.short, 'State Bank of India ••••9012');
  assert.equal(bank.full, 'A/c 123456789012 · IFSC SBIN0001234 · Kavya S · State Bank of India, Navi Peth');
  assert.ok(!bank.masked.includes('123456789012'));
  const mine = payoutOf({ bank: { account: '••••9012', bank_name: 'Sample Bank, Navi Peth', ifsc: 'ABCD0123456' } });
  assert.equal(mine.short, 'Sample Bank ••••9012');
  const upi = payoutOf({ upi: 'kavya@okaxis' });
  assert.equal(upi.short, 'UPI kavya@okaxis'); assert.equal(upi.masked, 'UPI kavy••••@okaxis');
  assert.equal(payoutOf({ pay_to: 'SBI 12345678' }).masked, '••••5678');
  assert.equal(payoutOf({}).has, false); assert.equal(payoutOf(null).has, false);
});

test('profile checklist: what is missing, and what the person can add', () => {
  const staff = { role: 'caller', phone: '9850000001', reports_to: null };
  const c = profileChecklist({ staff, priv: { legal_name: 'Sneha R Kulkarni', address: 'Navi Peth', aadhaar_last4: '1234', photo_path: 'x/photo.jpg' }, pay: { joined_on: '2026-12-08', has_salary: true, has_bank: true } });
  assert.equal(c.total, 13);
  assert.deepEqual(c.missing, ['Date of birth', 'Emergency contact', "Emergency contact's mobile", 'Reports to', 'PAN']);
  assert.deepEqual(c.missingMine, ['Date of birth', 'Emergency contact', "Emergency contact's mobile"]);
  assert.equal(profileChecklist({ staff: { role: 'manager' }, priv: null, pay: null }).total, 12, 'a manager reports to nobody');
  assert.equal(cleanPan('abcde 1234 f'), 'ABCDE1234F'); assert.equal(cleanPan('ABC1234'), '');
  assert.equal(cleanIfsc('sbin0001234'), 'SBIN0001234'); assert.equal(cleanIfsc('SBIN1001234'), '');
});

test('SQL: private details for managers and the person; bank for the Owner; masked for the person', () => {
  const sql = read('supabase/crm-profile-forward.sql');
  assert.match(sql, /create policy sales_private_read on public\.sales_staff_private\n\s+for select to authenticated\n\s+using \(public\.sales_is_manager\(\) or user_id = auth\.uid\(\)\);/);
  assert.match(sql, /create policy sales_private_edit on public\.sales_staff_private\n\s+for update to authenticated\n\s+using \(public\.sales_is_manager\(\)\)/);
  assert.match(sql, /aadhaar_last4\s+text check \(aadhaar_last4 is null or aadhaar_last4 ~ '\^\[0-9\]\{4\}\$'\)/, 'never the full Aadhaar number');
  assert.match(sql, /function public\.admin_payroll_bank_save[\s\S]*?perform public\.admin_require\('salary_approve'\);/);
  assert.match(sql, /function public\.admin_payroll_person_get[\s\S]*?perform public\.admin_require\('salary'\);/);
  assert.match(sql, /'account', public\.payroll_mask\(p\.bank_account\)/, 'the person sees the last 4 digits');
  assert.match(sql, /'has_bank', coalesce\(/, 'managers see only whether it is set');
  assert.match(sql, /values \('sales-docs', 'sales-docs', false,/);
  const back = read('supabase/crm-profile-ROLLBACK.sql');
  assert.match(back, /revoke all on public\.sales_staff_private from public, anon, authenticated;/);
  assert.ok(!back.includes('drop table'), 'the rollback keeps the data');
  assert.equal((read('supabase/crm-profile-verify.sql').match(/^select 'E\d+/gm) || []).length, 10);
});

test('screens: Team opens each person; pay and bank need the Owner and the 2-step code', () => {
  const app = read('src/crm/CrmApp.jsx');
  assert.match(app, /<Route path="team\/:userId" element=\{isManager \? <CrmTeamPerson \/> : <Navigate to=\{value\.path\(\)\} replace \/>\} \/>/);
  const team = read('src/crm/CrmTeam.jsx');
  assert.match(team, /<Link to=\{path\(`team\/\$\{s\.user_id\}`\)\}/);
  assert.match(team, /profileChecklist\(\{ staff: s, priv, pay \}\)/);
  const page = read('src/crm/CrmTeamPerson.jsx');
  assert.match(page, /const payAccess = adm && \['owner', 'finance'\]\.includes\(adm\.role\);/);
  assert.match(page, /: !adm\.mfa \? \(\n\s+<form onSubmit=\{unlock\}/, 'the code is asked before anything is shown');
  assert.match(page, /await crmTwoStepVerify\(code\)/);
  assert.match(page, /onPaste=\{\(e\) => e\.preventDefault\(\)\}/, 'the account number is typed twice, not pasted');
  assert.match(page, /await payrollBankSave\(s\.user_id, \{ holder: f\.holder, account: changeAcc \? acc : null,/);
  assert.match(page, /savePrivate\(s\.user_id, \{ \[`\$\{kind\}_path`\]: newPath \}\)/);
  const acct = read('src/crm/CrmAccount.jsx');
  assert.match(acct, /await saveMyProfile\(/);
  assert.match(acct, /out\.has \? out\.masked : 'Not added yet'/);
  const pay = read('src/crm/CrmMyPay.jsx');
  assert.match(pay, /payFromJoining\(\{ month: d\.month, today: d\.today, joinedOn: pay\.person\.joined_on/);
  assert.match(pay, /<MonthDays cells=\{est\.cells\} month=\{d\.month\} joinedOn=\{pay\.person\.joined_on\} \/>/);
  assert.match(pay, /c\.status === 'future' && joinedOn && c\.day < joinedOn \? \{ \.\.\.c, status: 'not_joined' \}/);
  assert.ok(!/\{gone\} of \{inMonth\} days gone/.test(pay), 'no more "3 of 31 days gone" before joining');
  const svc = read('src/crm/crmService.js');
  assert.match(svc, /\.from\('sales-docs'\)\.upload\(path, blob/);
  assert.match(read('src/admin/AdminSalarySetup.jsx'), /await payrollBankSave\(s\.user_id,/);
  assert.match(read('src/admin/AdminSalary.jsx'), /!payoutOf\(p\)\.has/);
});
