// wa-runner - called by the database every minute when there is something to do
// (wa_kick in supabase/wa-own-number-forward.sql): campaigns, messages from Meta
// that were not worked through, and a look at numbers and templates.
// The shared secret from automation_secrets ('wa-runner') is the authentication.
import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { runOnce }      from '../../../shared/wa-run.mjs';
import { waDeps, sameSecret } from '../../../shared/wa-deps.mjs';

const env = (k: string) => Deno.env.get(k) ?? '';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
  const { data, error } = await client.from('automation_secrets').select('secret').eq('name', 'wa-runner').maybeSingle();
  if (error) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(data?.secret || ''), req.headers.get('x-sweep-secret') || '')) return json({ error: 'unauthorized' }, 401);
  try { return json(await runOnce(waDeps(client, env))); }
  catch (e) { console.error('wa-runner:', (e as Error)?.message); return json({ error: 'failed' }, 500); }
});
