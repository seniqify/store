// Admin › People and access (founder, 2026-12-03): "in admin I can't do
// anything, neither can I remove anyone from the CRM".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTION_LABEL } from '../src/admin/adminLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('SQL: the CRM list hides deleted people; switching is Owner/Admin with 2-step, logged', () => {
  const sql = read('supabase/admin-crm-people-forward.sql');
  assert.match(sql, /'sales', coalesce\(\(select jsonb_agg\(jsonb_build_object\('user_id', s\.user_id,/);
  assert.match(sql, /where s\.deleted_at is null\), '\[\]'::jsonb\),\n\s+'sales_deleted',/);
  assert.match(sql, /l\.stage not in \('won', 'lost'\)/, 'open leads only');
  const sw = sql.slice(sql.indexOf('function public.admin_sales_set_active'));
  assert.match(sw, /perform public\.admin_require\('people'\);/);
  assert.match(sw, /if p_user = auth\.uid\(\) then\n\s+raise exception 'you cannot switch yourself off or on'/);
  assert.match(sw, /if not found or v_old\.deleted_at is not null then/);
  assert.match(sw, /the CRM needs at least one active manager/);
  assert.match(sw, /perform public\.admin_log\(case when p_active then 'crm_person_on' else 'crm_person_off' end/);
  assert.match(sql, /'purge_photos', 'crm_person_deleted'\) then/);
  assert.match(sql, /if p_action = 'crm_person_deleted' and p_need is distinct from 'people' then/);
  assert.match(sql, /revoke all on function public\.admin_sales_set_active\(uuid, boolean, text\) from public, anon;\n/);
  const back = read('supabase/admin-crm-people-ROLLBACK.sql');
  assert.match(back, /drop function if exists public\.admin_sales_set_active\(uuid, boolean, text\);/);
  assert.ok(!back.includes('crm_person_deleted') && !back.includes('deleted_at'), 'rollback restores the older functions exactly');
  assert.equal((read('supabase/admin-crm-people-verify.sql').match(/^select 'C\d/gm) || []).length, 5);
});

test('sales-staff: from Admin add, new password and delete, checked by the database, with a reason, logged', () => {
  const fn = read('supabase/functions/sales-staff/index.ts');
  const adminAt = fn.indexOf("if (body.from === 'admin') {");
  const managerAt = fn.indexOf("if (!me || !me.active || me.role !== 'manager')");
  assert.ok(adminAt > 0 && adminAt < managerAt, 'the Admin path is decided before the manager check');
  const path = fn.slice(adminAt, managerAt);
  assert.match(path, /asUser\.rpc\('admin_can', \{ p_what: 'people' \}\);\n\s+if \(can !== true\) return json\(\{ error: [^}]+\}, 403\);/);
  assert.match(path, /Authorization: `Bearer \$\{jwt\}`/, 'asked as the signed-in person (2-step = aal2 in their token)');
  assert.match(path, /if \(reason\.length < 3\) return json/);
  assert.match(path, /if \(userId === who\.user\.id\) return json\(\{ error: 'You cannot delete yourself\.' \}\);/);
  assert.match(path, /removePerson\(admin, inCrm \? who\.user\.id : null, \{ user_id: userId, move_to: body\.move_to \}\)/);
  for (const a of ['crm_person_deleted', 'crm_person_password', 'crm_person_added']) assert.ok(path.includes(`'${a}'`), a);
  assert.ok(path.indexOf("body.action === 'delete'") < path.indexOf("body.action === 'create'"));
  assert.match(path, /return json\(\{ error: 'Unknown action' \}, 400\);\n  \}/, 'nothing else from Admin');
  // 2026-12-07: from the CRM, adding and deleting are refused; a manager asks Admin.
  const crm = fn.slice(managerAt);
  assert.match(crm, /if \(body\.action === 'create'\) return json\(\{ error: 'People are added in Admin now\.[^']*' \}, 403\);/);
  assert.match(crm, /if \(body\.action === 'delete'\) return json\(\{ error: 'People are removed in Admin now\.[^']*' \}, 403\);/);
  assert.ok(!crm.includes('removePerson(') && !crm.includes('createUser('), 'the CRM path cannot add or remove anyone');
});

test('Admin screen: buttons say what is missing; the CRM list can switch off and delete', () => {
  const ui = read('src/admin/AdminPeople.jsx');
  assert.ok(!/disabled=\{[^}]*!why/.test(ui), 'no button is greyed out for a missing reason');
  assert.match(ui, /Write a short reason first \(it goes in the log\), then press the button again\./);
  assert.match(ui, /reasonRef\.current\?\.focus\(\)/);
  assert.match(ui, /\{meRole === 'owner' && p\.two_step && <button/, 'Reset 2-step only when there is a 2-step to reset');
  assert.match(ui, /Pick a different role in the Role box first\./);
  assert.match(ui, /function CrmPerson\(/);
  assert.match(ui, /await crmSetActive\(s\.user_id, !s\.active,/);
  assert.match(ui, /await crmDelete\(s\.user_id, moveTo \|\| null, reason\.trim\(\)\)/);
  assert.match(ui, /<option value="">Nobody: back to Assign<\/option>/);
  assert.match(ui, /A manager cannot be deleted\. Change their role in Sales team first/);
  assert.match(ui, /owners=\{d\.sales\.filter\(\(o\) => o\.active && o\.role !== 'ads'\)\}/);
  assert.match(ui, /\{!self && \(/, 'never your own row');
  assert.match(ui, /d\.sales_deleted > 0/);
  const svc = read('src/admin/adminService.js');
  assert.match(svc, /export const crmSetActive = \(userId, active, reason\) => rpc\('admin_sales_set_active', \{ p_user: userId, p_active: active, p_reason: reason \|\| null \}\);/);
  assert.match(svc, /export const crmDelete = \(userId, moveTo, reason\) => fn\('sales-staff', \{ action: 'delete', from: 'admin', user_id: userId, move_to: moveTo \|\| null, reason \}\);/);
  for (const a of ['crm_person_off', 'crm_person_on', 'crm_person_deleted']) assert.ok(ACTION_LABEL[a], `log label for ${a}`);
});
