// The phone system (Agentive voice) and the Sales CRM: what may be called,
// what to say when a call is refused, and how a signed event is checked.
// PURE (Web Crypto only), shared by the edge functions and the CRM screens;
// tests/crm-voice.test.mjs runs it directly.

// Agentive's fair-use rule: only people who contacted us, or agreed to a call.
// No cold calls, even dialled by hand, and no bought or shared lists.
export const CALL_FREELY = Object.freeze(['signup', 'pending_signup', 'facebook', 'instagram', 'google', 'whatsapp', 'website', 'incoming_call']);
export const CALL_IF_ASKED = Object.freeze(['field', 'walk_in', 'referral', 'manual']);

/** May this lead be called through the phone system? 'ok' | 'ask' (tick "they asked us to call" once) | 'no'. */
export function callRule(lead) {
  if (!lead || !/^[6-9][0-9]{9}$/.test(String(lead.phone || ''))) return 'no';
  if (CALL_FREELY.includes(lead.source) || lead.signed_up || lead.stage === 'won') return 'ok';
  if (CALL_IF_ASKED.includes(lead.source)) return lead.call_ok_at ? 'ok' : 'ask';
  return 'no';
}

/** Where a call is, in words: { text, tone: 'wait' | 'live' | 'ok' | 'bad', live }. */
export function callStatus(call) {
  const c = call || {};
  if (c.state === 'ringing_us') return { text: c.direction === 'in' ? 'Ringing the office' : 'Your phone is ringing. Pick up in the Agentive app or panel', tone: 'wait', live: true };
  if (c.state === 'ringing_them') return { text: 'Calling them now', tone: 'wait', live: true };
  if (c.state === 'talking') return { text: 'Talking', tone: 'live', live: true };
  return { text: OUTCOMES[c.outcome] || 'Call ended', tone: c.outcome === 'completed' || c.outcome === 'transferred' ? 'ok' : 'bad', live: false };
}
const OUTCOMES = Object.freeze({
  completed: 'Call finished', transferred: 'Handed to someone else', missed: 'Missed call',
  member_no_answer: 'You did not pick up, so they were not called', member_declined: 'You declined, so they were not called',
  customer_no_answer: 'They did not pick up', customer_busy: 'Their line was busy', customer_rejected: 'They cut the call',
  customer_unreachable: 'Their phone is off or out of range', invalid_number: 'This number does not exist',
  canceled: 'Cancelled before they answered', failed: 'The call could not go through. Try again in a minute',
});

/** The result to tick for the caller after a call they made; null = ask them. */
export function resultFor(call) {
  if (!call || call.state !== 'ended') return null;
  if (['customer_no_answer', 'customer_busy', 'customer_rejected', 'customer_unreachable'].includes(call.outcome)) return 'no_answer';
  if (call.outcome === 'invalid_number') return 'wrong_number';
  return null;
}
/** Did this call reach the other person's phone, so its result is worth saving? */
export const worthSaving = (call) => Boolean(call) && call.state === 'ended'
  && !['member_no_answer', 'member_declined', 'canceled', 'failed'].includes(call.outcome);

/** Why Agentive refused a call, said to the person who tapped Call. */
export function refusalText(code, details = '', retryAfter = 0) {
  const mins = retryAfter > 90 ? ` Try again in ${Math.ceil(retryAfter / 60)} minutes.` : ' Try again in a minute.';
  const T = {
    member_unavailable: 'Your phone is not ready. Open the Agentive app or panel, sign in and set yourself to Available, then tap Call again.',
    member_on_call: 'You are already on a call, or your phone is still ringing.',
    member_not_found: 'You are not in the Agentive team yet. Ask your manager to match you in Settings › Calling.',
    member_cannot_call: 'Your Agentive login cannot make calls yet. Ask your manager to check Team Members in Agentive.',
    member_cooldown: `You missed the last two rings, so calling is paused for you.${mins}`,
    member_limit: `You have reached the number of calls allowed for now.${mins}`,
    number_flood: 'This number was called 3 times just now. Wait 10 minutes before trying them again.',
    concurrency_limit: 'All phone lines are busy with other calls. Try again in a minute.',
    network_busy: 'The phone network is busy. Try again in a minute.',
    rate_limited: 'Too many calls at once. Try again in a minute.',
    insufficient_balance: 'Today’s calling minutes are used up. Ask your manager to top up Agentive.',
    number_blocked: 'This number is on the do-not-call list, so it cannot be called.',
    invalid_number: 'This phone number is not right. Check it on the lead.',
    international_not_supported: 'Only Indian numbers can be called.',
    outbound_blocked: 'Calling is switched off on the Agentive account. Ask your manager.',
    verification_required: 'Agentive has not finished checking the business documents, so calls are blocked. Ask your manager.',
    feature_disabled: 'Click to call is not switched on for the Agentive account. Ask your manager.',
    service_unavailable: 'The phone system is not answering. Try again in a minute, or use your own phone.',
    invalid_credentials: 'The Agentive keys are not accepted. Ask your manager.',
  };
  return T[code] || (details ? `The phone system said: ${String(details).slice(0, 160)}` : 'The call could not start. Try again in a minute.');
}

/** Match Agentive's team to the CRM's by email. [{ member, user_id, how }] how: 'saved' | 'email' | ''. */
export function matchMembers(members, staff) {
  const mail = (v) => String(v || '').trim().toLowerCase();
  const taken = new Set();
  const out = (members || []).map((m) => {
    const s = (staff || []).find((x) => Number(x.voice_member_id) === Number(m.id) && x.voice_member_id != null);
    if (s) taken.add(s.user_id);
    return { member: m, user_id: s?.user_id || '', how: s ? 'saved' : '' };
  });
  for (const r of out) {
    if (r.user_id) continue;
    const s = (staff || []).find((x) => mail(x.email) && mail(x.email) === mail(r.member.email) && !taken.has(x.user_id) && x.voice_member_id == null);
    if (s) { r.user_id = s.user_id; r.how = 'email'; taken.add(s.user_id); }
  }
  return out;
}

const enc = new TextEncoder();
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** X-Agentive-Signature-V2: "t=<unix>,v2=<hex>" over "<t>.<raw body>", at most five minutes old. */
export async function signedByAgentive(secret, header, raw, nowSec = Math.floor(Date.now() / 1000)) {
  if (String(secret || '').length < 32) return false;   // never check against an empty or short secret
  const p = {};
  for (const piece of String(header || '').split(',')) {
    const i = piece.indexOf('=');
    if (i > 0) p[piece.slice(0, i).trim()] = piece.slice(i + 1).trim();
  }
  if (!/^[0-9]{9,12}$/.test(p.t || '') || !/^[0-9a-f]{64}$/.test(p.v2 || '')) return false;
  if (Math.abs(nowSec - Number(p.t)) > 300) return false;
  return sameHex(p.v2, await hmacHex(secret, `${p.t}.${raw}`));
}
/** For tests and the go-live check: a header the receiver accepts. */
export async function signLikeAgentive(secret, raw, t) { return `t=${t},v2=${await hmacHex(secret, `${t}.${raw}`)}`; }

/** People who called and have not been spoken to since: the latest missed call of each, newest first. */
export function missedWaiting(calls) {
  const spoke = new Map(), out = new Map();
  for (const c of calls || []) {
    const t = Date.parse(c.started_at);
    if (c.talk_sec > 0 && t > (spoke.get(c.phone) || 0)) spoke.set(c.phone, t);
  }
  for (const c of [...(calls || [])].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))) {
    if (c.direction !== 'in' || c.outcome !== 'missed' || !c.phone || out.has(c.phone)) continue;
    if ((spoke.get(c.phone) || 0) < Date.parse(c.started_at)) out.set(c.phone, c);
  }
  return [...out.values()];
}
