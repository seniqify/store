// ===========================================================================
//  sales-staff  --  people in the Sales CRM
//
//  Creating a login needs the service role, which never reaches a browser.
//  Since 2026-12-07 (founder: "remove that add person directly from manager,
//  he can request ... approved from admin panel only") people are ADDED,
//  given a new password and DELETED from Admin, with from: 'admin', by an
//  Owner or Admin who passed 2-step (admin_can('people')), with a reason
//  that goes in the Admin log:
//    create    { email, name, role, department?, team_lead?, reports_to?, phone?,
//                area?, shift_start?, shift_end?, weekly_off?, must_train?,
//                request_id?, reason }
//              -> a confirmed login with a temporary password made here and
//                 shown once (password in the reply), and a sales_staff row in
//                 its department. An email that already has a login is added
//                 WITHOUT touching its password; one already in the CRM is
//                 refused; a deleted person comes back. request_id marks a
//                 manager's request approved.
//    password  { user_id, reason } -> a new temporary password, shown once.
//              Never your own, never a login that also opens the Console,
//              Admin or the ads tester tools.
//    delete    { user_id, move_to?, reason } -> see remove.js.
//  From the CRM an ACTIVE manager may still give a caller, field or ads
//  executive a new password:
//    password  { user_id, password }
//  Adding and deleting from the CRM are refused: a manager asks Admin.
//  Whenever this gives someone a password they must set their own the next
//  time they open the CRM (sales_require_new_password, crm-first-login-forward.sql).
//  Nothing here can reach shops, orders or the Console's crm_team.
//
//  Deploy with verify_jwt = true.
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { removePerson, restorePerson, sharedLogin, requireNewPassword } from './remove.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const ROLES = ['manager', 'caller', 'field', 'ads'];
const DEPT_OF: Record<string, string> = { caller: 'calling', field: 'field', ads: 'ads' };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const phone10 = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A temporary password shown once: three groups of four, no look-alike letters. */
function tempPassword() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) { if (b < A.length * 4) out += A[b % A.length]; if (out.length === 12) break; }
  while (out.length < 12) out += A[Math.floor(Math.random() * A.length)];
  return `${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who is asking: the JWT the platform already verified.
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who?.user) return json({ error: 'Please sign in again.' }, 401);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }

  // ── From Admin: add, new password, delete ────────────────────────────────
  if (body.from === 'admin') {
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: can } = await asUser.rpc('admin_can', { p_what: 'people' });
    if (can !== true) return json({ error: 'Only an Owner or Admin who signed in with 2-step can do this.' }, 403);
    const reason = clean(body.reason, 300);
    if (reason.length < 3) return json({ error: 'Write a short reason first. It goes in the log.' });
    const note = async (action: string, target: string, after: Record<string, unknown>) => {
      const { error } = await asUser.rpc('admin_note', { p_need: 'people', p_action: action, p_kind: 'sales_staff', p_target: target, p_after: after, p_reason: reason });
      return error ? 'The Admin log could not be written.' : null;
    };

    if (body.action === 'delete') {
      const userId = clean(body.user_id, 64);
      if (userId === who.user.id) return json({ error: 'You cannot delete yourself.' });
      // Their leads' "moved" note is signed by you when you are in the CRM too.
      const { data: inCrm } = await admin.from('sales_staff').select('user_id').eq('user_id', who.user.id).maybeSingle();
      const { data: target } = await admin.auth.admin.getUserById(userId);
      const r = await removePerson(admin, inCrm ? who.user.id : null, { user_id: userId, move_to: body.move_to });
      if (r.body?.ok) {
        const warn = await note('crm_person_deleted', target?.user?.email || r.body.name, { mode: r.body.mode, moved: r.body.moved, name: r.body.name });
        if (warn) return json({ ...r.body, warning: [r.body.warning, warn].filter(Boolean).join(' ') });
      }
      return json(r.body, r.status);
    }

    if (body.action === 'password') {
      const userId = clean(body.user_id, 64);
      if (userId === who.user.id) return json({ error: 'Change your own password from your account menu.' });
      const { data: person } = await admin.from('sales_staff').select('user_id, name, deleted_at').eq('user_id', userId).maybeSingle();
      if (!person || person.deleted_at) return json({ error: 'Not a CRM person.' }, 404);
      if (await sharedLogin(admin, userId)) return json({ error: 'This login also opens Admin or the Console. They change their password there.' });
      const password = tempPassword();
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) return json({ error: 'Could not change the password.' }, 500);
      await requireNewPassword(admin, userId);
      const warn = await note('crm_person_password', person.name, { name: person.name });
      return json({ ok: true, password, ...(warn ? { warning: warn } : {}) });
    }

    if (body.action === 'create') {
      const email = clean(body.email, 120).toLowerCase();
      const name = clean(body.name, 80);
      const role = clean(body.role, 10);
      if (!EMAIL.test(email)) return json({ error: 'Enter a real email address.' });
      if (!name) return json({ error: 'Enter their name.' });
      if (!ROLES.includes(role)) return json({ error: 'Pick a role.' });
      const department = role === 'manager' ? (clean(body.department, 10) || null) : DEPT_OF[role];
      if (department && !['calling', 'field', 'ads'].includes(department)) return json({ error: 'Pick a department.' });
      if (role !== 'manager' && body.department && body.department !== department) return json({ error: 'The role and the department do not match.' });
      const teamLead = role !== 'manager' && body.team_lead === true;
      const reportsTo = clean(body.reports_to, 64) || null;
      if (reportsTo) {
        if (!UUID.test(reportsTo)) return json({ error: 'Pick who they report to.' });
        const { data: boss } = await admin.from('sales_staff').select('role, department, departments, team_lead, active, deleted_at').eq('user_id', reportsTo).maybeSingle();
        const fits = boss && boss.active && !boss.deleted_at
          && ((boss.role === 'manager' && (!boss.department || !department || (Array.isArray(boss.departments) && boss.departments.length ? boss.departments : [boss.department]).includes(department)))
            || (boss.team_lead && boss.department === department));
        if (!fits) return json({ error: 'They can report only to a manager or team lead of their department.' });
      }
      const shiftStart = clean(body.shift_start, 5);
      const shiftEnd = clean(body.shift_end, 5);
      if ((shiftStart && !TIME.test(shiftStart)) || (shiftEnd && !TIME.test(shiftEnd))) return json({ error: 'Shift times are like 10:00.' });
      const weeklyOff = body.weekly_off === undefined || body.weekly_off === null ? 0 : Number(body.weekly_off);
      if (!Number.isInteger(weeklyOff) || weeklyOff < 0 || weeklyOff > 6) return json({ error: 'Pick the weekly off.' });
      const requestId = clean(body.request_id, 64) || null;
      if (requestId && !UUID.test(requestId)) return json({ error: 'Bad request id.' });
      const extra = {
        department, team_lead: teamLead, reports_to: reportsTo, weekly_off: weeklyOff,
        must_train: role === 'manager' ? false : body.must_train !== false,
        ...(shiftStart ? { shift_start: shiftStart } : {}), ...(shiftEnd ? { shift_end: shiftEnd } : {}),
      };
      const password = tempPassword();

      let userId = '';
      let existing = false;
      let restored = false;
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (created.data?.user) {
        userId = created.data.user.id;
      } else {
        // Already has a login (for example someone from the old Hub): find it.
        for (let page = 1; page <= 20 && !userId; page++) {
          const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
          const hit = data?.users?.find((u) => (u.email || '').toLowerCase() === email);
          if (hit) userId = hit.id;
          if (!data?.users?.length || data.users.length < 1000) break;
        }
        if (!userId) return json({ error: created.error?.message || 'Could not create the login.' });
        const { data: already } = await admin.from('sales_staff').select('user_id, deleted_at').eq('user_id', userId).maybeSingle();
        if (already && !already.deleted_at) return json({ error: 'This email is already in the CRM.' });
        if (already) {
          // Deleted earlier and added again: bring their profile back.
          const back = await restorePerson(admin, userId, { name, role, phone: phone10(body.phone), area: clean(body.area, 120) }, password);
          if (!back.body?.ok) return json(back.body, back.status);
          await admin.from('sales_staff').update(extra).eq('user_id', userId);
          existing = !!back.body.existing;
          restored = true;
        } else {
          // An existing login keeps ITS OWN password: changing it here would let
          // anyone take over an account (the Console's included) by "adding" it.
          existing = true;
        }
      }
      if (!restored) {
        const { error } = await admin.from('sales_staff').insert({
          user_id: userId, name, email, role, phone: phone10(body.phone) || null, area: clean(body.area, 120) || null, ...extra,
        });
        if (error) return json({ error: 'Could not add them. Try again.' }, 500);
        if (!existing) await requireNewPassword(admin, userId);
      }
      if (requestId) {
        await admin.from('sales_requests')
          .update({ status: 'approved', decided_by: who.user.id, decided_at: new Date().toISOString(), result: { user_id: userId } })
          .eq('id', requestId).eq('kind', 'person').eq('status', 'pending');
      }
      const warn = await note('crm_person_added', email, { name, role, department, team_lead: teamLead, restored });
      return json({ ok: true, user_id: userId, existing, restored, password: existing ? null : password, ...(warn ? { warning: warn } : {}) });
    }

    return json({ error: 'Unknown action' }, 400);
  }

  // ── From the CRM: a manager gives a new password ─────────────────────────
  const { data: me } = await admin.from('sales_staff').select('role, active').eq('user_id', who.user.id).maybeSingle();
  if (!me || !me.active || me.role !== 'manager') return json({ error: 'Only a manager can do this.' }, 403);

  if (body.action === 'create') return json({ error: 'People are added in Admin now. Use “Ask Admin for a new person”.' }, 403);
  if (body.action === 'delete') return json({ error: 'People are removed in Admin now. Ask the Owner or an Admin.' }, 403);

  if (body.action === 'password') {
    const userId = clean(body.user_id, 64);
    const password = String(body.password ?? '');
    if (password.length < 8) return json({ error: 'The password needs at least 8 characters.' });
    if (userId === who.user.id) return json({ error: 'Change your own password from your account menu.' });
    const { data: person } = await admin.from('sales_staff').select('user_id, role').eq('user_id', userId).maybeSingle();
    if (!person) return json({ error: 'Not a CRM person.' }, 404);
    // Never a manager's, and never a login that also opens the Console.
    if (person.role === 'manager') return json({ error: 'A manager changes their own password.' }, 403);
    // Never a login that also opens the Console, Admin or the ads tester tools
    // (2026-12-02: it used to check the Console only, so a CRM manager could
    // set the password of an Admin login added to the CRM).
    if (await sharedLogin(admin, userId)) return json({ error: 'This login also opens Admin or the Console. They change their password there, or ask the owner.' });
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return json({ error: 'Could not change the password.' }, 500);
    // They set their own the next time they open the CRM.
    await requireNewPassword(admin, userId);
    return json({ ok: true });
  }

  return json({ error: 'Unknown action' }, 400);
});
