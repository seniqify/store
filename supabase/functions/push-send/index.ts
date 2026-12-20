import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendPush }     from '../../../shared/webpush.mjs';

// push-send — app install + order alerts (20 December 2026).
//
// Sends what is waiting in public.push_outbox: shop owners' order alerts and
// customers' order updates, as Web Push (shared/webpush.mjs). Woken by the
// database itself (push_kick, from the triggers on orders and reviews) and by
// pg_cron every minute as a safety net (push-alerts-schedule.sql).
//
// Called only with the shared secret from public.automation_secrets (name
// 'push-send'), sent as x-sweep-secret. verify_jwt is FALSE: the secret is the
// check. Nothing here takes a shop, a PIN or a message from the caller: it only
// sends what the database queued.
//
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (the key pair the browsers
// subscribe with; the public half is also in src/pwa/pushConfig.js),
// VAPID_SUBJECT (https://www.pocketlink.store).
// Free: no Coins, no WhatsApp.

const ROUNDS = 5;        // up to 5 claims of 100 per wake-up
const PARALLEL = 20;     // pushes in flight at once

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Compare two secrets without leaking how much of them matched. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
type Row = { id: number; payload: Record<string, unknown>; subs: Sub[] };

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: cfg, error: cfgErr } = await supabase
    .from('automation_secrets').select('secret').eq('name', 'push-send').maybeSingle();
  if (cfgErr) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) {
    return json({ error: 'unauthorized' }, 401);
  }

  const vapid = {
    publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
    privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
    subject: Deno.env.get('VAPID_SUBJECT') || 'https://www.pocketlink.store',
  };
  if (!vapid.publicKey || !vapid.privateKey) return json({ skipped: 'not_configured' });

  const result = { alerts: 0, pushes: 0, delivered: 0, failed: 0, gone: 0 };
  for (let round = 0; round < ROUNDS; round++) {
    const { data, error } = await supabase.rpc('push_claim', { p_limit: 100 });
    if (error) {
      console.error('push-send: could not claim', error.message);
      return json({ error: 'claim_failed', ...result }, 500);
    }
    const rows = (Array.isArray(data) ? data : []) as Row[];
    if (!rows.length) break;
    result.alerts += rows.length;

    const jobs: { row: number; sub: Sub; payload: Record<string, unknown> }[] = [];
    for (const r of rows) for (const s of r.subs || []) jobs.push({ row: r.id, sub: s, payload: r.payload });
    result.pushes += jobs.length;

    const perRow = new Map<number, { sent: number; failed: number }>(rows.map((r) => [r.id, { sent: 0, failed: 0 }]));
    const perSub: { id: string; status: number; gone: boolean }[] = [];
    for (let i = 0; i < jobs.length; i += PARALLEL) {
      const batch = jobs.slice(i, i + PARALLEL);
      const answers = await Promise.all(batch.map((j) =>
        sendPush(j.sub, j.payload, vapid, { urgency: j.payload?.kind === 'summary' ? 'normal' : 'high' })));
      answers.forEach((a, k) => {
        const j = batch[k];
        const tally = perRow.get(j.row)!;
        if (a.ok) { tally.sent += 1; result.delivered += 1; } else { tally.failed += 1; result.failed += 1; }
        if (a.gone) result.gone += 1;
        if (!a.ok && !a.gone) console.error(`push-send: ${j.sub.id} answered ${a.status} ${a.error}`);
        perSub.push({ id: j.sub.id, status: a.status, gone: a.gone });
      });
    }
    const done = [...perRow.entries()].map(([id, t]) => ({ id, ...t }));
    const { error: finErr } = await supabase.rpc('push_finish', { p_done: done, p_subs: perSub });
    if (finErr) console.error('push-send: could not record results', finErr.message);
  }
  return json(result);
});
