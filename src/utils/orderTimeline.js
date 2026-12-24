import { classifyBucket, prettyStatus } from './deliveryStatus.js';

/**
 * Buyer-facing view of where an order has got to.
 *
 * The seller's Delivery board already folds every courier's wording into five
 * buckets (classifyBucket); this reuses that vocabulary so buyer and seller are
 * never looking at different truths about the same parcel.
 *
 * It is a TRACKER (founder, 2026-10-05): the whole journey is shown, the steps
 * still to come in grey, with the current one marked. That is honest now for
 * every order, not just courier ones: a shop delivering itself moves the order
 * from its Orders card -- "Send to delivery boy" makes it Out for delivery, and
 * "Delivered" finishes it -- so no step sits unticked forever.
 */

// Hero tones map to the same colours as BUCKET_META on the seller board.
const TONE = {
  emerald: { bg: 'linear-gradient(160deg,#059669,#047857)' },
  amber:   { bg: 'linear-gradient(160deg,#d97706,#b45309)' },
  indigo:  { bg: 'linear-gradient(160deg,#4f46e5,#4338ca)' },
  blue:    { bg: 'linear-gradient(160deg,#2563eb,#1d4ed8)' },
  red:     { bg: 'linear-gradient(160deg,#dc2626,#b91c1c)' },
  gray:    { bg: 'linear-gradient(160deg,#6b7280,#4b5563)' },
};

export function heroStyle(tone) {
  return { background: (TONE[tone] || TONE.emerald).bg };
}

/**
 * A restaurant's order: cooked, then handed over. `kitchen` is what the kitchen
 * screen says (new, cooking, ready, served); a restaurant that does not use it
 * moves the order from its Orders card, as every shop does.
 */
function foodTimeline(o) {
  const cancelled = o.status === 'cancelled';
  const done      = o.status === 'delivered';
  const pickup    = Boolean(o.takeaway);
  const cod       = String(o.paymentMethod || '').toLowerCase() === 'cod' && !o.paid;
  const out       = !done && !pickup && (o.status === 'dispatched' || o.kitchen === 'served');
  const ready     = !done && !out && ['ready', 'served'].includes(o.kitchen);
  const cooking   = !done && !out && !ready && (o.kitchen === 'cooking' || o.status === 'confirmed');
  const advPaid   = Number(o.advancePaid) > 0;
  const advWaits  = Number(o.advanceDue) > 0 && !advPaid && !o.paid;
  // Left the payment screen: the kitchen does not have this order (dine_kitchen).
  const unpaid    = String(o.paymentMethod || '').toLowerCase() === 'online' && !o.paid && !advPaid && !cooking && !ready && !out;

  const steps = [{ key: 'placed', label: 'Order placed', at: o.placedAt, state: 'done' }];
  if (Number(o.advanceDue) > 0) {
    steps.push({ key: 'confirmed', label: advPaid ? 'Advance paid' : 'Pay the advance', state: advPaid ? 'done' : 'todo' });
  }
  if (!cancelled) {
    const cooked = ready || out || done;
    steps.push({ key: 'cooking', label: 'Cooking', state: cooked ? 'done' : cooking ? 'now' : 'todo' });
    if (pickup) {
      steps.push({ key: 'ready', label: 'Ready at the counter', state: done ? 'done' : ready ? 'now' : 'todo' });
      steps.push({ key: 'delivered', label: 'Picked up', state: done ? 'done' : 'todo' });
    } else {
      steps.push({ key: 'ready', label: 'Ready', state: out || done ? 'done' : ready ? 'now' : 'todo' });
      steps.push({ key: 'ofd', label: 'Out for delivery', state: done ? 'done' : out ? 'now' : 'todo' });
      steps.push({ key: 'delivered', label: 'Delivered', state: done ? 'done' : 'todo' });
    }
  }

  const hero = cancelled ? { tone: 'gray', icon: 'x', title: 'Order cancelled', sub: 'Please contact the restaurant if this looks wrong.' }
    : done ? { tone: 'blue', icon: 'check', title: pickup ? 'Picked up' : 'Delivered', sub: 'Enjoy your meal!' }
    : out ? { tone: 'indigo', icon: 'truck', title: 'Out for delivery', sub: 'Your food is on the way to you.' }
    : ready ? { tone: 'indigo', icon: 'check', title: pickup ? 'Your food is ready' : 'Ready, leaving soon', sub: pickup ? 'Please collect it at the counter.' : 'It goes out for delivery next.' }
    : cooking ? { tone: 'amber', icon: 'box', title: 'Being prepared', sub: 'The kitchen is working on your order.' }
    : advWaits ? { tone: 'emerald', icon: 'check', title: 'Order placed', sub: 'Pay the advance below to book it.' }
    : unpaid ? { tone: 'amber', icon: 'alert', title: 'Payment not received yet', sub: 'If you have paid, this page updates by itself. If not, please order again.' }
    : { tone: 'emerald', icon: 'check', title: 'Order placed', sub: 'The restaurant has your order. Cooking starts soon.' };

  const note = cancelled || done ? null : 'This page updates by itself. Keep it open, or come back from the WhatsApp message.';
  return { hero, steps, note, cod, delivered: done, cancelled, shipped: false, pickup, started: cooking || ready || out || done, unpaid };
}

/**
 * @param {object} o  the `order` object from get_order_by_token
 * @returns {{hero:{tone,icon,title,sub}, steps:Array, note:string|null, cod:boolean}}
 */
export function buildTimeline(o = {}) {
  if (o.food && !o.awb) return foodTimeline(o);
  const shipped   = Boolean(o.awb);
  const bucket    = shipped ? classifyBucket({ shipment_status: o.shipmentStatus }) : null;
  const cancelled = o.status === 'cancelled';
  const delivered = o.status === 'delivered' || bucket === 'delivered';
  const cod       = String(o.paymentMethod || '').toLowerCase() === 'cod' && !o.paid;
  // The shop's own delivery person has it (Orders card: "Send to delivery boy").
  const withRider = !shipped && !delivered && o.status === 'dispatched';
  // The shop is getting it ready: the buyer confirmed, or the shop accepted it.
  // Advance payment: paying the advance is the buyer's confirmation.
  const advWaiting = Number(o.advanceDue) > 0 && !(Number(o.advancePaid) > 0) && !o.paid;
  const advPaid    = Number(o.advancePaid) > 0;
  const accepted  = Boolean(o.confirmedAt) || advPaid || ['confirmed', 'dispatched', 'delivered'].includes(o.status);

  // ── Steps ────────────────────────────────────────────────────────────────
  const steps = [
    { key: 'placed',    label: 'Order placed', at: o.placedAt,    state: 'done' },
    Number(o.advanceDue) > 0
      ? { key: 'confirmed', label: advPaid ? 'Advance paid' : 'Pay the advance', state: advPaid ? 'done' : 'todo' }
      : { key: 'confirmed', label: o.confirmedAt ? 'You confirmed' : 'Confirm your order',
          at: o.confirmedAt, state: o.confirmedAt ? 'done' : 'todo' },
  ];

  if (!shipped && !cancelled) {
    // Not with a courier (yet): the shop moves these from its Orders card.
    steps.push({ key: 'packing', label: 'Packing your order',
                 state: delivered || withRider ? 'done' : accepted ? 'now' : 'todo' });
    steps.push({ key: 'ofd', label: 'Out for delivery',
                 state: delivered ? 'done' : withRider ? 'now' : 'todo' });
    steps.push({ key: 'delivered', label: 'Delivered', state: delivered ? 'done' : 'todo' });
  }

  if (shipped) {
    steps.push({
      key: 'shipped', label: 'Packed & shipped', state: 'done',
      hint: o.courier ? courierName(o.courier) : null,
    });
    if (bucket === 'attention') {
      steps.push({ key: 'issue', label: prettyStatus(o.shipmentStatus) || 'Delivery issue',
                   state: 'issue' });
    } else {
      steps.push({ key: 'transit', label: 'In transit',
                   state: bucket === 'transit' ? 'now'
                        : (bucket === 'ofd' || delivered) ? 'done' : 'todo' });
      steps.push({ key: 'ofd', label: 'Out for delivery',
                   state: bucket === 'ofd' ? 'now' : delivered ? 'done' : 'todo' });
    }
    steps.push({ key: 'delivered', label: 'Delivered', state: delivered ? 'done' : 'todo' });
  }

  // ── Hero ─────────────────────────────────────────────────────────────────
  let hero;
  if (cancelled) {
    hero = { tone: 'gray', icon: 'x', title: 'Order cancelled',
             sub: 'Please contact the shop if this looks wrong.' };
  } else if (delivered) {
    hero = { tone: 'blue', icon: 'box', title: 'Delivered',
             sub: 'Thanks for shopping with us!' };
  } else if (bucket === 'attention') {
    hero = { tone: 'red', icon: 'alert', title: prettyStatus(o.shipmentStatus) || 'Needs attention',
             sub: 'The shop is sorting this out — message them if it’s urgent.' };
  } else if (bucket === 'ofd') {
    hero = { tone: 'indigo', icon: 'pin', title: 'Arriving today',
             sub: 'Your order is out for delivery.' };
  } else if (bucket === 'transit') {
    hero = { tone: 'amber', icon: 'truck', title: 'On the way',
             sub: 'Your order has left the shop.' };
  } else if (shipped) {
    hero = { tone: 'emerald', icon: 'box', title: 'Packed & ready',
             sub: 'Waiting for the courier to pick it up.' };
  } else if (withRider) {
    hero = { tone: 'indigo', icon: 'truck', title: 'Out for delivery',
             sub: 'The shop’s delivery person is on the way to you.' };
  } else if (accepted) {
    hero = { tone: 'emerald', icon: 'box', title: 'Preparing your order',
             sub: 'The shop is packing it. Every step shows up here.' };
  } else {
    hero = { tone: 'emerald', icon: 'check', title: 'Order placed',
             sub: advWaiting ? 'Pay the advance below to book it.' : 'Tap confirm below so the shop can start packing.' };
  }

  // Before it leaves the shop, say when the next step appears.
  const note = (!shipped && !cancelled && !delivered && !withRider)
    ? 'This page updates as soon as the shop sends your order. Keep the WhatsApp message to come back here.'
    : null;

  return { hero, steps, note, cod, delivered, cancelled, shipped };
}

/** Courier slug → the name a customer would recognise. */
export function courierName(slug) {
  const k = String(slug || '').toLowerCase();
  if (k.includes('delhivery')) return 'Delhivery';
  if (k.includes('shadowfax')) return 'Shadowfax';
  if (k.includes('indiapost')) return 'India Post Speed Post';
  return slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : '';
}
