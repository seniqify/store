import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { razorpayAccounts, basicAuth } from '../../../shared/razorpay-accounts.mjs';

// app-store — a shop buys a theme from PocketLink (Manage > App store).
//
// The same way Coins are bought (wallet-topup): the money goes to PocketLink's
// OWN Razorpay account, the price is the one in the database, and only Razorpay's
// word makes an item the shop's.
//
//   action 'create'  { slug, hashedPin, item }
//      PIN check -> settle what this shop may already have paid -> price and
//      rules from app_store_start -> Razorpay order (an unpaid one of the last
//      day is used again: one order can be paid only once).
//      Returns what Checkout needs, or { owned: true }.
//
//   action 'confirm' { slug, hashedPin }
//      PIN check -> for this shop's unpaid orders of the last 7 days, ask
//      RAZORPAY for a captured payment of exactly the amount -> app_store_paid
//      (once; it writes the GST invoice). A browser that closed right after
//      paying is settled the next time the App store opens.

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const WHY: Record<string, string> = {
  type: 'Themes are for shops that sell products.',
  item: 'This theme is not for sale any more.',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const body = await req.json();
    const { action, slug, hashedPin } = body ?? {};
    if (!slug || !hashedPin) return json({ error: 'Missing store or PIN.' }, 400);

    const accounts = razorpayAccounts((n) => Deno.env.get(n));
    const pay = accounts.preferred;
    if (!pay) return json({ error: 'Payments are not set up yet.' }, 500);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // PIN gate through the throttled verifier, before anything else.
    const { data: pinOk, error: pinErr } = await supabase.rpc('verify_store_pin', { p_slug: slug, p_hashed_pin: hashedPin });
    if (pinErr) return json({ error: 'Could not check your PIN right now. Please try again.' });
    if (pinOk !== true) return json({ error: 'Unauthorized.' }, 403);

    // An order's payments, from the account it was made on. null = ask again later.
    async function paymentsOf(orderId: string, accountName: string): Promise<Record<string, unknown>[] | null> {
      const account = accounts.all.find((a) => a.name === accountName);
      if (!account) return null;
      const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
        headers: { Authorization: basicAuth(account) },
      });
      if (!res.ok) return null;
      const list = await res.json();
      return Array.isArray(list?.items) ? list.items : null;
    }

    // Settle this shop's unpaid orders. Returns what became the shop's, and how
    // many are still waiting on Razorpay.
    async function settle() {
      const { data: open, error } = await supabase.from('store_item_orders')
        .select('razorpay_order_id, amount_paise, account, item_id')
        .eq('store_slug', slug).eq('status', 'created')
        .gt('created_at', new Date(Date.now() - 7 * 86400000).toISOString())
        .order('created_at', { ascending: false }).limit(10);
      if (error) throw new Error(`could not read the orders: ${error.message}`);
      const got: string[] = [];
      let waiting = 0;
      for (const o of open ?? []) {
        const paid = (await paymentsOf(o.razorpay_order_id, o.account) ?? []).find((p) =>
          p?.status === 'captured' &&
          p?.order_id === o.razorpay_order_id &&
          p?.currency === 'INR' &&
          Number(p?.amount) === Number(o.amount_paise));
        if (!paid) { waiting += 1; continue; }
        const { error: payErr } = await supabase.rpc('app_store_paid', {
          p_order_id: o.razorpay_order_id, p_payment_id: String(paid.id), p_amount_paise: Number(o.amount_paise),
        });
        if (payErr) { console.error('app-store: not recorded', o.razorpay_order_id, payErr.message); waiting += 1; continue; }
        got.push(o.item_id);
      }
      return { got, waiting };
    }

    if (action === 'confirm') return json(await settle());

    if (action === 'create') {
      const item = String(body.item ?? '');
      const { got } = await settle();
      if (got.includes(item)) return json({ owned: true });

      const { data: start, error: startErr } = await supabase.rpc('app_store_start', { p_slug: slug, p_item: item, p_account: pay.name });
      if (startErr || !start) {
        console.error('app-store: start failed', startErr?.message ?? '');
        return json({ error: 'Could not start the payment. Please try again.' });
      }
      if (start.why === 'owned') return json({ owned: true });
      if (start.why) return json({ error: WHY[start.why] ?? 'This cannot be bought right now.' });

      const amount = Number(start.amount);
      const answer = (orderId: string) => json({ order_id: orderId, key_id: pay.keyId, amount, currency: 'INR', name: start.name });
      if (start.order_id) return answer(start.order_id);

      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: basicAuth(pay) },
        body: JSON.stringify({
          amount,
          currency: 'INR',
          receipt:  `app:${slug}`.slice(0, 40),
          notes:    { purpose: 'app_store', store: slug, item },
        }),
      });
      const order = await res.json();
      if (!order?.id) {
        console.error('app-store: Razorpay order failed', res.status, order?.error?.description ?? '');
        return json({ error: 'Could not start the payment. Please try again.' });
      }
      const { error: insErr } = await supabase.from('store_item_orders').insert({
        store_slug: slug, item_id: item, amount_paise: amount, razorpay_order_id: order.id, account: pay.name,
      });
      if (insErr) {
        console.error('app-store: could not record the order', insErr.message);
        return json({ error: 'Could not start the payment. Please try again.' });
      }
      return answer(order.id);
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (err) {
    console.error('app-store error:', (err as Error).message);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
  }
});
