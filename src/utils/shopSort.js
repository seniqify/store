import { bookingMode } from './booking.js';
import { stayOn } from './stay.js';

/**
 * What kind of page a shop has, for the App store: a theme or a widget is made for
 * some of these (fits). The database decides the same way (app_store_sort in
 * supabase/app-store-2-forward.sql).
 *
 *   product         sells products from a cart
 *   restaurant      a menu, without rooms
 *   hotel           rooms to book: hotel, lodge or resort
 *   service         a service shop that takes bookings
 *   service-plain   a service shop that only takes requests
 */
export function shopSort(config) {
  const type = config?.businessType || 'product';
  if (type === 'service') return bookingMode(config) ? 'service' : 'service-plain';
  if (type === 'restaurant') return stayOn(config) ? 'hotel' : 'restaurant';
  return 'product';
}
export const SORTS = Object.freeze(['product', 'restaurant', 'hotel', 'service', 'service-plain']);
