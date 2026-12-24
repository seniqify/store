import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { checkSavedOrder, holdsPayment, CHECK_COLUMNS, PRICE_CHANGED } from '../../../shared/order-check.mjs';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Rupees (numeric column) → integer paise. Same function in payments-verify. */
function toPaise(rupees: unknown): number {
  return Math.round(Number(rupees) * 100);
}

// Create a Razorpay order on the STORE's OWN Razorpay account (money settles to
// the merchant, never to PocketLink). Credentials live in the RLS-locked
// store_payment_accounts table — read here with the service role, never exposed
// to the browser. The browser only ever receives the public key_id + order_id.
//
// THE AMOUNT NEVER COMES FROM THE BROWSER. It used to: the request carried
// `amount`, so anyone could open the payment sheet for ₹1 against a ₹5,000
// order. The charge is now read from the saved order row, and that row's id is
// written into the Razorpay order's notes so payments-verify can prove a payment
// belongs to exactly this order and this amount.
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const body = await req.json();
    const slug = body?.slug;
    // Top-level order_row_id; notes.order_row_id is what checkout builds cached
    // before this change still send. Any `amount` in the body is ignored.
    const orderRowId = body?.order_row_id ?? body?.notes?.order_row_id;
    // The buyer's order page (/order/<token>) pays a waiting ADVANCE by its
    // token: it never learns the order's id (advance payment, part 2).
    const confirmToken = typeof body?.confirm_token === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.confirm_token) ? body.confirm_token : '';
    if (!slug || (!orderRowId && !confirmToken)) return json({ error: 'Missing store or order' });

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: order } = await supabase
      .from('orders')
      .select(`${CHECK_COLUMNS}, paid, advance_paid, awb`)
      .eq(orderRowId ? 'id' : 'confirm_token', orderRowId || confirmToken)
      .eq('store_slug', slug)
      .maybeSingle();

    if (!order) return json({ error: 'We could not find this order. Please try again.' });
    if (order.paid === true) return json({ error: 'This order is already paid.' });
    if (order.status === 'cancelled' || order.status === 'abandoned') {
      return json({ error: 'This order can no longer be paid.' });
    }
    // An ADVANCE (pay a part now, the rest on delivery) is a cash-on-delivery
    // order whose advance_due the database set from the shop's own rule
    // (orders_advance_guard). Only that amount is charged, once.
    const method = String(order.payment_method || '').toLowerCase();
    const isAdvance = method === 'cod' && Number(order.advance_due) > 0;
    if (isAdvance && Number(order.advance_paid) > 0) {
      return json({ error: 'The advance for this order is already paid.' });
    }
    if (!isAdvance && method !== 'online') {
      return json({ error: 'This order is not set to be paid online.' });
    }
    if (!orderRowId && (!isAdvance || order.awb)) {
      return json({ error: 'There is nothing to pay on this order now.' });
    }
    const amount = toPaise(isAdvance ? order.advance_due : order.total);
    if (!Number.isInteger(amount) || amount < 100) {   // Razorpay's minimum is ₹1
      return json({ error: 'This order has no amount to pay.' });
    }

    // A price may have changed while the customer had the shop open: check the
    // total against the shop's settings before the payment starts
    // (shared/order-check.mjs). Once the shop has accepted the order, its total
    // stands. If the check itself cannot run just now, the payment goes on and
    // the sweep looks at it later. An advance paid from the order's own page is
    // not held: the shop already has that order, with its note, in front of it.
    if (order.status === 'new') {
      const check = await checkSavedOrder(supabase, order).catch(() => null);
      if (orderRowId && holdsPayment(check, order.total)) return json({ error: PRICE_CHANGED, code: 'price_changed' });
    }

    const { data: acct } = await supabase
      .from('store_payment_accounts')
      .select('*')
      .eq('store_slug', slug)
      .maybeSingle();

    if (!acct || acct.status !== 'connected') {
      return json({ error: 'This store has not connected online payments' });
    }

    // Auth: OAuth access token (Partner flow) is preferred; the key/secret path is
    // the test-mode bridge until Partner approval lands. Either way Razorpay
    // Checkout on the client needs the merchant's public key_id.
    let authHeader: string;
    if (acct.oauth_access_token) {
      authHeader = `Bearer ${acct.oauth_access_token}`;
    } else if (acct.key_id && acct.key_secret) {
      authHeader = `Basic ${btoa(`${acct.key_id}:${acct.key_secret}`)}`;
    } else {
      return json({ error: 'No payment credentials on file for this store' });
    }
    if (!acct.key_id) return json({ error: 'Missing public key_id for checkout' });

    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': authHeader },
      body: JSON.stringify({
        amount,                                   // paise, from the saved order
        currency: 'INR',
        receipt:  String(order.id).slice(0, 40),
        notes:    { store: slug, order_row_id: order.id, ...(isAdvance ? { purpose: 'advance' } : {}) },
      }),
    });
    const data = await res.json();
    if (!data.id) {
      return json({ error: data.error?.description ?? `Razorpay error: ${JSON.stringify(data)}` });
    }

    return json({
      order_id: data.id,
      key_id:   acct.key_id,
      amount:   data.amount,
      currency: data.currency,
      mode:     acct.mode,
      purpose:  isAdvance ? 'advance' : 'order',
      order_row_id: order.id,   // the order page verifies with it
    });
  } catch (err) {
    return json({ error: (err as Error).message });
  }
});
