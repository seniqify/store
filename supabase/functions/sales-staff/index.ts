// ===========================================================================
//  sales-staff  --  a manager adds people to the Sales CRM
//
//  Creating a login needs the service role, which never reaches a browser, so
//  the CRM's Team screen calls this. The caller must be an ACTIVE manager in
//  sales_staff (checked here with the service role, never trusted from the
//  request). It only ever touches CRM people:
//    create    { email, password, name, role, phone?, area? }
//              -> a confirmed login with that password and a sales_staff row.
//                 An email that already has a login is added WITHOUT touching
//                 its password (they keep their own); one already in the CRM
//                 is refused.
//    password  { user_id, password } -> a new password for a caller or field
//              executive. Never a manager's, never your own, never a login
//              that also opens the Console, Admin or the ads tester tools.
//    delete    { user_id, move_to? } -> their open leads go to move_to (or
//              back to Assign), then the person is erased (nothing on record)
//              or removed for good with their record kept. See remove.js.
//              Adding the same email again brings a deleted person back.
//  From Admin (People and access) with from: 'admin': only delete, by an
//  Owner or Admin who passed 2-step (admin_can('people')), with a reason, and
//  written to the Admin log (admin_note 'crm_person_deleted').
//  Whenever this gives someone a password (create, password, a deleted person
//  added again), they must set their own the next time they open the CRM
//  (sales_require_new_password, crm-first-login-forward.sql).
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

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const phone10 = (v: unknown) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  // From Admin › People and access (founder, 2026-12-03: "neither can I remove
  // anyone from the CRM"): an Owner or Admin who passed 2-step may DELETE a CRM
  // person, nothing else. The database decides, asked as that person.
  if (body.from === 'admin') {
    if (body.action !== 'delete') return json({ error: 'From Admin you can only delete. Add people and set passwords in the CRM.' }, 400);
    const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: can } = await asUser.rpc('admin_can', { p_what: 'people' });
    if (can !== true) return json({ error: 'Only an Owner or Admin who signed in with 2-step can do this.' }, 403);
    const reason = clean(body.reason, 300);
    if (reason.length < 3) return json({ error: 'Write a short reason first. It goes in the log.' });
    const userId = clean(body.user_id, 64);
    if (userId === who.user.id) return json({ error: 'You cannot delete yourself.' });
    // Their leads' "moved" note is signed by you when you are in the CRM too.
    const { data: inCrm } = await admin.from('sales_staff').select('user_id').eq('user_id', who.user.id).maybeSingle();
    const { data: target } = await admin.auth.admin.getUserById(userId);
    const r = await removePerson(admin, inCrm ? who.user.id : null, { user_id: userId, move_to: body.move_to });
    if (r.body?.ok) {
      const { error: logErr } = await asUser.rpc('admin_note', {
        p_need: 'people', p_action: 'crm_person_deleted', p_kind: 'sales_staff',
        p_target: target?.user?.email || r.body.name, p_after: { mode: r.body.mode, moved: r.body.moved, name: r.body.name }, p_reason: reason,
      });
      if (logErr) return json({ ...r.body, warning: [r.body.warning, 'The Admin log could not be written.'].filter(Boolean).join(' ') });
    }
    return json(r.body, r.status);
  }

  const { data: me } = await admin.from('sales_staff').select('role, active').eq('user_id', who.user.id).maybeSingle();
  if (!me || !me.active || me.role !== 'manager') return json({ error: 'Only a manager can do this.' }, 403);

  if (body.action === 'create') {
    const email = clean(body.email, 120).toLowerCase();
    const password = String(body.password ?? '');
    const name = clean(body.name, 80);
    const role = clean(body.role, 10);
    if (!EMAIL.test(email)) return json({ error: 'Enter a real email address.' });
    if (password.length < 8) return json({ error: 'The password needs at least 8 characters.' });
    if (!name) return json({ error: 'Enter their name.' });
    if (!ROLES.includes(role)) return json({ error: 'Pick a role.' });

    let userId = '';
    let existing = false;
    const created =await admin.auth.admin.createUser({ email, password, email_confirm: true });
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
      // Deleted earlier and added again: bring their profile back.
      if (already) {
        const back = await restorePerson(admin, userId, {
          name, role, phone: phone10(body.phone), area: clean(body.area, 120),
        }, password);
        return json(back.body, back.status);
      }
      // An existing login keeps ITS OWN password: changing it here would let a
      // manager take over any account (the Console's included) by "adding" it.
      existing = true;
    }

    const { error } = await admin.from('sales_staff').insert({
      user_id: userId, name, email, role,
      phone: phone10(body.phone) || null,
      area: clean(body.area, 120) || null,
    });
    if (error) return json({ error: 'Could not add them. Try again.' }, 500);
    // A new login is on the manager's starting password: the CRM greets them
    // and asks for their own before anything opens (crm-first-login-forward.sql).
    if (!existing) await requireNewPassword(admin, userId);
    return json({ ok: true, user_id: userId, existing });
  }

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

  if (body.action === 'delete') {
    const r = await removePerson(admin, who.user.id, { user_id: body.user_id, move_to: body.move_to });
    return json(r.body, r.status);
  }

  return json({ error: 'Unknown action' }, 400);
});
