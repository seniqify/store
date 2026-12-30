/**
 * What kind of order is this: a table, a room, a takeaway or a delivery?
 *
 * All four are rows in the same `orders` table, and until 24 December 2026 a
 * restaurant saw them as one list where nearly everything said "COD" (the
 * founder: "there is no difference that people order from Table, Delivery and
 * Takeaway"). PURE, read by Orders, Home, Payments, the statement, the slip
 * and the WhatsApp message, so they all use the same words.
 *
 * `destination` tells them apart. It is written by us, never typed:
 *   dine_bill_order    'Table 5 · Dine-in' | 'Room 101 · Room service'
 *   stay_order         'Room 101 · Hotel stay' | 'Rooms 101, 102 · Hotel stay' (a bill of a hotel guest)
 *   stay_team_do       'Spa · Hotel stay' | 'Activities · Hotel stay' (somebody from outside)
 *   CustomerDetailsForm '🥡 Takeaway' (restaurants) | '🏪 Pickup' (other shops)
 * Anything else is an address. Only the START counts: "Near Pickup Point, MG
 * Road" is an address.
 */
const lower = (v) => String(v ?? '').toLowerCase().trim();
const BILL = /^(table|room) (.+) · (dine-in|room service)$/i;
const STAY = /^(?:(rooms?) (.+)|(spa|activities)) · hotel stay$/i;
const PICKUP = /^[^\p{L}\p{N}]*(takeaway|pickup)\b/iu;

/** The customer collects it: "🥡 Takeaway" (restaurants) or "🏪 Pickup". */
export const isPickup = (o) => PICKUP.test(String(o?.destination || ''));
/** The bill of a hotel guest: nights, food and all ("Room 101 · Hotel stay"). It lives on the front desk, not in Orders. */
export const isStayBill = (o) => STAY.test(String(o?.destination || ''));
/** A table's, a room's or a hotel guest's bill, written when it was paid ("Table 5 · Dine-in"): nothing is sent anywhere. */
export const isTableBill = (o) => BILL.test(String(o?.destination || '')) || isStayBill(o);
/** Where such a bill was paid. */
export const paidWhere = (o) => (isStayBill(o) ? 'at the front desk' : 'at the table');

/** { key, group, label }: 'table' | 'room' | 'stay' | 'takeaway' | 'delivery'. Rooms are in the tables' group. */
export function orderKind(o) {
  const stay = STAY.exec(String(o?.destination || ''));
  // Somebody who does not stay here had a massage or a boat ride, and paid at the desk.
  if (stay && stay[3]) return { key: 'stay', group: 'stay', label: lower(stay[3]) === 'spa' ? 'Spa' : 'Activities' };
  if (stay) return { key: 'stay', group: 'stay', label: `${lower(stay[1]) === 'room' ? 'Room' : 'Rooms'} ${stay[2]}, stay` };
  const bill = BILL.exec(String(o?.destination || ''));
  if (bill) {
    const room = lower(bill[1]) === 'room';
    return { key: room ? 'room' : 'table', group: 'table', label: `${room ? 'Room' : 'Table'} ${bill[2]}` };
  }
  const pickup = PICKUP.exec(String(o?.destination || ''));
  if (pickup) return { key: 'takeaway', group: 'takeaway', label: lower(pickup[1]) === 'pickup' ? 'Pickup' : 'Takeaway' };
  return { key: 'delivery', group: 'delivery', label: 'Delivery' };
}

/** How a table's bill was paid: 'Cash' | 'UPI' | 'Card' | 'Bank' | 'Online' ('' when not known). */
export function tablePaidBy(o) {
  if (['razorpay', 'payment_link'].includes(lower(o?.paid_via))) return 'Online';
  return { cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank', online: 'Online' }[lower(o?.payment_method)] || '';
}

/**
 * The kind chips over a restaurant's list, with how many orders each has.
 * `modes` (restaurantModes) are the ways this restaurant takes orders: one it
 * does not use shows only when it still has orders.
 */
export function kindTabs(rows, modes = ['dinein', 'takeaway', 'delivery']) {
  const n = { table: 0, takeaway: 0, delivery: 0, stay: 0 };
  let rooms = 0;
  for (const o of Array.isArray(rows) ? rows : []) {
    const k = orderKind(o);
    n[k.group] += 1;
    if (k.key === 'room') rooms += 1;
  }
  return [
    { key: 'table', label: rooms ? 'Tables & rooms' : 'Tables', n: n.table, on: modes.includes('dinein') },
    { key: 'takeaway', label: 'Takeaway', n: n.takeaway, on: modes.includes('takeaway') },
    { key: 'delivery', label: 'Delivery', n: n.delivery, on: modes.includes('delivery') },
  ].filter((t) => t.on || t.n > 0).map(({ key, label, n: count }) => ({ key, label, n: count }));
}

/**
 * The tables eating right now, from dine_board: they become an order only when
 * the bill is paid, so without this a table's food is nowhere in Orders.
 */
export function openTables(board) {
  return (Array.isArray(board?.tables) ? board.tables : [])
    .filter((t) => t?.session?.status === 'open')
    .map((t) => {
      const room = t.kind === 'room';
      const dishes = (t.session.rounds || []).filter((r) => r?.status !== 'cancelled')
        .flatMap((r) => (Array.isArray(r.items) ? r.items : [])).reduce((sum, i) => sum + (Number(i?.qty) || 0), 0);
      return {
        id: t.id, key: room ? 'room' : 'table', label: `${room ? 'Room' : 'Table'} ${t.label}`,
        guest: String(t.session.guestName || '').trim(), dishes, total: Number(t.session.total) || 0,
        openedAt: t.session.openedAt || null, billAsked: Boolean(t.billAskedAt),
      };
    })
    .filter((t) => t.dishes > 0);
}
