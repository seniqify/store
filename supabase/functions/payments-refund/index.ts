import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// payments-refund — advance payment, part 2 (20 December 2026).
//
// The shop owner refunds the ADVANCE of a CANCELLED order, through the shop's
// own Razorpay (the money goes back to the customer's card / UPI; PocketLink
// never holds it). PIN-checked, like payments-link.
//
// One refund per order. The order row is claimed first (advance_refund_ref set
// to 'pending:<time>' only while it is empty), so a double tap or two devices
// can never refund twice; a refused refund frees the claim again.
//
// Body: { slug, hashed_pin, order_id, amount }  (amount in whole rupees,
// 1 .. the advance paid). → { ok: true, refund_id, amount } | { error }

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const body = await req.json();
    const slug = String(body?.slug || '');
    const hashedPin = String(body?.hashed_pin || '');
    const orderId = String(body?.order_id || '');
    const amount = Math.round(Number(body?.amount) || 0);
    if (!slug || !hashedPin || !UUID.test(orderId)) return json({ error: 'Missing store, PIN or order' });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: pinOk, error: pinErr } = await supabase.rpc('verify_store_pin', { p_slug: slug, p_hashed_pin: hashedPin });
    if (pinErr) return json({ error: 'Could not check your PIN right now. Please try again.' });
    if (pinOk !== true) return json({ error: 'Wrong PIN. Please sign in to Manage again.' });

    const { data: order } = await supabase
      .from('orders')
      .select('id, status, advance_paid, advance_ref, advance_refunded, advance_refund_ref')
      .eq('id', orderId).eq('store_slug', slug).maybeSingle();
    if (!order) return json({ error: 'Order not found' });
    if (String(order.status || '').toLowerCase() !== 'cancelled') return json({ error: 'Cancel the order first, then refund its advance.' });
    const paid = Math.round(Number(order.advance_paid) || 0);
    if (!(paid > 0) || !order.advance_ref) return json({ error: 'This order has no advance paid online.' });
    if (order.advance_refund_ref || Number(order.advance_refunded) > 0) return json({ error: 'This advance is already refunded.' });
    if (!(amount >= 1 && amount <= paid)) return json({ error: `Refund between ₹1 and ₹${paid}.` });

    // Claim: only one refund, ever.
    const pending = `pending:${new Date().toISOString()}`;
    const { data: claimed } = await supabase
      .from('orders').update({ advance_refund_ref: pending })
      .eq('id', order.id).eq('store_slug', slug).is('advance_refund_ref', null)
      .select('id');
    if (!claimed || claimed.length !== 1) return json({ error: 'A refund for this order is already on its way.' });
    const release = () => supabase.from('orders').update({ advance_refund_ref: null })
      .eq('id', order.id).eq('advance_refund_ref', pending);

    const { data: acct } = await supabase.from('store_payment_accounts').select('*').eq('store_slug', slug).maybeSingle();
    let authHeader = '';
    if (acct?.oauth_access_token) authHeader = `Bearer ${acct.oauth_access_token}`;
    else if (acct?.key_id && acct?.key_secret) authHeader = `Basic ${btoa(`${acct.key_id}:${acct.key_secret}`)}`;
    if (!acct || acct.status !== 'connected' || !authHeader) {
      await release();
      return json({ error: 'Your Razorpay is not connected. Refund it from your Razorpay dashboard.' });
    }

    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(order.advance_ref)}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': authHeader },
      body: JSON.stringify({ amount: amount * 100, speed: 'normal', notes: { order_row_id: order.id, kind: 'advance' } }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) {
      await release();
      return json({ error: data?.error?.description || 'Razorpay could not refund it. Try again, or refund from your Razorpay dashboard.' });
    }
    await supabase.from('orders')
      .update({ advance_refunded: amount, advance_refunded_at: new Date().toISOString(), advance_refund_ref: data.id })
      .eq('id', order.id).eq('advance_refund_ref', pending);
    return json({ ok: true, refund_id: data.id, amount });
  } catch (err) {
    return json({ error: (err as Error).message });
  }
});
