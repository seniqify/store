import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';
import { loadRazorpayScript } from './onlinePayment';

/**
 * The App store in Manage: the network side. Prices, what a shop owns, which theme it
 * wears and how its widgets and connectors are set are the database's
 * (supabase/app-store-forward.sql, app-store-2-forward.sql); the money is settled by
 * the app-store edge function, which asks Razorpay itself.
 */

const plain = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
/**
 * { ok: true, items: [{ id, kind, name, price, on_sale, bought, paid }], waiting, look, apps, out }
 * or { ok: false }. Prices are in paise, GST inside. `out` is how the two order
 * connectors are doing, with the shop's own secret address: never in the page's config.
 */
export async function fetchAppStore(slug, pin) {
  try {
    const { data, error } = await supabase.rpc('app_store', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
    if (error || !Array.isArray(data?.items)) return { ok: false };
    return { ok: true, items: data.items, waiting: Number(data.waiting) || 0, look: data.look || null, apps: plain(data.apps), out: plain(data.out) };
  } catch {
    return { ok: false };
  }
}

/** Ask the server to check this shop's unpaid orders with Razorpay. Returns
 *  { got: [item ids], waiting }; on any failure nothing is lost, the next call asks again. */
export async function settleAppStore(slug, pin) {
  try {
    const { data } = await supabase.functions.invoke('app-store', { body: { action: 'confirm', slug, hashedPin: await hashPin(pin) } });
    return { got: Array.isArray(data?.got) ? data.got : [], waiting: Number(data?.waiting) || 0 };
  } catch {
    return { got: [], waiting: 0 };
  }
}

/**
 * Buy one thing: the server makes the Razorpay order at ITS price, Checkout takes the
 * money, the server asks Razorpay and hands it over. Resolves
 *   { paid: true, got: true }    it is the shop's
 *   { paid: true, got: false }   paid, Razorpay has not confirmed it yet
 *   { paid: false }              the payment screen was closed
 * Throws with a message to show when the payment cannot start or fails.
 */
export async function buyItem({ slug, pin, item, name, phone = '', themeColor = '#0d9488' }) {
  const loaded = await loadRazorpayScript();
  if (!loaded) throw new Error('Could not load the payment screen. Check your connection.');
  const { data: order } = await supabase.functions.invoke('app-store', { body: { action: 'create', slug, hashedPin: await hashPin(pin), item } });
  if (order?.owned) return { paid: true, got: true };
  if (order?.error || !order?.order_id) throw new Error(order?.error || 'Could not start the payment. Please try again.');

  return await new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key:         order.key_id,
      order_id:    order.order_id,
      amount:      order.amount,
      currency:    order.currency || 'INR',
      name:        'PocketLink',
      description: name,
      prefill:     { contact: String(phone || '').replace(/\D/g, '').slice(-10) },
      notes:       { purpose: 'app_store', store: slug, item },
      theme:       { color: themeColor },
      modal:       { ondismiss: () => resolve({ paid: false }) },
      handler: async () => {
        const r = await settleAppStore(slug, pin);
        resolve({ paid: true, got: r.got.includes(item) });
      },
    });
    rzp.on('payment.failed', (resp) => reject(new Error(resp?.error?.description || 'The payment did not go through. Please try again.')));
    rzp.open();
  });
}

const WHY = {
  buy:  'Buy it first, then you can use it.',
  type: 'This one is not made for your kind of shop.',
  big:  'That is too much text. Please make it shorter.',
  id:   'This number is not complete. Copy it again and paste it here.',
  url:  'This address is not right. Copy it again and paste it here.',
  shop: 'Could not find your shop. Please open the dashboard again.',
};

/** Wear a theme the shop owns ({ id, title, photo, color }), or null for the simple
 *  look every shop has. Returns what the shop wears now. Throws with a message to show. */
export async function wearLook(slug, pin, look) {
  const { data, error } = await supabase.rpc('app_store_look', { p_slug: slug, p_hashed_pin: await hashPin(pin), p_look: look });
  if (error || !data?.ok) throw new Error(WHY[data?.why] || 'Could not change your shop right now. Please try again.');
  return data.look || null;
}

/** Put a widget or a connector to work with these settings, or switch it off (null; the
 *  settings are kept). Returns every app's settings as they are now. Throws with a message to show. */
export async function setApp(slug, pin, item, set) {
  const { data, error } = await supabase.rpc('app_store_app', { p_slug: slug, p_hashed_pin: await hashPin(pin), p_item: item, p_set: set });
  if (error || !data?.ok) throw new Error(WHY[data?.why] || 'Could not save this right now. Please try again.');
  return plain(data.apps);
}

/** Send a made-up order to the shop's own sheet or tool. Throws with a message to show. */
export async function testOut(slug, pin, item) {
  const { data, error } = await supabase.rpc('app_store_out_test', { p_slug: slug, p_hashed_pin: await hashPin(pin), p_item: item });
  if (error || !data?.ok) throw new Error(data?.why === 'wait' ? 'A test is on its way already. Wait a minute.' : 'Could not send the test right now. Please try again.');
}
