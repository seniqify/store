// ===========================================================================
//  site-meta  --  tells Meta which website leads became paying shops
//
//  POST  from pg_cron every 15 minutes (x-sweep-secret = the 'site-meta' row of
//  automation_secrets). Asks sales_meta_due() what is new, sends each sale to
//  Meta's Conversions API, and records the result with sales_meta_result().
//
//  What is sent is decided in shared/site-meta.mjs: the sale, its time and
//  amount, and Meta's own click and browser numbers. Never a name or a phone.
//
//  Secret: META_SITE_CAPI_TOKEN, from Events Manager > the PocketLink dataset >
//  Settings > Conversions API > Generate access token. Until it is set, every
//  run answers { off: true } and marks nothing.
//  Deploy with verify_jwt = false (the cron sends no JWT).
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SITE_PIXEL, saleEvent } from '../../../shared/site-meta.mjs';

const GRAPH = `https://graph.facebook.com/${Deno.env.get('META_GRAPH_VERSION') || 'v25.0'}`;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: s } = await db.from('automation_secrets').select('secret').eq('name', 'site-meta').maybeSingle();
  if (!sameSecret(String(s?.secret || ''), req.headers.get('x-sweep-secret') || '')) return json({ error: 'unauthorized' }, 401);

  const token = Deno.env.get('META_SITE_CAPI_TOKEN') || '';
  if (!token) return json({ off: true });

  const { data: due, error } = await db.rpc('sales_meta_due', { p_limit: 20 });
  if (error) { console.error('site-meta due:', error.message); return json({ error: 'Could not read the sales.' }, 500); }

  const out = { sent: 0, failed: 0, skipped: 0 };
  for (const sale of due || []) {
    const event = saleEvent(sale);
    let status = 'skipped', why = 'too old, or no ad number';
    if (event) {
      try {
        const r = await fetch(`${GRAPH}/${SITE_PIXEL}/events`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ data: [event] }), signal: AbortSignal.timeout(15000),
        });
        const j = await r.json().catch(() => ({}));
        status = r.ok && Number(j?.events_received) === 1 ? 'sent' : 'failed';
        why = status === 'sent' ? '' : `${r.status} ${String(j?.error?.message || 'no reason given').slice(0, 200)}`;
      } catch (e) { status = 'failed'; why = (e as Error).name; }
    }
    out[status as keyof typeof out]++;
    const { error: e2 } = await db.rpc('sales_meta_result', { p_activity_id: sale.id, p_lead_id: sale.lead_id, p_status: status, p_error: why || null });
    if (e2) console.error('site-meta result:', e2.message);       // Meta drops the repeat: same event_id
  }
  if (out.failed) console.error('site-meta: not accepted by Meta:', out.failed);
  return json(out);
});
