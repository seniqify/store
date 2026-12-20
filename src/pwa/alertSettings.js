// The shop's alert choices (Settings › Notifications), pure so the tests and
// the screens read the same rules as the database (push_alert_on).

/** The shop's alert choices, every field filled (Settings › Notifications). */
export const ALERT_KINDS = Object.freeze([
  { key: 'order', name: 'New order', sub: 'The amount and where it’s going', on: true },
  { key: 'paid', name: 'Payment received', sub: 'Advance, online or payment link', on: true },
  { key: 'confirm', name: 'COD order confirmed', sub: 'The customer tapped Confirm on WhatsApp', on: true },
  { key: 'back', name: 'Parcel coming back', sub: 'The courier is returning it', on: true },
  { key: 'summary', name: 'Daily summary at 9 pm', sub: "Today's sale and what to ship", on: true },
  { key: 'delivered', name: 'Parcel delivered', sub: 'Each delivery', on: false },
  { key: 'review', name: 'New review', sub: 'A customer rated an order', on: false },
  { key: 'stock', name: 'Running out', sub: 'A product has 3 or fewer left', on: false },
]);

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function alertSettings(config) {
  const a = config?.alerts || {};
  const out = {};
  for (const k of ALERT_KINDS) out[k.key] = typeof a[k.key] === 'boolean' ? a[k.key] : k.on;
  const q = a.quiet || {};
  out.quiet = {
    on: q.on === true,
    from: TIME.test(q.from) ? q.from : '22:00',
    to: TIME.test(q.to) ? q.to : '07:00',
  };
  return out;
}
