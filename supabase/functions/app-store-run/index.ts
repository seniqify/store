import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { razorpayAccounts, basicAuth } from '../../../shared/razorpay-accounts.mjs';
import { settle, razorpayPayments } from '../../../shared/app-store-settle.mjs';
import { sendOrder } from '../../../shared/orders-out.mjs';
import { sameSecret } from '../../../shared/wa-deps.mjs';

// app-store-run — the App store's own worker. Called by the database: every five
// minutes (supabase/app-store-2-schedule.sql), and at once when an order has to go
// out ({ only: 'orders' }). Needs the shared x-sweep-secret; deploy it with
// verify_jwt = false.
//
//   1. Paid, but the browser was closed: ask Razorpay about the unpaid orders that
//      are due (app_store_due), and give the shop what it paid for.
//   2. Orders waiting for a shop's Google Sheet or Zapier/Make/Pabbly: send them
//      and write down how it went (a failure is tried again, eight times in all).

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: cfg, error: cfgErr } = await supabase.from('automation_secrets').select('secret').eq('name', 'app-store-run').maybeSingle();
  if (cfgErr) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) return json({ error: 'unauthorized' }, 401);
  const only = (await req.json().catch(() => ({})))?.only;
  const out = { paid: 0, unpaid: 0, sent: 0, again: 0 };

  if (only !== 'orders') {
    const { data: due, error } = await supabase.rpc('app_store_due', { p_limit: 20 });
    if (error) console.error('app-store-run: due', error.message);
    const r = await settle(due ?? [], {
      paymentsOf: razorpayPayments(razorpayAccounts((n: string) => Deno.env.get(n)).all, basicAuth, fetch),
      record: async (p_order_id: string, p_payment_id: string, p_amount_paise: number) => {
        const { error: e } = await supabase.rpc('app_store_paid', { p_order_id, p_payment_id, p_amount_paise });
        if (e) console.error('app-store-run: not recorded', p_order_id, e.message);
        return !e;
      },
    });
    out.paid = r.got.length; out.unpaid = r.waiting;
  }

  const { data: jobs, error: jobErr } = await supabase.rpc('app_store_out_take', { p_limit: 20 });
  if (jobErr) console.error('app-store-run: take', jobErr.message);
  // Five at a time: one slow sheet does not hold up the other shops.
  const list = (jobs ?? []) as Record<string, unknown>[];
  for (let i = 0; i < list.length; i += 5) {
    await Promise.all(list.slice(i, i + 5).map(async (job) => {
      const r = await sendOrder(job, fetch);
      const { error: e } = await supabase.rpc('app_store_out_done', { p_id: job.id, p_ok: r.ok, p_status: r.status });
      if (e) console.error('app-store-run: done', e.message);
      if (r.ok) out.sent += 1; else out.again += 1;
    }));
  }
  return json({ ok: true, ...out });
});
