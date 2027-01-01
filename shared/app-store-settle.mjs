/**
 * App store payments: ask Razorpay, and record what was really paid.
 *
 * Only Razorpay's word counts: a captured payment, of this order, in rupees, of
 * exactly the amount. Used by the App store when the owner is there (app-store)
 * and by the timer when the browser was closed (app-store-run).
 */

/** The captured payment that pays this order, or null. */
export const paidOf = (payments, order) => (payments ?? []).find((p) =>
  p?.status === 'captured' && p?.order_id === order.razorpay_order_id && p?.currency === 'INR'
  && Number(p?.amount) === Number(order.amount_paise)) ?? null;

/**
 * orders: [{ razorpay_order_id, amount_paise, account, item_id }]
 * paymentsOf(orderId, account) -> payments, or null for "ask again later"
 * record(orderId, paymentId, amount) -> true when it is recorded
 */
export async function settle(orders, { paymentsOf, record }) {
  const got = []; let waiting = 0;
  for (const o of orders ?? []) {
    let paid = null;
    try { paid = paidOf(await paymentsOf(o.razorpay_order_id, o.account), o); } catch { /* ask again later */ }
    if (paid && await record(o.razorpay_order_id, String(paid.id), Number(o.amount_paise))) got.push(o.item_id);
    else waiting += 1;
  }
  return { got, waiting };
}

/** Reads an order's payments from the account it was made on. */
export const razorpayPayments = (accounts, basicAuth, fetcher) => async (orderId, name) => {
  const account = accounts.find((a) => a.name === name);
  if (!account) return null;
  const res = await fetcher(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
    headers: { Authorization: basicAuth(account) }, signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const list = await res.json();
  return Array.isArray(list?.items) ? list.items : null;
};
