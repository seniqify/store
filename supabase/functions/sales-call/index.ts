// ===========================================================================
//  sales-call  --  phone calls from the Sales CRM, through Agentive
//
//    start     { lead_id, tap }   ring the signed-in person, then the lead.
//                                 The lead is read as that person, so nobody
//                                 can call a lead they cannot see, and the
//                                 number always comes from the lead.
//    check     { call_id }        read a live call again (if an event is late)
//    play      { call_id }        a link that plays its recording for 10 minutes
//  For a manager of every department (CRM Settings › Calling):
//    setup     {}                 the Agentive account and its team
//    match     { member_id, user_id | '' }
//    catchup   { days }           read recent calls again (1 to 14 days)
//
//  The Agentive keys live only here: AGENTIVE_KEY, AGENTIVE_SECRET.
//  Deploy with verify_jwt = true.
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { callRule, refusalText } from '../../../shared/agentive.mjs';

const API = 'https://api.agentive.co.in/api/public/v1';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Answer = { ok: boolean; status: number; body: Record<string, any> };
async function agentive(path: string, opt: { method?: string; body?: unknown; key?: string } = {}): Promise<Answer> {
  const headers: Record<string, string> = { 'x-api-key': Deno.env.get('AGENTIVE_KEY')!, 'x-api-secret': Deno.env.get('AGENTIVE_SECRET')! };
  if (opt.body) headers['Content-Type'] = 'application/json';
  if (opt.key) headers['Idempotency-Key'] = opt.key;
  try {
    const r = await fetch(API + path, { method: opt.method || 'GET', headers, body: opt.body ? JSON.stringify(opt.body) : undefined, redirect: 'error', signal: AbortSignal.timeout(12000) });
    let body: Record<string, any> = {};
    try { body = await r.json(); } catch { /* not JSON */ }
    return { ok: r.ok && body.status !== 'error', status: r.status, body };
  } catch (e) {
    console.error('sales-call: agentive', path.split('?')[0], (e as Error).name);
    return { ok: false, status: 0, body: { error_code: 'service_unavailable' } };
  }
}
const refused = (a: Answer) => json({ error: refusalText(a.body.error_code, a.body.details, Number(a.body.retry_after_sec) || 0), code: a.body.error_code || 'failed' });

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who?.user) return json({ error: 'Please sign in again.' }, 401);
  const uid = who.user.id;
  const { data: me } = await admin.from('sales_staff').select('user_id, name, role, department, active, deleted_at, voice_member_id').eq('user_id', uid).maybeSingle();
  if (!me || !me.active || me.deleted_at) return json({ error: 'You are not on the sales team.' }, 403);

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  if (!Deno.env.get('AGENTIVE_KEY') || !Deno.env.get('AGENTIVE_SECRET')) return json({ error: 'The phone system is not connected yet.' });

  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const CALL = 'id, c2c_id, call_id, lead_id, staff_id, direction, phone, state, outcome, detail, handled_by, started_at, answered_at, ended_at, talk_sec, has_recording, activity_id';
  const event = (data: unknown) => admin.rpc('sales_call_event', { p_event: '', p_kind: 'read', p_data: data });

  try {
    // ── Call a lead ────────────────────────────────────────────────────────
    if (body.action === 'start') {
      if (!UUID.test(String(body.lead_id || ''))) return json({ error: 'Bad request' }, 400);
      const { data: set } = await admin.from('sales_settings').select('value').eq('key', 'voice').maybeSingle();
      if (set?.value?.on !== true) return json({ error: 'Calling from the CRM is switched off.', code: 'off' });
      if (!me.voice_member_id) return json({ error: refusalText('member_not_found'), code: 'member_not_found' });
      const { data: lead } = await asUser.from('sales_leads').select('id, shop_name, owner_name, phone, source, stage, signed_up, call_ok_at').eq('id', body.lead_id).maybeSingle();
      if (!lead) return json({ error: 'This lead is not yours any more. Go back to your list.' });
      const rule = callRule(lead);
      if (rule !== 'ok') {
        return json({ code: rule, error: rule === 'ask' ? 'First tick that they asked us to call. Agentive does not allow cold calls.' : 'This lead came from a list, and Agentive does not allow cold calls. Use your own phone for this one.' });
      }
      const tap = String(body.tap || '').replace(/[^0-9a-zA-Z-]/g, '').slice(0, 60) || crypto.randomUUID();
      const a = await agentive('/click-to-call', {
        method: 'POST', key: `crm-${uid.slice(0, 8)}-${tap}`,
        body: { member_id: Number(me.voice_member_id), to: lead.phone, customer_name: String(lead.owner_name || lead.shop_name || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 60) || undefined, reference_id: `lead-${lead.id}` },
      });
      if (!a.ok) { console.error('sales-call: start refused', a.status, a.body.error_code); return refused(a); }
      const c2c = String(a.body.unique_id || a.body.click_to_call?.id || '');
      if (!c2c) return json({ error: refusalText('') });
      // Agentive's first event can be here before this line: keep whichever row exists.
      await admin.from('sales_calls').upsert({ c2c_id: c2c, lead_id: lead.id, staff_id: uid, direction: 'out', phone: lead.phone, handled_by: me.name?.slice(0, 80) }, { onConflict: 'c2c_id', ignoreDuplicates: true });
      const { data: call } = await admin.from('sales_calls').select(CALL).eq('c2c_id', c2c).maybeSingle();
      return json({ ok: true, call });
    }

    // ── One call again / its recording (only a call this person can see) ────
    if (body.action === 'check' || body.action === 'play') {
      if (!UUID.test(String(body.call_id || ''))) return json({ error: 'Bad request' }, 400);
      const { data: call } = await asUser.from('sales_calls').select(CALL).eq('id', body.call_id).maybeSingle();
      if (!call) return json({ error: 'Call not found.' });
      if (body.action === 'check') {
        if (call.state === 'ended' || !call.c2c_id) return json({ ok: true, call });
        const a = await agentive(`/click-to-call/${encodeURIComponent(call.c2c_id)}`);
        const obj = a.body.click_to_call || a.body.data;
        if (!a.ok || !obj) return json({ ok: true, call });
        await event({ ...obj, object: 'click_to_call' });
        const { data: now } = await admin.from('sales_calls').select(CALL).eq('id', call.id).maybeSingle();
        return json({ ok: true, call: now || call });
      }
      const id = call.call_id || call.c2c_id;
      if (!id) return json({ error: 'There is no recording for this call.' });
      const a = await agentive(`/calls/${encodeURIComponent(id)}/recording-link`, { method: 'POST', body: { format: 'mp3', expires_in_sec: 600 } });
      if (!a.ok) {
        const c = a.body.error_code;
        return json({ error: c === 'recording_expired' ? 'This recording is too old. Agentive has deleted it.' : c === 'not_found' ? 'There is no recording for this call yet.' : 'The recording could not be opened. Try again in a minute.' });
      }
      return json({ ok: true, url: a.body.data?.url, ready: a.body.data?.ready !== false });
    }

    // ── Settings › Calling ──────────────────────────────────────────────────
    if (['setup', 'match', 'catchup'].includes(body.action)) {
      if (me.role !== 'manager' || me.department) return json({ error: 'Only a manager of every department can change Calling.' }, 403);

      if (body.action === 'setup') {
        const [acc, mem] = await Promise.all([agentive('/account'), agentive('/members?per_page=100')]);
        if (!acc.ok) return refused(acc);
        const members = (mem.body.data || []).map((m: any) => ({ id: m.id, name: m.name, email: m.email, can_call: m.can_click_to_call === true, why_not: m.unavailable_reason || null, ready: m.ringable_now === true, number: m.numbers?.find((n: any) => n.default)?.number || m.numbers?.[0]?.number || '' }));
        return json({ ok: true, click_to_call: acc.body.data?.products?.click_to_call === true, lines: acc.body.data?.lines ?? null, members, webhook: Boolean(Deno.env.get('AGENTIVE_WEBHOOK_SECRET')) });
      }

      if (body.action === 'match') {
        const id = Number(body.member_id);
        if (!Number.isInteger(id) || id <= 0 || (body.user_id && !UUID.test(String(body.user_id)))) return json({ error: 'Bad request' }, 400);
        const { error: e1 } = await admin.from('sales_staff').update({ voice_member_id: null }).eq('voice_member_id', id);
        if (e1) throw new Error(e1.message);
        if (body.user_id) {
          const { data: done, error: e2 } = await admin.from('sales_staff').update({ voice_member_id: id }).eq('user_id', body.user_id).is('deleted_at', null).select('user_id');
          if (e2) throw new Error(e2.message);
          if (!done?.length) return json({ error: 'That person is not in the CRM any more.' });
        }
        return json({ ok: true });
      }

      // catchup: calls that ended while nothing was listening, oldest first.
      const days = Math.min(14, Math.max(1, Number(body.days) || 1));
      const since = Date.now() - days * 86400000;
      const rows: any[] = [];
      for (let page = 1; page <= 10; page++) {
        const a = await agentive(`/calls?per_page=100&page=${page}`);
        if (!a.ok) return refused(a);
        const part = a.body.data || [];
        rows.push(...part.filter((c: any) => Date.parse(c.created_at_utc || c.started_at || '') >= since));
        if (page >= (a.body.pagination?.total_pages || 1) || !part.length || Date.parse(part.at(-1)?.created_at_utc || '') < since) break;
      }
      let leads = 0, calls = 0;
      for (const c of rows.reverse()) {
        const { data: r, error } = await event({ ...c, object: 'call' });
        if (error) { console.error('sales-call: catchup', error.message); continue; }
        if (r?.result === 'ok') calls++;
        if (r?.new_lead) leads++;
      }
      return json({ ok: true, calls, leads });
    }
    return json({ error: 'Bad request' }, 400);
  } catch (e) {
    console.error('sales-call:', body.action, (e as Error).message);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
