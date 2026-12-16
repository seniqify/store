// Sales CRM data layer. Every read and write is held to the signed-in person's
// role by the database itself (supabase/sales-crm-forward.sql): a manager sees
// every lead, a caller or field executive only their own, and no CRM login can
// read shops or orders at all. Lists are read page by page: the Supabase API
// stops at 1,000 rows a request.
import { supabase } from '../lib/supabase';
import { readAllRowsOrEmpty } from '../utils/rpcPages.js';
import { istDate } from './crmLogic.js';

const fail = (error) => { throw new Error(error?.message || 'Something went wrong. Try again.'); };

// A sign-in can end on the server while this screen still shows data (founder,
// 2026-12-02: "Add person" failed on a phone). Passing the two-step code in
// Admin on the same account revokes its other sign-ins; the screens kept
// reading with the old token, but the team actions need a live sign-in.
// SESSION_ENDED tells CrmApp to show the sign-in screen with a note.
export const SESSION_ENDED = 'pl-crm-session-ended';
const ENDED_TEXT = 'Your sign-in has ended. Please sign in again, then try once more.';
function sessionEnded() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_ENDED));
}

/** The error a CRM edge function sent back: its own message, or "sign in again" for a dead sign-in. */
async function fnFail(error) {
  const res = error?.context;
  if (res && typeof res.status === 'number') {
    if (res.status === 401) { sessionEnded(); throw new Error(ENDED_TEXT); }
    let msg = '';
    try { msg = (await res.clone().json())?.error || ''; } catch { /* not JSON */ }
    if (msg) throw new Error(msg);
  }
  fail(error);
}

// ── Session ─────────────────────────────────────────────────────────────────
export async function crmSession() {
  const { data } = await supabase.auth.getSession();
  return data?.session ?? null;
}
/** Is the sign-in still alive on the server? (getSession alone only reads this device.) */
export async function crmSessionAlive() {
  const { error } = await supabase.auth.getUser();
  if (!error) return true;
  return !(error.status === 401 || error.status === 403 || /session/i.test(error.message || ''));
}
/** Forget a sign-in the server already ended (this device only). */
export async function crmDropSession() { await supabase.auth.signOut({ scope: 'local' }); }
export function onCrmAuthChange(cb) {
  const { data } = supabase.auth.onAuthStateChange((_e, session) => cb(session));
  return () => data?.subscription?.unsubscribe();
}
export async function crmSignIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: String(email).trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
  return data.session;
}
// This device only: signing out of the CRM on a phone must not sign the same
// account out of Admin or the CRM on another device (the default is everywhere).
export async function crmSignOut() { await supabase.auth.signOut({ scope: 'local' }); }
export async function crmResetPassword(email) {
  const redirectTo = `${window.location.origin}${window.location.pathname.startsWith('/crm') ? '/crm' : ''}/`;
  const { error } = await supabase.auth.resetPasswordForEmail(String(email).trim(), { redirectTo });
  if (error) fail(error);
}
export async function crmSetPassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) fail(error);
}
/** After setting my own password: clears "must change" (first sign-in, or a
 *  manager's reset). false = the server still sees the manager's password. */
export async function markPasswordChanged() {
  const { data, error } = await supabase.rpc('sales_password_changed');
  if (error) fail(error);
  return data !== false;
}

// ── Staff ───────────────────────────────────────────────────────────────────
/** The signed-in person's staff row, or null when they are not on the sales team. */
export async function fetchMe(userId) {
  const { data, error } = await supabase.from('sales_staff').select('*').eq('user_id', userId).maybeSingle();
  if (error) return null;
  return data && data.active ? data : null;
}
export async function fetchStaff() {
  const { data, error } = await supabase.from('sales_staff').select('*').order('name');
  return error ? [] : data || [];
}
export async function updateStaff(userId, patch) {
  const { error } = await supabase.from('sales_staff').update(patch).eq('user_id', userId);
  if (error) fail(error);
}
// Adding, moving and removing people happen in Admin (founder, 2026-12-07);
// a manager asks Admin for a new person (askPerson below).
export async function resetStaffPassword(userId, password) {
  const { data, error } = await supabase.functions.invoke('sales-staff', { body: { action: 'password', user_id: userId, password } });
  if (error) await fnFail(error);
  if (data?.error) throw new Error(data.error);
}

// ── Leads ───────────────────────────────────────────────────────────────────
const LEAD_COLS = 'id, created_at, updated_at, shop_name, owner_name, phone, business_type, city, area, source, source_detail, stage, heat, won_plan, won_amount, lost_reason, signed_up, next_action_at, next_action, assigned_to, created_by, last_activity_at, call_attempts, won_proof, won_proof_at, verify_status, verified_by, verified_at, verify_note, call_ok_at';

/** Every lead the person may see (the database decides which). */
export async function listLeads() {
  return readAllRowsOrEmpty((c) => supabase.from('sales_leads').select(LEAD_COLS, c ? { count: 'exact' } : undefined),
    { order: [['created_at', true], ['id', true]], key: 'id' });
}
export async function getLead(id) {
  const { data, error } = await supabase.from('sales_leads').select(LEAD_COLS).eq('id', id).maybeSingle();
  if (error) fail(error);
  return data;
}
export async function addLead(lead) {
  const { data, error } = await supabase.from('sales_leads').insert(lead).select(LEAD_COLS).single();
  if (error) {
    if (error.code === '23505') throw new Error('This number is already a lead.');
    fail(error);
  }
  return data;
}
export async function updateLead(id, patch) {
  const { data, error } = await supabase.from('sales_leads').update(patch).eq('id', id).select(LEAD_COLS).maybeSingle();
  if (error) fail(error);
  return data;
}
/** Is this number already a lead? [{ lead_id, shop_name, stage, owner_name, mine }] */
export async function lookupPhone(phone) {
  const { data, error } = await supabase.rpc('sales_phone_lookup', { p_phone: phone });
  return error ? [] : data || [];
}
export async function assignLeads(ids, to) {
  const { data, error } = await supabase.rpc('sales_assign', { p_leads: ids, p_to: to });
  if (error) fail(error);
  return data;
}

// ── Activity ────────────────────────────────────────────────────────────────
export async function listActivities(leadId) {
  const { data, error } = await supabase.from('sales_activities').select('*').eq('lead_id', leadId).order('created_at', { ascending: false }).limit(200);
  return error ? [] : data || [];
}
/** Activity since an instant (today's numbers). */
export async function activitiesSince(iso) {
  return readAllRowsOrEmpty((c) => supabase.from('sales_activities')
    .select('id, lead_id, staff_id, kind, outcome, created_at', c ? { count: 'exact' } : undefined)
    .gte('created_at', iso), { order: [['created_at', true], ['id', true]], key: 'id' });
}
/** One call / visit / note, and the lead moves on, in one step (sales_log). */
export async function logActivity(a) {
  const { data, error } = await supabase.rpc('sales_log', {
    p_lead: a.leadId, p_kind: a.kind, p_outcome: a.outcome ?? null, p_note: a.note ?? null,
    p_stage: a.stage ?? null, p_next_at: a.nextAt ?? null, p_next: a.next ?? null,
    p_lat: a.lat ?? null, p_lng: a.lng ?? null, p_acc: a.acc ?? null, p_photo: a.photo ?? null,
    p_duration: a.duration ?? null, p_lost: a.lost ?? null,
  });
  if (error) fail(error);
  return data;
}

// ── Phone calls (Agentive, through the sales-call function) ─────────────────
const CALL_COLS = 'id, c2c_id, call_id, lead_id, staff_id, activity_id, direction, phone, state, outcome, detail, handled_by, started_at, answered_at, ended_at, talk_sec, has_recording';
/** { on, me }: is calling on, and can I make calls? */
export async function voiceState() {
  const { data, error } = await supabase.rpc('sales_voice_state');
  return error || !data ? { on: false, me: false } : data;
}
async function voice(body) {
  const { data, error } = await supabase.functions.invoke('sales-call', { body });
  if (error) await fnFail(error);
  if (data?.error) { const e = new Error(data.error); e.code = data.code || ''; throw e; }
  return data || {};
}
export async function startVoiceCall(leadId) { return (await voice({ action: 'start', lead_id: leadId, tap: crypto.randomUUID() })).call; }
/** Ask the phone system again (when an event is late). */
export async function checkVoiceCall(callId) { return (await voice({ action: 'check', call_id: callId })).call; }
/** A link that plays a call's recording for 10 minutes: { url, ready }. */
export async function playVoiceCall(callId) { return voice({ action: 'play', call_id: callId }); }
export async function getCall(id) {
  const { data } = await supabase.from('sales_calls').select(CALL_COLS).eq('id', id).maybeSingle();
  return data || null;
}
export async function listLeadCalls(leadId) {
  const { data, error } = await supabase.from('sales_calls').select(CALL_COLS).eq('lead_id', leadId).order('started_at', { ascending: false }).limit(100);
  return error ? [] : data || [];
}
/** Calls since an instant that I may see, newest first, with the lead's name. */
export async function listCalls(iso) {
  const { data, error } = await supabase.from('sales_calls').select(`${CALL_COLS}, sales_leads(shop_name, stage, assigned_to)`).gte('started_at', iso).order('started_at', { ascending: false }).limit(1000);
  if (error) fail(error);
  return data || [];
}
/** Join the result I saved to the phone call it was about. Never blocks the save. */
export async function linkCall(callId, activityId) {
  if (callId && activityId) await supabase.rpc('sales_call_link', { p_call: callId, p_activity: activityId });
}
export async function markCallOk(leadId) {
  const { error } = await supabase.rpc('sales_call_ok', { p_lead: leadId });
  if (error) fail(error);
}
export async function voiceSetup() { return voice({ action: 'setup' }); }
export async function voiceMatch(memberId, userId) { return voice({ action: 'match', member_id: memberId, user_id: userId || '' }); }
export async function voiceCatchUp(days) { return voice({ action: 'catchup', days }); }

// ── Visit photos ────────────────────────────────────────────────────────────
/** Shrink a camera photo to at most 1280 px, JPEG. */
export async function shrinkPhoto(file, max = 1280) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.8));
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** First 16 hex of the photo's SHA-256: the same picture used twice is flagged for the manager. */
async function photoFingerprint(file) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}
export async function uploadVisitPhoto(userId, file) {
  const [blob, print] = await Promise.all([shrinkPhoto(file), photoFingerprint(file)]);
  const path = `${userId}/${istDate()}/${print ? `${print}-` : ''}${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('sales-visits').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) fail(error);
  return path;
}
export async function photoUrl(path) {
  const { data } = await supabase.storage.from('sales-visits').createSignedUrl(path, 3600);
  return data?.signedUrl || '';
}

/**
 * The phone's location: { lat, lng, acc }, or an Error with a plain reason.
 * The browser's own timeout only starts once location is allowed, so a missed
 * permission prompt would wait forever: this gives up after `timeout` ms and
 * says why. A precise fix is tried first, then a quicker rough one.
 */
export function getLocation({ timeout = 20000 } = {}) {
  const once = (high, ms) => new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      (e) => reject(e),
      { enableHighAccuracy: high, timeout: ms, maximumAge: 30000 },
    );
  });
  const reason = (e) => new Error(e?.code === 1
    ? 'Location is blocked for this site. Allow it (the lock or location icon in the address bar, or the phone’s Settings → Location), then press Try again.'
    : 'Location not found. Turn on Location (GPS), step outside if you can, then press Try again.');
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This browser cannot share its location. Use Chrome on your phone.')); return; }
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
    const timer = setTimeout(() => finish(reject, new Error('No answer from the location. If the browser asked to share your location, press Allow. Then press Try again.')), timeout);
    once(true, Math.round(timeout * 0.6))
      .catch((e) => (e?.code === 1 ? Promise.reject(e) : once(false, Math.round(timeout * 0.35))))
      .then((v) => finish(resolve, v), (e) => finish(reject, reason(e)));
  });
}

/** 'granted' | 'denied' | 'prompt' | '' (unknown): to explain before asking. */
export async function locationPermission() {
  try { return (await navigator.permissions?.query({ name: 'geolocation' }))?.state || ''; } catch { return ''; }
}

// ── Attendance ──────────────────────────────────────────────────────────────
export async function touch() { try { await supabase.rpc('sales_touch'); } catch { /* best effort */ } }
export async function startOrEndDay(action, loc) {
  const { error } = await supabase.rpc('sales_day', { p_action: action, p_lat: loc.lat, p_lng: loc.lng, p_acc: loc.acc ?? null });
  if (error) fail(error);
}
/** Start my break ('start', 'lunch' | 'short') or end it ('end'): sales_break. */
export async function breakAction(action, kind = null) {
  const { data, error } = await supabase.rpc('sales_break', { p_action: action, p_kind: kind });
  if (error) sentence(error);
  return data;
}
/**
 * Breaks per person per India day (sales_break_days): how many, minutes of
 * lunch / short breaks, minutes over the allowance, the one open now and when
 * the last ended. A manager gets their people; anyone else only themselves.
 * If the database does not have it yet (part 7 not run), an empty list.
 */
export async function breakDays(from, to) {
  const { data, error } = await supabase.rpc('sales_break_days', { p_from: from, p_to: to });
  if (error) return [];
  return data || [];
}
export async function attendanceBetween(from, to) {
  return readAllRowsOrEmpty((c) => supabase.from('sales_attendance').select('*', c ? { count: 'exact' } : undefined)
    .gte('day', from).lte('day', to), { order: [['day', true], ['staff_id', true]] });
}
/**
 * Work per person per India day (sales_work_days): calls, visits, checks,
 * active and quiet minutes, longest gaps and the day's level. A manager gets
 * everyone; anyone else only themselves. At most 62 days at a time. If the
 * database does not have it yet (part 6 not run), an empty list: attendance
 * then works exactly as before.
 */
export async function workDays(from, to) {
  const { data, error } = await supabase.rpc('sales_work_days', { p_from: from, p_to: to });
  if (error) return [];
  return data || [];
}
// The database's own words, as a sentence ("write why (it is kept)" -> "Write why (it is kept).").
const sentence = (error) => {
  const m = String(error?.message || '').trim();
  if (!m) fail(error);
  throw new Error(`${m[0].toUpperCase()}${m.slice(1)}${/[.!?)]$/.test(m) ? '' : '.'}`);
};
/** A manager marks someone's day by hand, with a reason that is kept (sales_day_set). status null = automatic again. */
export async function setDay(staffId, day, status, note) {
  const { error } = await supabase.rpc('sales_day_set', { p_staff: staffId, p_day: day, p_status: status || null, p_note: note });
  if (error) sentence(error);
}
/** Days changed by hand, newest first (a manager: everyone; others: their own). */
export async function dayChanges(from, to) {
  const { data, error } = await supabase.from('sales_day_changes').select('*').gte('day', from).lte('day', to).order('changed_at', { ascending: false }).limit(500);
  return error ? [] : data || [];
}
export async function listHolidays() {
  const { data, error } = await supabase.from('sales_holidays').select('*').order('day');
  return error ? [] : data || [];
}
export async function addHoliday(day, name) {
  const { error } = await supabase.from('sales_holidays').insert({ day, name });
  if (error) fail(error);
}
export async function removeHoliday(day) {
  const { error } = await supabase.from('sales_holidays').delete().eq('day', day);
  if (error) fail(error);
}
/** Every leave request the person may see (a manager: everyone's), newest first, page by page. */
export async function listLeave() {
  return readAllRowsOrEmpty((c) => supabase.from('sales_leave').select('*', c ? { count: 'exact' } : undefined),
    { order: [['from_day', false], ['id', true]], key: 'id' });
}
/** Ask for leave: full days (from..to) or a half day (half 'first' | 'second'). The database checks it all. */
export async function askLeave(from, to, half, reason) {
  const { data, error } = await supabase.rpc('sales_leave_ask', { p_from: from, p_to: half ? from : to, p_half: half || null, p_reason: reason });
  if (error) sentence(error);
  return data;
}
/** A manager approves, or says no with a reason the person sees. Never their own. */
export async function decideLeave(id, approve, note) {
  const { error } = await supabase.rpc('sales_leave_decide', { p_id: id, p_approve: approve, p_note: note || null });
  if (error) sentence(error);
}
/** Cancel: the person while it waits or before it starts; a manager with a reason. */
export async function cancelLeave(id, note) {
  const { error } = await supabase.rpc('sales_leave_cancel', { p_id: id, p_note: note || null });
  if (error) sentence(error);
}
/** What paid leave needs (utils/leaveBook.js): rules, people, approved leave, holidays, days worked off. Null if not ready. */
export async function leaveBookData(userId = null) {
  const { data, error } = await supabase.rpc('sales_leave_book', { p_user: userId });
  return error ? null : data;
}

// ── Performance ─────────────────────────────────────────────────────────────
/** Counts per caller / field executive for a period (India dates, inclusive). */
export async function fetchScoreboard(from, to) {
  const { data, error } = await supabase.rpc('sales_scoreboard', { p_from: from, p_to: to });
  if (error) fail(error);
  return data || [];
}

// ── Team settings (auto-assign rules, policies, incentive) ─────────────────
export async function fetchSettings() {
  const { data, error } = await supabase.from('sales_settings').select('key, value, updated_at');
  if (error) return {};
  return Object.fromEntries((data || []).map((r) => [r.key, r.value || {}]));
}
export async function saveSetting(key, value) {
  const { error } = await supabase.from('sales_settings').upsert({ key, value }, { onConflict: 'key' });
  if (error) fail(error);
}
/** Ads & leads (or a manager): check a lead. status: verified | spam | duplicate | wrong_number | not_business. */
export async function verifyLead(leadId, status, note, fix) {
  const { error } = await supabase.rpc('sales_verify_lead', { p_lead: leadId, p_status: status, p_note: note || null, p_fix: fix || null });
  if (error) fail(error);
}
/** Manager (or Ads & leads, for leads they checked): give these unassigned leads out by the auto-assign rules. */
export async function autoAssign(ids) {
  const { data, error } = await supabase.rpc('sales_auto_assign', { p_leads: ids });
  if (error) fail(error);
  return data || 0;
}

// ── Import a list ───────────────────────────────────────────────────────────
/** Insert leads in batches; numbers that are already leads are skipped by the database. */
export async function importLeads(rows, onProgress) {
  const ids = [];
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    const { data, error } = await supabase.from('sales_leads')
      .upsert(part, { onConflict: 'phone', ignoreDuplicates: true }).select('id');
    if (error) fail(error);
    ids.push(...(data || []).map((r) => r.id));
    onProgress?.(Math.min(rows.length, i + part.length));
  }
  return ids;
}

// ── Questions for the manager ───────────────────────────────────────────────
export async function listQuestions() {
  const { data, error } = await supabase.from('sales_questions').select('*').order('created_at', { ascending: false }).limit(300);
  return error ? [] : data || [];
}
export async function askQuestion(userId, question) {
  const { error } = await supabase.from('sales_questions').insert({ asked_by: userId, question });
  if (error) fail(error);
}
export async function answerQuestion(id, managerId, answer, inFaq) {
  const { error } = await supabase.from('sales_questions')
    .update({ answer: answer || null, answered_by: answer ? managerId : null, answered_at: answer ? new Date().toISOString() : null, in_faq: !!inFaq })
    .eq('id', id);
  if (error) fail(error);
}
export async function deleteQuestion(id) {
  const { error } = await supabase.from('sales_questions').delete().eq('id', id);
  if (error) fail(error);
}

// ── Field visits (manager checks) ───────────────────────────────────────────
const VISIT_COLS = 'id, lead_id, staff_id, outcome, note, lat, lng, accuracy_m, photo_path, created_at, review, sales_leads(shop_name, city, area)';
/** Visits made between two instants. */
export async function visitsBetween(fromIso, toIso) {
  return readAllRowsOrEmpty((c) => supabase.from('sales_activities').select(VISIT_COLS, c ? { count: 'exact' } : undefined)
    .eq('kind', 'visit').gte('created_at', fromIso).lt('created_at', toIso),
  { order: [['created_at', true], ['id', true]], key: 'id' });
}
/** Every visit to these shops (to compare places). */
export async function visitsForLeads(leadIds) {
  if (!leadIds.length) return [];
  const out = [];
  for (let i = 0; i < leadIds.length; i += 100) {
    const { data } = await supabase.from('sales_activities').select(VISIT_COLS)
      .eq('kind', 'visit').in('lead_id', leadIds.slice(i, i + 100)).order('created_at').limit(1000);
    out.push(...(data || []));
  }
  return out;
}
export async function reviewVisit(id, review) {
  const { error } = await supabase.rpc('sales_review', { p_activity: id, p_review: review });
  if (error) fail(error);
}

/** Save rows as a CSV that Excel opens (UTF-8 with BOM so ₹ and Marathi show). */
export function downloadCsv(name, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── Leads that arrive by themselves (part 3) ────────────────────────────────
export const LEAD_IN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sales-lead-in`;
/** Manager: arrivals since an instant, with when each was first called. */
export async function leadFeed(sinceIso) {
  const { data, error } = await supabase.rpc('sales_lead_feed', { p_since: sinceIso });
  if (error) fail(error);
  return data || [];
}
/** My open leads nobody has called yet (for the new-lead alert). */
export async function myFreshLeads(userId) {
  const { data, error } = await supabase.from('sales_leads').select('id, shop_name, phone, source, created_at, next_action')
    .eq('assigned_to', userId).eq('stage', 'new').is('last_activity_at', null)
    .order('created_at', { ascending: false }).limit(20);
  return error ? null : data || [];
}

// ── Win proof (part 3) ──────────────────────────────────────────────────────
export async function pendingWins() {
  const { data, error } = await supabase.rpc('sales_pending_wins');
  return error ? [] : data || [];
}
export async function reviewWin(leadId, ok) {
  const { error } = await supabase.rpc('sales_win_review', { p_lead: leadId, p_ok: ok });
  if (error) fail(error);
}

// ── Own sign-up link, incentives (part 4) ──────────────────────────────────
export async function myLinkStats() {
  const { data, error } = await supabase.rpc('sales_my_link_stats');
  return error ? null : (data || [])[0] || null;
}
/** My incentives (the database shows a manager everyone's). */
// ── The full profile (founder, 2026-12-03; crm-profile-forward.sql) ────────
/** Private details: a manager reads anyone's, a person their own. null = none yet. */
export async function fetchPrivate(userId) {
  const { data, error } = await supabase.from('sales_staff_private').select('*').eq('user_id', userId).maybeSingle();
  if (error) fail(error);
  return data || null;
}
/** Manager: everyone's private details (for the Team list's "profile filled"). */
export async function fetchAllPrivate() {
  const { data, error } = await supabase.from('sales_staff_private').select('*');
  return error ? [] : data || [];
}
/** Manager: save someone's private details. */
export async function savePrivate(userId, patch) {
  const { error } = await supabase.from('sales_staff_private').upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' });
  if (error) fail(error);
}
/** The person: their own date of birth, address and emergency contact. */
export async function saveMyProfile({ dob, address, emergencyName, emergencyPhone }) {
  const { error } = await supabase.rpc('sales_my_profile_save', {
    p_dob: dob || null, p_address: address || null, p_emergency_name: emergencyName || null, p_emergency_phone: emergencyPhone || null,
  });
  if (error) fail(error);
}
/** Manager: whether each person's salary and bank are set, joining date, employee no. (never amounts). */
export async function teamPayStatus() {
  const { data, error } = await supabase.rpc('sales_team_pay_status');
  return error ? [] : data || [];
}
/** Manager: a document photo (or PDF) into the person's private folder. -> storage path */
export async function uploadDoc(userId, kind, file) {
  const pdf = file.type === 'application/pdf';
  const blob = pdf ? file : await shrinkPhoto(file, 1600);
  const path = `${userId}/${kind}-${crypto.randomUUID()}.${pdf ? 'pdf' : 'jpg'}`;
  const { error } = await supabase.storage.from('sales-docs').upload(path, blob, { contentType: pdf ? 'application/pdf' : 'image/jpeg', upsert: false });
  if (error) fail(error);
  return path;
}
export async function removeDoc(path) {
  if (path) await supabase.storage.from('sales-docs').remove([path]);
}
export async function docUrl(path, seconds = 600) {
  if (!path) return '';
  const { data } = await supabase.storage.from('sales-docs').createSignedUrl(path, seconds);
  return data?.signedUrl || '';
}

// ── Requests to Admin: a new person, an advance, an expense ─────────────────
/** My own requests, newest first. */
export async function myRequests() {
  const { data, error } = await supabase.from('sales_requests').select('*').order('created_at', { ascending: false }).limit(200);
  return error ? [] : data || [];
}
/** Manager: ask Admin for a new person in their department. */
export async function askPerson(p) {
  const { data, error } = await supabase.rpc('sales_request_person', {
    p_name: p.name, p_phone: p.phone, p_email: p.email, p_level: p.level || 'executive', p_department: p.department || null,
    p_reports_to: p.reportsTo || null, p_start: p.start || null, p_why: p.why,
  });
  if (error) sentence(error);
  return data;
}
export async function askAdvance(amount, months, why) {
  const { data, error } = await supabase.rpc('sales_request_advance', { p_amount: amount, p_months: months, p_why: why });
  if (error) sentence(error);
  return data;
}
/** Claim an expense: the bill photo goes into my private folder first. */
export async function claimExpense(userId, { category, amount, day, note, file }) {
  if (!file) throw new Error('Add a photo of the bill.');
  const blob = await shrinkPhoto(file, 1600);
  const path = `${userId}/bill-${crypto.randomUUID()}.jpg`;
  const { error: upErr } = await supabase.storage.from('sales-bills').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (upErr) fail(upErr);
  const { data, error } = await supabase.rpc('sales_request_expense', { p_category: category, p_amount: amount, p_day: day, p_note: note || null, p_bill: path });
  if (error) { await supabase.storage.from('sales-bills').remove([path]); sentence(error); }
  return data;
}
export async function cancelRequest(id) {
  const { error } = await supabase.rpc('sales_request_cancel', { p_id: id });
  if (error) sentence(error);
}
export async function billUrl(path) {
  if (!path) return '';
  const { data } = await supabase.storage.from('sales-bills').createSignedUrl(path, 600);
  return data?.signedUrl || '';
}

// Pay and bank are set in Admin only (founder, 2026-12-07).
/** My own salary, payslips and advances (the database gives only mine). */
export async function myPay() {
  const { data, error } = await supabase.rpc('sales_my_pay');
  if (error) fail(error);
  return data;
}
export async function listIncentives() {
  const { data, error } = await supabase.from('sales_incentives').select('*, sales_leads(shop_name)').order('won_at', { ascending: false }).limit(1000);
  return error ? [] : data || [];
}
// Confirming, cancelling and paying incentives happen in Admin (founder, 2026-12-07).
/** Manager: sign a person off after their exam (or undo it). */
export async function signOff(userId, on) {
  const { error } = await supabase.rpc('sales_signoff', { p_staff: userId, p_on: on });
  if (error) fail(error);
}

// ── Training and the exam ───────────────────────────────────────────────────
export async function trainingDone() {
  const { data, error } = await supabase.from('sales_training').select('staff_id, module, done_at');
  return error ? [] : data || [];
}
export async function markModuleDone(userId, module) {
  const { error } = await supabase.from('sales_training').insert({ staff_id: userId, module });
  if (error && error.code !== '23505') fail(error);
}
export async function examStart() {
  const { data, error } = await supabase.rpc('sales_exam_start');
  if (error) fail(error);
  return data;
}
export async function examSubmit(attemptId, answers) {
  const { data, error } = await supabase.rpc('sales_exam_submit', { p_attempt: attemptId, p_answers: answers });
  if (error) fail(error);
  return data;
}
export async function examAttempts() {
  const { data, error } = await supabase.from('sales_exam_attempts').select('id, staff_id, started_at, score, total, passed, submitted_at').order('started_at', { ascending: false }).limit(300);
  return error ? [] : data || [];
}
// Training v3 (crm-training-v3-forward.sql): a 10-question test per module and
// a 25-question final exam, graded on the server.
/** -> { attempt_id, kind, module, deadline, pass_pct, questions: [{ id, module, lesson, question, options }] } */
export async function quizStart(module) {
  const { data, error } = await supabase.rpc('sales_quiz_start', { p_module: module });
  if (error) fail(error);
  return data;
}
export async function finalStart() {
  const { data, error } = await supabase.rpc('sales_final_start');
  if (error) fail(error);
  return data;
}
/** answers { questionId: optionIndex } -> { score, total, passed, pass_pct, late, by_module, wrong: [...], next_try_at } */
export async function quizSubmit(attemptId, answers) {
  const { data, error } = await supabase.rpc('sales_quiz_submit', { p_attempt: attemptId, p_answers: answers });
  if (error) fail(error);
  return data;
}
/** Test attempts: your own, or everyone's for a manager (staffId narrows it). */
export async function quizAttempts(staffId) {
  let q = supabase.from('sales_quiz_attempts').select('id, staff_id, kind, module, started_at, deadline, score, total, passed, submitted_at').order('started_at', { ascending: false }).limit(1000);
  if (staffId) q = q.eq('staff_id', staffId);
  const { data, error } = await q;
  return error ? [] : data || [];
}

// ── Reports ─────────────────────────────────────────────────────────────────
export async function listReports() {
  const { data, error } = await supabase.from('sales_reports').select('*').order('created_at', { ascending: false }).limit(60);
  return error ? [] : data || [];
}
export async function reportData(from, to) {
  const { data, error } = await supabase.rpc('sales_report_data', { p_from: from, p_to: to });
  if (error) fail(error);
  return data;
}
export async function sendTestReport() {
  const { data, error } = await supabase.functions.invoke('sales-report', { body: { kind: 'test' } });
  if (error) await fnFail(error);
  if (data?.error) throw new Error(data.error);
  return data;
}
