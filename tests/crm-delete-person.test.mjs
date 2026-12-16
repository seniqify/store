// CRM > Team > Delete (founder, 2026-12-02: "please add delete button").
// The delete logic (supabase/functions/sales-staff/remove.js) runs here
// against an in-memory stand-in for the service-role client.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { removePerson, restorePerson, sharedLogin, HISTORY, OTHER_LOGINS, BAN } from '../supabase/functions/sales-staff/remove.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// A tiny PostgREST-like client: select / update / delete / insert, eq, not in, maybeSingle, head counts.
function fakeAdmin(seed = {}, { fail = [] } = {}) {
  const db = JSON.parse(JSON.stringify(seed));
  const calls = [];
  const cascade = (id) => {
    db.sales_staff = (db.sales_staff || []).filter((r) => r.user_id !== id);
    for (const l of db.sales_leads || []) if (l.assigned_to === id) l.assigned_to = null;
  };
  const auth = {
    admin: {
      deleteUser: async (id) => { calls.push(['deleteUser', id]); cascade(id); return { error: null }; },
      updateUserById: async (id, attrs) => { calls.push(['updateUser', id, attrs]); return { error: null }; },
    },
  };
  function run(q) {
    if (fail.includes(q.table)) return { data: null, count: null, error: { message: 'boom' } };
    const rows = (db[q.table] ||= []);
    const hit = rows.filter((r) => q.filters.every((f) => f(r)));
    if (q.op === 'insert') { const add = [].concat(q.rows); rows.push(...add); calls.push(['insert', q.table, add]); return { error: null }; }
    if (q.op === 'update') { hit.forEach((r) => Object.assign(r, q.patch)); calls.push(['update', q.table, q.patch, hit.length]); return { data: q.ret ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
    if (q.op === 'delete') { db[q.table] = rows.filter((r) => !hit.includes(r)); calls.push(['delete', q.table, hit.length]); return { error: null }; }
    if (q.opts.head) return { count: hit.length, error: null };
    if (q.single) return { data: hit[0] || null, error: null };
    return { data: hit, error: null };
  }
  function from(table) {
    const q = { table, op: 'select', filters: [], opts: {}, single: false, ret: false };
    const b = {
      select(_cols, opts = {}) { if (q.op === 'select') q.opts = opts; else q.ret = true; return b; },
      update(patch) { q.op = 'update'; q.patch = patch; return b; },
      delete() { q.op = 'delete'; return b; },
      insert(rows) { q.op = 'insert'; q.rows = rows; return b; },
      eq(c, v) { q.filters.push((r) => r[c] === v); return b; },
      not(c, op, list) { const vals = list.replace(/[()]/g, '').split(','); q.filters.push((r) => !vals.includes(r[c])); return b; },
      maybeSingle() { q.single = true; return b; },
      then(res, rej) { return Promise.resolve(run(q)).then(res, rej); },
    };
    return b;
  }
  const rpc = async (fn, args) => { calls.push(['rpc', fn, args]); return { data: true, error: null }; };
  return { from, auth, calls, db, rpc };
}

const MGR = 'm1';
const team = () => ({
  sales_staff: [
    { user_id: 'm1', name: 'Manager', role: 'manager', active: true, deleted_at: null },
    { user_id: 'm2', name: 'Other Manager', role: 'manager', active: true, deleted_at: null },
    { user_id: 'c1', name: 'Rahul', role: 'caller', active: true, deleted_at: null },
    { user_id: 'c2', name: 'Priya', role: 'caller', active: true, deleted_at: null },
    { user_id: 'c3', name: 'Off', role: 'caller', active: false, deleted_at: null },
    { user_id: 'a1', name: 'Ads', role: 'ads', active: true, deleted_at: null },
    { user_id: 'd1', name: 'Gone', role: 'caller', active: false, deleted_at: '2026-11-01T00:00:00Z' },
  ],
  sales_leads: [
    { id: 'L1', assigned_to: 'c1', stage: 'new' },
    { id: 'L2', assigned_to: 'c1', stage: 'interested' },
    { id: 'L3', assigned_to: 'c1', stage: 'won' },
    { id: 'L4', assigned_to: 'c2', stage: 'new' },
  ],
});

test('refuses: yourself, a manager, someone not in the CRM or already deleted, a bad lead taker', async () => {
  const a = fakeAdmin(team());
  assert.equal((await removePerson(a, MGR, { user_id: 'm1' })).body.error, 'You cannot delete yourself.');
  assert.match((await removePerson(a, MGR, { user_id: 'm2' })).body.error, /manager cannot be deleted/);
  assert.match((await removePerson(a, MGR, { user_id: 'zz' })).body.error, /not in the CRM/);
  assert.match((await removePerson(a, MGR, { user_id: 'd1' })).body.error, /not in the CRM/);
  assert.match((await removePerson(a, MGR, { user_id: '' })).body.error, /Pick a person/);
  for (const bad of ['c3', 'a1', 'd1', 'nobody-here', 'c1']) {
    assert.ok((await removePerson(a, MGR, { user_id: 'c1', move_to: bad })).body.error, `move_to ${bad} refused`);
  }
  assert.deepEqual(a.calls, [], 'nothing was changed');
});

test('nothing on record (added by mistake): open leads move, the login is deleted', async () => {
  const a = fakeAdmin(team());
  const r = await removePerson(a, MGR, { user_id: 'c1', move_to: 'c2' });
  // c1 owns a WON lead, which is history: drop it for this case.
  assert.equal(r.body.mode, 'removed', 'a won lead is on record');

  const seed = team(); seed.sales_leads = seed.sales_leads.filter((l) => l.id !== 'L3');
  const b = fakeAdmin(seed);
  const r2 = await removePerson(b, MGR, { user_id: 'c1', move_to: 'c2' });
  assert.deepEqual(r2.body, { ok: true, mode: 'erased', moved: 2, name: 'Rahul' });
  assert.deepEqual(b.db.sales_leads.filter((l) => l.assigned_to === 'c2').map((l) => l.id).sort(), ['L1', 'L2', 'L4']);
  const logged = b.calls.find((c) => c[0] === 'insert' && c[1] === 'sales_activities')[2];
  assert.deepEqual(logged.map((x) => [x.lead_id, x.staff_id, x.kind, x.outcome]), [['L1', 'm1', 'assign', 'c2'], ['L2', 'm1', 'assign', 'c2']]);
  assert.equal(logged[0].note, 'Moved when Rahul was deleted');
  assert.ok(b.calls.some((c) => c[0] === 'deleteUser' && c[1] === 'c1'));
  assert.ok(!b.db.sales_staff.some((s) => s.user_id === 'c1'), 'gone');
});

test('nothing on record, but the login also opens Admin: only the CRM profile goes', async () => {
  const seed = team(); seed.sales_leads = []; seed.admin_team = [{ user_id: 'c1' }];
  const a = fakeAdmin(seed);
  const r = await removePerson(a, MGR, { user_id: 'c1' });
  assert.equal(r.body.mode, 'erased');
  assert.ok(!a.calls.some((c) => c[0] === 'deleteUser'), 'the login is never deleted');
  assert.ok(a.calls.some((c) => c[0] === 'delete' && c[1] === 'sales_staff'));
});

test('has worked: removed for good, record kept, login blocked, open leads back to Assign', async () => {
  const seed = team(); seed.sales_attendance = [{ staff_id: 'c1', day: '2026-11-20' }];
  const a = fakeAdmin(seed);
  const now = new Date('2026-12-02T06:00:00Z');
  const r = await removePerson(a, MGR, { user_id: 'c1' }, now);
  assert.deepEqual(r.body, { ok: true, mode: 'removed', moved: 2, name: 'Rahul' });
  const row = a.db.sales_staff.find((s) => s.user_id === 'c1');
  assert.equal(row.active, false);
  assert.equal(row.deleted_at, '2026-12-02T06:00:00.000Z');
  assert.equal(a.db.sales_leads.find((l) => l.id === 'L1').assigned_to, null, 'open lead back to Assign');
  assert.equal(a.db.sales_leads.find((l) => l.id === 'L3').assigned_to, 'c1', 'the won lead keeps who won it');
  assert.equal(a.db.sales_attendance.length, 1, 'attendance kept');
  assert.deepEqual(a.calls.find((c) => c[0] === 'updateUser'), ['updateUser', 'c1', { ban_duration: BAN }]);
  assert.ok(!a.calls.some((c) => c[0] === 'deleteUser'));
  const logged = a.calls.find((c) => c[0] === 'insert')[2];
  assert.ok(logged.every((x) => x.outcome === 'nobody'));
});

test('every kind of record keeps the person', async () => {
  for (const [table, column] of HISTORY) {
    const seed = team(); seed.sales_leads = []; seed[table] = [{ [column]: 'c1', stage: 'won' }];
    const a = fakeAdmin(seed);
    const r = await removePerson(a, MGR, { user_id: 'c1' });
    assert.equal(r.body.mode, 'removed', table);
    assert.ok(!a.calls.some((c) => c[0] === 'deleteUser'), table);
  }
  assert.deepEqual(HISTORY.map((h) => h[0]), ['sales_activities', 'sales_attendance', 'sales_incentives', 'sales_referrals', 'sales_leads', 'payroll_slips', 'payroll_advances']);
});

test('has worked and the login opens the Console: removed, login NOT blocked', async () => {
  const seed = team(); seed.sales_incentives = [{ staff_id: 'c1' }]; seed.crm_team = [{ user_id: 'c1' }];
  const a = fakeAdmin(seed);
  const r = await removePerson(a, MGR, { user_id: 'c1' });
  assert.equal(r.body.mode, 'removed');
  assert.ok(!a.calls.some((c) => c[0] === 'updateUser' || c[0] === 'deleteUser'));
});

test('when anything cannot be checked, nothing is deleted', async () => {
  const seed = team(); seed.sales_leads = [];
  const a = fakeAdmin(seed, { fail: ['sales_attendance'] });
  const r = await removePerson(a, MGR, { user_id: 'c1' });
  assert.match(r.body.error, /not deleted/);
  assert.ok(!a.calls.some((c) => c[0] === 'deleteUser' || (c[0] === 'update' && c[1] === 'sales_staff')));
  // A login table that cannot be read counts as shared: never deleted.
  const b = fakeAdmin(seed, { fail: ['ads_testers'] });
  assert.equal(await sharedLogin(b, 'c1'), true);
  const r2 = await removePerson(b, MGR, { user_id: 'c1' });
  assert.equal(r2.body.mode, 'erased');
  assert.ok(!b.calls.some((c) => c[0] === 'deleteUser'), 'profile only');
  assert.deepEqual(OTHER_LOGINS, ['crm_team', 'admin_team', 'ads_testers']);
  // Leads that cannot be moved: nothing else happens.
  const c = fakeAdmin(team(), { fail: ['sales_leads'] });
  assert.match((await removePerson(c, MGR, { user_id: 'c1' })).body.error, /Nothing was deleted/);
  assert.deepEqual(c.calls, []);
});

test('adding a deleted person again brings them back', async () => {
  const seed = team();
  const a = fakeAdmin(seed);
  const r = await restorePerson(a, 'd1', { name: 'Gone Again', role: 'field', phone: '9822045118', area: 'Pune' }, 'newpassword1');
  assert.deepEqual(r.body, { ok: true, user_id: 'd1', existing: false, restored: true });
  const row = a.db.sales_staff.find((s) => s.user_id === 'd1');
  assert.equal(row.active, true); assert.equal(row.deleted_at, null); assert.equal(row.role, 'field'); assert.equal(row.name, 'Gone Again');
  assert.deepEqual(a.calls.find((c) => c[0] === 'updateUser'), ['updateUser', 'd1', { ban_duration: 'none', password: 'newpassword1' }]);
  // Back on a password the manager gave: they set their own when they open the CRM.
  assert.deepEqual(a.calls.find((c) => c[0] === 'rpc'), ['rpc', 'sales_require_new_password', { p_user: 'd1' }]);
  // A login shared with Admin keeps its own password.
  const b = fakeAdmin({ ...team(), admin_team: [{ user_id: 'd1' }] });
  const r2 = await restorePerson(b, 'd1', { name: 'G', role: 'caller' }, 'x'.repeat(8));
  assert.equal(r2.body.existing, true);
  assert.ok(!b.calls.some((c) => c[0] === 'updateUser'));
  assert.ok(!b.calls.some((c) => c[0] === 'rpc'), 'their own password: not asked to change it');
});

test('wiring: the edge function, the Team page, the service, the SQL', () => {
  const fn = read('supabase/functions/sales-staff/index.ts');
  assert.match(fn, /import \{ removePerson, restorePerson, sharedLogin(, requireNewPassword)? \} from '\.\/remove\.js';/);
  // 2026-12-07: deleting is Admin's only (from: 'admin'); the CRM is refused.
  assert.match(fn, /const r = await removePerson\(admin, inCrm \? who\.user\.id : null, \{ user_id: userId, move_to: body\.move_to \}\);/);
  assert.ok(fn.indexOf("body.from === 'admin'") < fn.indexOf('removePerson(admin'), 'only the Admin path removes');
  assert.match(fn, /if \(already && !already\.deleted_at\) return json\(\{ error: 'This email is already in the CRM\.' \}\);/);
  const teamPage = read('src/crm/CrmTeam.jsx');
  assert.match(teamPage, /const onTeam = staff\.filter\(\(s\) => !s\.deleted_at\);/);
  const personPage = read('src/crm/CrmTeamPerson.jsx');
  assert.ok(!/deleteStaff|Delete \{s\.name\} from the CRM\?/.test(personPage), 'no Delete in the CRM');
  assert.match(personPage, /Moving, switching off or deleting a person is done in Admin\./);
  assert.ok(!/action: 'delete'/.test(read('src/crm/crmService.js')));
  assert.match(read('src/admin/adminService.js'), /fn\('sales-staff', \{ action: 'delete', from: 'admin', user_id: userId, move_to: moveTo \|\| null, reason \}\)/);
  const sql = read('supabase/crm-delete-person-forward.sql');
  assert.match(sql, /add column if not exists deleted_at timestamptz/);
  assert.match(sql, /check \(deleted_at is null or not active\)/);
});

test('a sign-in the server ended: the CRM asks to sign in again; sign-out is this device only', () => {
  const svc = read('src/crm/crmService.js');
  assert.match(svc, /if \(res\.status === 401\) \{ sessionEnded\(\); throw new Error\(ENDED_TEXT\); \}/);
  assert.equal((svc.match(/if \(error\) await fnFail\(error\);/g) || []).length, 3, 'every CRM function call (new password, bot test, phone calls)');
  assert.ok(!/functions\.invoke\([^\n]*\n  if \(error\) fail\(error\);/.test(svc), 'no function call left on the vague error');
  assert.match(svc, /export async function crmSignOut\(\) \{ await supabase\.auth\.signOut\(\{ scope: 'local' \}\); \}/);
  assert.match(svc, /const \{ error \} = await supabase\.auth\.getUser\(\);/);
  const app = read('src/crm/CrmApp.jsx');
  assert.match(app, /window\.addEventListener\(SESSION_ENDED, drop\);/);
  assert.match(app, /document\.addEventListener\('visibilitychange', check\);/);
  assert.match(app, /if \(s\) setEnded\(false\);/);
  assert.match(app, /<Login key=\{ended \? 'ended' : 'in'\} recovery=\{recovery\} ended=\{ended\}/);
});

test('security: Set a new password refuses a login that also opens Admin', () => {
  const fn = read('supabase/functions/sales-staff/index.ts');
  assert.match(fn, /if \(await sharedLogin\(admin, userId\)\) return json\(\{ error: 'This login also opens Admin or the Console\./);
  assert.ok(fn.indexOf('sharedLogin(admin, userId)') < fn.indexOf('updateUserById(userId, { password })'));
  assert.ok(!/from\('crm_team'\)/.test(fn), 'one shared check: crm_team, admin_team and ads_testers');
});
