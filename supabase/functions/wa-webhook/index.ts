// wa-webhook - everything Meta tells us about shops' own WhatsApp numbers:
// messages from customers, messages typed on the shop's phone, old chats,
// ticks, template answers, a number that was disconnected.
//
// GET   Meta checks once that this address is ours (WA_VERIFY_TOKEN).
// POST  signed by Meta with the app secret (X-Hub-Signature-256); anything else
//       is refused. The post is saved first (wa_inbox), answered, and then
//       worked through. If that fails, wa-runner tries again.
//
// Deployed with --no-verify-jwt: the signature is the authentication.
import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { signedByMeta } from '../../../shared/wa-graph.mjs';
import { parseHook }    from '../../../shared/wa-hook.mjs';
import { workHook }     from '../../../shared/wa-run.mjs';
import { waDeps, later, sameSecret } from '../../../shared/wa-deps.mjs';

const env = (k: string) => Deno.env.get(k) ?? '';

serve(async (req: Request) => {
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams;
    const ok = q.get('hub.mode') === 'subscribe' && sameSecret(q.get('hub.verify_token') || '', env('WA_VERIFY_TOKEN'));
    return new Response(ok ? q.get('hub.challenge') || '' : 'no', { status: ok ? 200 : 403 });
  }
  if (req.method !== 'POST') return new Response('no', { status: 405 });

  const raw = await req.text();
  if (!await signedByMeta(raw, req.headers.get('x-hub-signature-256'), env('WA_APP_SECRET'))) return new Response('no', { status: 401 });

  let body: any;
  try { body = parseHook(raw); } catch { return new Response('ok'); }
  try {
    const deps = waDeps(createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')), env);
    const id = await deps.rpc('wa_inbox_put', { p_body: body });
    later(workHook(deps, id, body));
    return new Response('ok');
  } catch (e) {
    // Not saved: Meta sends it again later.
    console.error('wa-webhook: not saved', (e as Error)?.message);
    return new Response('later', { status: 500 });
  }
});
