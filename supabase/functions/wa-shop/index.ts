// wa-shop - what a shop does with its own WhatsApp number from Manage: connect
// it, answer a customer, send a product, a payment link or an order's status,
// make an order in the chat, write templates, start a campaign.
//
// POST { slug, hashed_pin, action, ... }. The PIN is checked first, like every
// other owner function. Everything that is only read comes from the database's
// own PIN-checked functions (supabase/wa-own-number-forward.sql), not from here.
// The rules are in shared/wa-shop.mjs.
import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { shopAction }   from '../../../shared/wa-shop.mjs';
import { waDeps }       from '../../../shared/wa-deps.mjs';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (k: string) => Deno.env.get(k) ?? '';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Unknown request.' });
  try {
    const body = await req.json().catch(() => ({}));
    const slug = String(body?.slug || '').trim();
    const pin = String(body?.hashed_pin || '');
    if (!slug || !pin) return json({ error: 'Please sign in to Manage again.' });

    const deps: any = waDeps(createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')), env);
    if (await deps.rpc('verify_store_pin', { p_slug: slug, p_hashed_pin: pin }) !== true) return json({ error: 'Wrong PIN. Please sign in to Manage again.', reason: 'pin' });
    if (body.action === 'connect' && !(await deps.rpc('wa_open_to', { p_slug: slug }))) return json({ error: 'This is not open for your shop yet.' });
    if (!deps.env.appId || !deps.env.appSecret || !deps.env.tokenKey) return json({ error: 'This is not set up yet. Please tell PocketLink.' });

    // The payment link is made by the function that already makes them, on the
    // shop's own Razorpay account.
    deps.payLink = async (orderId: string) => {
      const r = await fetch(`${env('SUPABASE_URL')}/functions/v1/payments-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${env('SUPABASE_ANON_KEY')}` },
        body: JSON.stringify({ action: 'create', slug, hashed_pin: pin, order_id: orderId }),
      });
      return await r.json().catch(() => ({}));
    };
    return json(await shopAction(deps, slug, body));
  } catch (e) {
    console.error('wa-shop:', (e as Error)?.message);
    return json({ error: 'It did not work. Please try again in a minute.' });
  }
});
