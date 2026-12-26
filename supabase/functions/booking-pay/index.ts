import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { hmacHex, sameText, toPaise, paymentOf, readRequest } from '../../../shared/booking-pay.mjs';

// Pays a BOOKING of a service shop online, on the shop's OWN Razorpay account:
// the advance while the time is being kept, or the bill when the work is done.
// With stay: true it is a hotel stay instead (stay_pay_info and so on), in the
// same steps.
//
//   { action: 'start',  token }                 opens a Razorpay order
//   { action: 'verify', token, payment... }     the customer has just paid
//   { action: 'check',  token }                 the page was closed too early:
//                                               ask Razorpay what happened
//
// The browser sends only the booking's token. What is to be paid, and how much,
// comes from the database (svc_pay_info), and the money is written down by
// svc_paid_online, which takes each payment once and only at the right amount.
// Product shops pay through payments-create-order / payments-verify as before.

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const ask = readRequest(await req.json().catch(() => null));
    if (!ask) return json({ error: 'This booking link is not right.' });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const of = ask.stay ? 'stay' : 'svc';
    const { data: info, error } = await supabase.rpc(`${of}_pay_info`, { p_token: ask.token });
    if (error || !info) return json({ error: 'We could not find this booking.' });

    const { data: acct } = await supabase
      .from('store_payment_accounts')
      .select('status, mode, key_id, key_secret, oauth_access_token')
      .eq('store_slug', info.slug)
      .maybeSingle();
    if (!acct || acct.status !== 'connected') return json({ error: 'This shop does not take online payments right now.' });

    const auth = acct.oauth_access_token
      ? `Bearer ${acct.oauth_access_token}`
      : `Basic ${btoa(`${acct.key_id}:${acct.key_secret}`)}`;
    const razorpay = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`https://api.razorpay.com/v1/${path}`, { ...init, headers: { 'Authorization': auth, 'Content-Type': 'application/json' } });
      return { ok: res.ok, data: await res.json().catch(() => null) };
    };
    /** Write a captured payment down. True when the booking has it. */
    const record = async (rzOrder: unknown, paymentId: string) => {
      const p = paymentOf(rzOrder, info, ask.stay);
      if (!p) return false;
      const { data } = await supabase.rpc(`${of}_paid_online`, { p_id: info.id, p_kind: p.kind, p_amount: p.rupees, p_ref: paymentId });
      return data?.ok === true;
    };
    /** Was this Razorpay order paid? Asks Razorpay itself. */
    const settle = async (rzOrder: { id: string }) => {
      const { ok, data } = await razorpay(`orders/${encodeURIComponent(rzOrder.id)}/payments`);
      const paid = ok && (data?.items ?? []).find((x: { status: string }) => x.status === 'captured');
      return paid ? await record(rzOrder, paid.id) : false;
    };

    if (ask.action === 'verify') {
      if (!acct.key_secret) return json({ verified: false });
      const sig = await hmacHex(acct.key_secret, `${ask.orderId}|${ask.paymentId}`);
      if (!sameText(sig, ask.signature)) return json({ verified: false, error: 'Payment signature mismatch' });
      const { ok, data } = await razorpay(`orders/${encodeURIComponent(ask.orderId)}`);
      if (!ok || !data?.id) return json({ verified: false, error: 'Could not confirm the payment with Razorpay' });
      return json({ verified: await record(data, ask.paymentId) });
    }

    // An order opened earlier is used again, so one bill never has two open
    // payments; and if it was paid meanwhile, that is written down now.
    if (info.rz_order) {
      const { ok, data } = await razorpay(`orders/${encodeURIComponent(info.rz_order)}`);
      if (ok && data?.id) {
        if (Number(data.amount_paid) > 0 || data.status === 'paid') {
          if (await settle(data)) return json({ paid: true });
        }
        if (ask.action === 'start' && data.status !== 'paid' && info.kind && info.rz_kind === info.kind && Number(data.amount) === toPaise(info.amount)) {
          await supabase.rpc(`${of}_pay_started`, { p_id: info.id, p_kind: info.kind, p_order: data.id });
          return json({ order_id: data.id, key_id: acct.key_id, amount: data.amount, currency: data.currency, kind: info.kind });
        }
      }
    }
    if (ask.action === 'check') return json({ paid: false });

    const amount = toPaise(info.amount);
    if (!info.kind || !Number.isInteger(amount) || amount < 100) return json({ error: 'There is nothing to pay on this booking now.' });
    const { data } = await razorpay('orders', {
      method: 'POST',
      body: JSON.stringify({
        amount, currency: 'INR', receipt: `${ask.stay ? 'stay' : 'booking'}_${info.no}`,
        notes: { store_slug: info.slug, booking_id: info.id, booking_no: String(info.no), purpose: `${ask.stay ? 'stay' : 'booking'}_${info.kind}` },
      }),
    });
    if (!data?.id) return json({ error: data?.error?.description ?? 'Could not start the payment. Please try again.' });
    await supabase.rpc(`${of}_pay_started`, { p_id: info.id, p_kind: info.kind, p_order: data.id });
    return json({ order_id: data.id, key_id: acct.key_id, amount: data.amount, currency: data.currency, kind: info.kind });
  } catch (err) {
    console.error('booking-pay:', (err as Error).message);
    return json({ error: 'Something went wrong. Please try again.' });
  }
});
