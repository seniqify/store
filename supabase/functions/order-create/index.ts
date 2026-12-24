// order-create - the price check on orders.
//
// Checkout saves an order itself and then calls this with the order's id. This
// reads the SAVED row and the shop's own settings, works the bill out again
// (shared/order-check.mjs) and writes the answer on the row: price_check
// ('ok' | 'low' | 'unknown' | 'skip') and price_expected. The owner's order card
// shows a note when the two totals differ; payments-create-order asks the same
// question before it takes money.
//
// Nothing from the request is used as a value: only the shop's slug and the
// order's id are read, to look the order up. The answer to the caller is always
// { ok: true }, whatever was found.
//
// Second way in, once a minute from the database (order_check_kick in
// supabase/safe-orders-forward.sql): { sweep: true } with the shared secret
// checks the orders no page asked about.
//
// Deployed with --no-verify-jwt, like the storefront's other endpoints.
import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { checkSavedOrder, CHECK_COLUMNS } from '../../../shared/order-check.mjs';
import { ENGINE_VERSION } from '../../../shared/pricing.mjs';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

const OK      = { ok: true };
const BAD_REQ = { ok: false, error: 'invalid_request' };
const UUID    = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SWEEP_LIMIT = 60;                       // orders a minute, far above real traffic
const SWEEP_WINDOW_MS = 24 * 60 * 60 * 1000;

type Order = Record<string, any>;
type Client = any;

/** Compare two secrets without leaking how much of them matched. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Check one order and keep a line in the log (totals only, no names or items). */
async function check(supabase: Client, order: Order, config?: unknown) {
  const r = await checkSavedOrder(supabase, order, config);
  if (!r || r.saved || r.verdict === 'skip') return;
  const { error } = await supabase.from('order_pricing_shadow').insert({
    store_slug:   order.store_slug,
    order_id:     order.id,
    server_total: r.expected,
    db_total:     Number(order.total),
    delta:        r.expected == null ? null : r.expected - Number(order.total),
    components:   null,
    reasons:      { verdict: r.verdict, reason: r.reason, engine: ENGINE_VERSION },
    line_count:   Array.isArray(order.items) ? order.items.length : 0,
  });
  if (error) console.error('price check log refused:', error.message);
}

async function sweep(supabase: Client) {
  const { data, error } = await supabase.from('orders').select(CHECK_COLUMNS)
    .is('price_check', null).neq('status', 'abandoned')
    .gte('created_at', new Date(Date.now() - SWEEP_WINDOW_MS).toISOString())
    .order('created_at', { ascending: true }).limit(SWEEP_LIMIT);
  if (error) throw new Error(error.message);
  const configs = new Map<string, unknown>();
  for (const order of (data ?? []) as Order[]) {
    if (!configs.has(order.store_slug)) {
      const { data: s, error: e } = await supabase.from('stores').select('config').eq('slug', order.store_slug).maybeSingle();
      if (e) continue;
      configs.set(order.store_slug, s?.config ?? null);
    }
    await check(supabase, order, configs.get(order.store_slug));
  }
  return (data ?? []).length;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const body = await req.json().catch(() => null) as Record<string, any> | null;
    if (!body || typeof body !== 'object') return json(BAD_REQ, 400);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    if (body.sweep === true) {
      const { data: cfg } = await supabase.from('automation_secrets')
        .select('secret').eq('name', 'order-check').maybeSingle();
      if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) {
        return json({ error: 'unauthorized' }, 401);
      }
      return json({ checked: await sweep(supabase) });
    }

    const slug = String(body.slug ?? '');
    const id = String(body.observedOrderId ?? '');
    if (!slug || !UUID.test(id)) return json(BAD_REQ, 400);

    const { data: order } = await supabase.from('orders').select(CHECK_COLUMNS)
      .eq('id', id).eq('store_slug', slug).maybeSingle();
    if (order) await check(supabase, order);
    return json(OK);
  } catch (err) {
    // Never leak an internal message to a public caller.
    console.error('order-create:', (err as Error)?.message);
    return json(BAD_REQ, 400);
  }
});
