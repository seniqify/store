// ===========================================================================
//  agentive-webhook  --  phone call events into the Sales CRM
//
//  Agentive posts every call the team makes or takes. Each request is checked
//  against AGENTIVE_WEBHOOK_SECRET (X-Agentive-Signature-V2, five minutes),
//  then handed to public.sales_call_event(), which keeps the call, makes a
//  lead of an unknown caller and skips repeats.
//
//  A 2xx means "kept"; anything else and Agentive tries again for 20 hours.
//  Public by design (the signature is the lock): deploy with verify_jwt = false.
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { signedByAgentive } from '../../../shared/agentive.mjs';

const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  if (req.method !== 'POST') return say({ error: 'Method not allowed' }, 405);
  const secret = Deno.env.get('AGENTIVE_WEBHOOK_SECRET') || '';
  if (secret.length < 32) { console.error('agentive-webhook: AGENTIVE_WEBHOOK_SECRET is not set'); return say({ error: 'Not set up' }, 503); }

  const raw = await req.text();
  if (raw.length > 400_000) return say({ error: 'Too large' }, 413);
  if (!(await signedByAgentive(secret, req.headers.get('x-agentive-signature-v2'), raw))) return say({ error: 'Bad signature' }, 401);

  let evt: Record<string, any>;
  try { evt = JSON.parse(raw); } catch { return say({ error: 'Bad JSON' }, 400); }
  // "Send test event" on the Agentive page: proves the link works, changes nothing.
  if (evt?.data?.test) return say({ ok: true, test: true });
  if (!evt?.data || typeof evt.data !== 'object') return say({ ok: true, ignored: true });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('sales_call_event', { p_event: String(evt.id || ''), p_kind: String(evt.type || ''), p_data: evt.data });
  if (error) {
    console.error('agentive-webhook:', evt.type, evt.id, error.message);
    return say({ error: 'Try again' }, 500);
  }
  return say({ ok: true, result: data?.result || 'ok' });
});
