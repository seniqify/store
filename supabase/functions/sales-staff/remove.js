// ===========================================================================
//  sales-staff / remove.js  --  delete a person from the Sales CRM
//
//  The founder (2026-12-02): "please add delete button" in CRM › Team.
//
//  A person's login (auth.users) cascades to sales_staff, and sales_staff
//  cascades to sales_attendance, sales_incentives, sales_referrals, leave,
//  training ... So deleting the login of someone who has worked would wipe the
//  attendance salary is built from and the incentives they are owed. Delete
//  therefore does one of two things:
//
//    erased   nothing of theirs is on record (a test account, added by
//             mistake): the login is deleted, so nothing is left.
//    removed  they have worked: they leave the CRM for good (deleted_at set,
//             cannot be switched back on, gone from every list) and their
//             login is blocked; their calls, attendance, incentives, referrals
//             and pay stay, so reports and salary stay right.
//
//  Either way their OPEN leads first go to the person the manager picked, or
//  back to Assign (nobody), logged like a normal reassignment.
//
//  A login that also opens the Console (crm_team), Admin (admin_team) or the
//  ads tester tools is never deleted or blocked: only the CRM profile goes.
//  Managers cannot be deleted (change their role first), nor can you.
//
//  Plain JavaScript so Deno (the edge function) and Node (tests) both run it.
// ===========================================================================

/** After a manager gives someone a password: the CRM greets them and asks for
 *  their own before anything opens (crm-first-login-forward.sql). Best effort:
 *  a failure here never undoes the add or the new password. */
export async function requireNewPassword(admin, userId) {
  try {
    const { error } = await admin.rpc('sales_require_new_password', { p_user: userId });
    if (error) console.error('sales_require_new_password', error.message);
    return !error;
  } catch (e) {
    console.error('sales_require_new_password', e?.message || e);
    return false;
  }
}

/** Where a person's work is on record. Any row here keeps them (removed, not erased). */
export const HISTORY = [
  ['sales_activities', 'staff_id'],
  ['sales_attendance', 'staff_id'],
  ['sales_incentives', 'staff_id'],
  ['sales_referrals', 'staff_id'],
  ['sales_leads', 'assigned_to'],     // after the move: the won / lost leads they own
  ['payroll_slips', 'user_id'],
  ['payroll_advances', 'user_id'],
];

/** Logins used outside the CRM: never deleted or blocked from here. */
export const OTHER_LOGINS = ['crm_team', 'admin_team', 'ads_testers'];

/** Blocked for ~100 years. */
export const BAN = '876000h';

const ok = (body) => ({ status: 200, body: { ok: true, ...body } });
const no = (error, status = 200) => ({ status, body: { error } });

/** True when this login is also used outside the CRM (or when that cannot be checked). */
export async function sharedLogin(admin, userId) {
  for (const t of OTHER_LOGINS) {
    const { data, error } = await admin.from(t).select('user_id').eq('user_id', userId).maybeSingle();
    if (error || data) return true;   // cannot tell = treat as shared: never delete it
  }
  return false;
}

/**
 * Delete one person.
 *   admin     service-role Supabase client
 *   managerId the caller (already checked: an active manager)
 *   input     { user_id, move_to?: user_id | null }
 * -> { status, body }  body = { ok, mode: 'erased' | 'removed', moved, name } | { error }
 */
export async function removePerson(admin, managerId, input = {}, now = new Date()) {
  const userId = String(input.user_id ?? '').trim();
  const moveTo = input.move_to ? String(input.move_to).trim() : null;
  if (!userId) return no('Pick a person.');
  if (userId === managerId) return no('You cannot delete yourself.');

  const { data: person } = await admin.from('sales_staff').select('user_id, name, role, deleted_at').eq('user_id', userId).maybeSingle();
  if (!person || person.deleted_at) return no('This person is not in the CRM any more.');
  if (person.role === 'manager') return no('A manager cannot be deleted. Change their role first.');

  if (moveTo) {
    if (moveTo === userId) return no('Pick someone else for their leads.');
    const { data: to } = await admin.from('sales_staff').select('user_id, role, active, deleted_at').eq('user_id', moveTo).maybeSingle();
    if (!to || !to.active || to.deleted_at || to.role === 'ads') return no('Pick someone on the team for their leads.');
  }

  // 1. Their open leads go to the chosen person, or back to Assign.
  const { data: moved, error: moveErr } = await admin.from('sales_leads')
    .update({ assigned_to: moveTo })
    .eq('assigned_to', userId)
    .not('stage', 'in', '(won,lost)')
    .select('id');
  if (moveErr) return no('Could not move their leads. Nothing was deleted.');
  const movedIds = (moved || []).map((l) => l.id);
  for (let i = 0; i < movedIds.length; i += 500) {
    await admin.from('sales_activities').insert(movedIds.slice(i, i + 500).map((id) => ({
      lead_id: id, staff_id: managerId, kind: 'assign', outcome: moveTo || 'nobody',
      note: `Moved when ${person.name} was deleted`,
    })));
  }

  // 2. Anything of theirs on record?
  let history = false;
  for (const [table, column] of HISTORY) {
    const { count, error } = await admin.from(table).select(column, { count: 'exact', head: true }).eq(column, userId);
    if (error) return no('Their leads were moved, but their record could not be checked. They were not deleted; try again.');
    if ((count || 0) > 0) { history = true; break; }
  }

  const shared = await sharedLogin(admin, userId);
  const done = { moved: movedIds.length, name: person.name };

  // 3a. Nothing on record: erase.
  if (!history) {
    const { error } = shared
      ? await admin.from('sales_staff').delete().eq('user_id', userId)
      : await admin.auth.admin.deleteUser(userId);
    if (error) return no('Could not delete them. Try again.');
    return ok({ mode: 'erased', ...done });
  }

  // 3b. They have worked: out of the CRM for good, their record kept.
  const { error } = await admin.from('sales_staff')
    .update({ active: false, deleted_at: now.toISOString() })
    .eq('user_id', userId);
  if (error) return no('Could not delete them. Try again.');
  if (!shared) {
    const { error: banErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: BAN });
    if (banErr) return ok({ mode: 'removed', ...done, warning: 'They are out of the CRM, but their login could not be blocked.' });
  }
  return ok({ mode: 'removed', ...done });
}

/**
 * Adding back someone who was deleted (same email): their profile comes back
 * with the new details. A CRM-only login is unblocked and gets the new
 * password; a login shared with Admin / the Console keeps its own.
 */
export async function restorePerson(admin, userId, fields, password) {
  const { error } = await admin.from('sales_staff').update({
    name: fields.name, role: fields.role, phone: fields.phone || null, area: fields.area || null,
    active: true, deleted_at: null,
  }).eq('user_id', userId);
  if (error) return no('Could not add them back. Try again.', 500);
  const shared = await sharedLogin(admin, userId);
  if (!shared) {
    const { error: e2 } = await admin.auth.admin.updateUserById(userId, { ban_duration: 'none', password });
    if (e2) return no('They are back in the CRM, but their login could not be opened. Set a new password for them.');
    await requireNewPassword(admin, userId);
  }
  // existing: a shared login keeps its own password (the Team screen says so).
  return ok({ user_id: userId, existing: shared, restored: true });
}
