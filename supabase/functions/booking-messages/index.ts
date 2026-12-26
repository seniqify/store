import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { readTemplates, sameSecret } from '../../../shared/booking-messages.mjs';

// booking-messages -- the automatic WhatsApp messages of bookings.
//
// Woken by the database the moment something happens (svc_msg_kick), and every
// 5 minutes by pg_cron (service-messages-schedule.sql) for what was left. Both
// send the shared secret from public.automation_secrets ('booking-messages') as
// x-sweep-secret. verify_jwt is FALSE: the secret is the check.
//
// Every rule lives in SQL (service-messages-forward.sql): what is still true, who
// does not want messages, the Coins, once per event. This function only carries
// each message to Seniqify.
//
// Secrets, one template link each (the link IS the credential: never in code,
// never logged). A message without a template is never taken, so nobody pays:
//   SENIQIFY_BOOKING_CONFIRMED_TEMPLATE_URL  {{1}} name {{2}} shop {{3}} work {{4}} day and time, button booking/<token>
//   SENIQIFY_BOOKING_GOING_TEMPLATE_URL      {{1}} name {{2}} person {{3}} shop {{4}} time, button booking/<token>
//   SENIQIFY_BOOKING_EXTRA_TEMPLATE_URL      {{1}} name {{2}} shop {{3}} extra work {{4}} price, button booking/<token>
//   SENIQIFY_BOOKING_BILL_TEMPLATE_URL       {{1}} name {{2}} shop {{3}} work {{4}} to pay, button booking/<token>
//   SENIQIFY_BOOKING_PRICE_TEMPLATE_URL      {{1}} name {{2}} shop {{3}} work {{4}} price {{5}} good until, button quote/<token>
//   SENIQIFY_BOOKING_DUE_TEMPLATE_URL        {{1}} name {{2}} shop {{3}} service, button <shop>?again=<service>
//   the same with _HI / _MR before _TEMPLATE_URL for Hindi and Marathi
//   SENIQIFY_API_KEY                         optional Bearer, as for every other send.

const MAX_PER_RUN = 120;
const STOP_AFTER_MS = 45_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: cfg, error: cfgErr } = await supabase.from('automation_secrets').select('secret').eq('name', 'booking-messages').maybeSingle();
  if (cfgErr) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) return json({ error: 'unauthorized' }, 401);

  const { urls, have } = readTemplates((name: string) => Deno.env.get(name));
  await supabase.rpc('svc_msg_ready', { p_have: have });
  await supabase.rpc('svc_msg_expire');
  if (!Object.keys(have).length) return json({ skipped: 'not_configured' });
  const { error: fillErr } = await supabase.rpc('svc_due_fill');
  if (fillErr) console.error('booking-messages: reminders', fillErr.message);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = Deno.env.get('SENIQIFY_API_KEY');
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const t0 = Date.now();
  const result = { sent: 0, failed: 0, by_event: {} as Record<string, number> };
  for (let i = 0; i < MAX_PER_RUN && Date.now() - t0 < STOP_AFTER_MS; i += 1) {
    const { data: m, error } = await supabase.rpc('svc_msg_claim', { p_have: have });
    if (error) { console.error('booking-messages: claim', error.message); break; }
    if (!m) break;
    let sent = false;
    let why = '';
    try {
      const r = await fetch(urls[m.event][m.lang], { method: 'POST', headers, body: JSON.stringify({ receiver: m.receiver, values: m.values }), signal: AbortSignal.timeout(15_000) });
      sent = r.ok;
      if (!r.ok) why = `${r.status} ${(await r.text()).slice(0, 160)}`;
    } catch (e) {
      why = String((e as Error)?.message || 'network error').slice(0, 160);
    }
    const { error: finErr } = await supabase.rpc('svc_msg_finish', { p_id: m.id, p_sent: sent, p_error: why || null });
    if (finErr) console.error('booking-messages: could not record', m.id, finErr.message);
    if (sent) { result.sent += 1; result.by_event[m.event] = (result.by_event[m.event] || 0) + 1; }
    else { result.failed += 1; console.error(`booking-messages: refused ${m.event}: ${why}`); }
  }
  return json(result);
});
