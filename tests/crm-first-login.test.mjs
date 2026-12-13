// CRM first sign-in (founder, 2026-12-02): "a welcome greeting when someone
// logs in the first time, and they should change the password the first time".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requireNewPassword } from '../supabase/functions/sales-staff/remove.js';
import { passwordProblem } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('requireNewPassword marks the person and never breaks the add', async () => {
  const calls = [];
  const good = { rpc: async (fn, args) => { calls.push([fn, args]); return { data: true, error: null }; } };
  assert.equal(await requireNewPassword(good, 'u1'), true);
  assert.deepEqual(calls, [['sales_require_new_password', { p_user: 'u1' }]]);
  const quiet = console.error; console.error = () => {};
  try {
    assert.equal(await requireNewPassword({ rpc: async () => ({ data: null, error: { message: 'no function' } }) }, 'u1'), false);
    assert.equal(await requireNewPassword({ rpc: async () => { throw new Error('network'); } }, 'u1'), false);
  } finally { console.error = quiet; }
});

test('a refused new password reads plainly', () => {
  assert.equal(passwordProblem('New password should be different from the old password.'), 'Choose a different password from the one your manager gave you.');
  assert.equal(passwordProblem('Choose a different password from the one your manager gave you.'), 'Choose a different password from the one your manager gave you.');
  assert.match(passwordProblem('Password update requires reauthentication.'), /sign out, sign in again/);
  assert.equal(passwordProblem('Password is known to be weak and easy to guess, please choose a different one.'), 'Password is known to be weak and easy to guess, please choose a different one.');
  assert.equal(passwordProblem(''), 'Could not save the password. Try again.');
});

test('SQL: new people only, a locked fingerprint table, the server decides', () => {
  const sql = read('supabase/crm-first-login-forward.sql');
  assert.match(sql, /must_change_password boolean not null default false/, 'people already on the team are not asked');
  assert.match(sql, /password_changed_at timestamptz/);
  assert.match(sql, /create table if not exists public\.sales_temp_passwords[\s\S]*references auth\.users \(id\) on delete cascade/);
  assert.match(sql, /alter table public\.sales_temp_passwords enable row level security;\nrevoke all on public\.sales_temp_passwords from public, anon, authenticated;/);
  assert.match(sql, /md5\(u\.encrypted_password\)/, 'a fingerprint, never the hash itself');
  assert.match(sql, /revoke all on function public\.sales_require_new_password\(uuid\) from public, anon, authenticated;\ngrant execute on function public\.sales_require_new_password\(uuid\) to service_role;/);
  assert.match(sql, /grant execute on function public\.sales_password_changed\(\) to authenticated;/);
  assert.match(sql, /if v_old is not null and v_now is not distinct from v_old then\n\s+return false;/, 'still the manager password: the mark stays');
  assert.equal((sql.match(/security definer\nset search_path = public, pg_temp/g) || []).length, 2);
  const verify = read('supabase/crm-first-login-verify.sql');
  assert.equal((verify.match(/^select 'F\d/gm) || []).length, 8);
  const back = read('supabase/crm-first-login-ROLLBACK.sql');
  for (const x of ['sales_password_changed()', 'sales_require_new_password(uuid)', 'sales_temp_passwords', 'password_changed_at', 'must_change_password']) {
    assert.ok(back.includes(x), `rollback drops ${x}`);
  }
});

test('edge function: every password a manager gives must be replaced', () => {
  const fn = read('supabase/functions/sales-staff/index.ts');
  assert.match(fn, /import \{ removePerson, restorePerson, sharedLogin, requireNewPassword \} from '\.\/remove\.js';/);
  // create: only a NEW login (an existing login keeps its own password)
  // (2026-12-07: from Admin, with a temporary password shown once)
  assert.match(fn, /if \(error\) return json\(\{ error: 'Could not add them\. Try again\.' \}, 500\);\n\s+if \(!existing\) await requireNewPassword\(admin, userId\);/);
  assert.match(fn, /return json\(\{ ok: true, user_id: userId, existing, restored, password: existing \? null : password,/);
  // password: after the new password is saved (Admin's temporary one, and a CRM manager's)
  assert.match(fn, /if \(error\) return json\(\{ error: 'Could not change the password\.' \}, 500\);\n\s+await requireNewPassword\(admin, userId\);\n[\s\S]{0,120}return json\(\{ ok: true, password,/);
  assert.match(fn, /if \(error\) return json\(\{ error: 'Could not change the password\.' \}, 500\);\n[\s\S]{0,120}await requireNewPassword\(admin, userId\);\n\s+return json\(\{ ok: true \}\);/);
  const rm = read('supabase/functions/sales-staff/remove.js');
  assert.match(rm, /if \(!shared\) \{[\s\S]*?updateUserById\(userId, \{ ban_duration: 'none', password \}\);[\s\S]*?await requireNewPassword\(admin, userId\);\n\s+\}/);
});

test('CRM: the welcome screen comes before everything, and the Team page shows who has not set one', () => {
  const app = read('src/crm/CrmApp.jsx');
  assert.match(app, /import CrmWelcome from '\.\/CrmWelcome\.jsx';/);
  const gate = app.indexOf('if (me.must_change_password || held === me.user_id)');
  assert.ok(gate > 0 && gate < app.indexOf('<Shell>'), 'gated before the menu and every page (training included)');
  assert.match(app, /onSaved=\{\(\) => setHeld\(me\.user_id\)\}/, 'held only for that person');
  assert.match(app, /await value\.refreshMe\(\); setHeld\(null\); navigate\(value\.path\(to\)\);/);
  assert.match(app, /await crmSetPassword\(password\); await markPasswordChanged\(\)\.catch\(\(\) => \{\}\); await onDone\?\.\(\);/, 'a reset by email link counts too');
  assert.match(app, /import \{ btn, input, MENUS, PHONE_TABS, AURORA \} from '\.\/crmStyles\.js';/);
  assert.ok(!/const AURORA = \{/.test(app), 'one shared AURORA');

  const w = read('src/crm/CrmWelcome.jsx');
  assert.match(w, /export default function CrmWelcome\(\{ me, needsTraining, onSaved, onDone \}\)/);
  assert.match(w, /await crmSetPassword\(pw\.a\);\n\s+if \(!\(await markPasswordChanged\(\)\)\) throw new Error/, 'saved, then the server confirms it changed');
  assert.match(w, /if \(pw\.a\.length < 8\)/);
  assert.match(w, /if \(pw\.a !== pw\.b\)/);
  assert.match(w, /Welcome to the team, \$\{name\}/);
  assert.match(w, /onClick=\{\(\) => crmSignOut\(\)\}>Not \{name\}\? Sign out/);
  for (const role of ['manager', 'caller', 'field', 'ads']) assert.match(w, new RegExp(`\\n  ${role}: \\[`), `what a ${role} does`);
  assert.match(w, /needsTraining \? 'training' : ''/);

  const svc = read('src/crm/crmService.js');
  assert.match(svc, /export async function markPasswordChanged\(\) \{\n\s+const \{ data, error \} = await supabase\.rpc\('sales_password_changed'\);/);
  assert.match(read('src/crm/CrmAccount.jsx'), /await crmSetPassword\(pw\.a\);\n\s+markPasswordChanged\(\)\.catch\(\(\) => \{\}\);/);

  const team = read('src/crm/CrmTeam.jsx');
  assert.match(team, /s\.must_change_password && s\.active && <span[^>]*>Password not set yet<\/span>/);
  assert.match(read('src/admin/AdminAddPerson.jsx'), /sees the welcome screen and sets their own password/);
});
