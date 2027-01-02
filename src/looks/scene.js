import { asksPrice, bookingRules, isShown, priceKind, priceText } from '../utils/booking.js';
import { formatINR } from '../utils/currency';
import { applyOffersToProducts } from '../utils/offers';
import { shopPath } from '../utils/storeUrls';
import { shopSort } from '../utils/shopSort.js';
import { stayRules } from '../utils/stay.js';
import { shopOffers } from '../../shared/plan-stage.mjs';
import { categoryLinkId } from '../../api/_categoryLink.js';
import { mix, onColor, readable, shopFacts } from './looks.mjs';

/**
 * What a section, a popup or a widget needs of the page it stands on (kit.js, Here),
 * for every kind of shop: what it sells, and where a tap goes. A kind of room or a
 * service stands where a product stands, with its own words.
 */
/** A shop without a theme: its own colour, and the letters of the site. For what the team made in Studio. */
export function plainLook(config) {
  const given = config?.theme?.primary; const br = /^#[0-9a-f]{6}$/i.test(given || '') ? given : '#15803d'; const other = config?.theme?.accent; const ac = /^#[0-9a-f]{6}$/i.test(other || '') ? other : mix(br, '#ffffff', 0.5); const dark = config?.theme?.mode === 'dark';
  const bg = dark ? '#121614' : '#ffffff', ink = dark ? '#f2f4f3' : '#17201c';
  return { id: 'plain', plan: 'plain', made: true, br, brd: mix(br, '#000000', 0.2), on: onColor(br), ac, onac: onColor(ac), bg, sf: mix(br, bg, dark ? 0.84 : 0.92), ink, brt: readable(br, bg, ink), fh: 'Inter', fb: 'Inter', hs: 1, hw: 800, hc: 'none', r: 18, rb: 12, ratio: '1', hero: { t: 'square' } };
}

const jump = (to) => () => document.querySelector(to)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
export function pageScene(config, look, { go, ...more } = {}) {
  const sort = shopSort(config); const base = { config, look, cart: [], mostLoved: [], facts: [] };
  if (sort === 'hotel') {
    const rules = stayRules(config); const to = jump('.hs-rooms');
    const rooms = rules.types.filter((t) => t.rooms.length).map((t) => ({ id: t.id, name: t.name, price: t.price, image: t.photos[0] || '', description: t.about }));
    return { ...base, photos: true, products: rooms, toProducts: to, category: to, open: to, toWord: 'See the rooms', see: 'See this room', priceOf: (r) => (r.price > 0 ? `${formatINR(r.price)} a night` : ''), stepsTitle: 'How to book', steps: [{ t: 'Choose your dates', s: 'You see at once which rooms are free.' }, { t: 'Take your room', s: 'Your name and your WhatsApp number are enough.' }, { t: 'Come and take your key', s: 'Bring an ID for every adult.' }], ...more };
  }
  if (sort === 'service' || sort === 'service-plain') {
    const rules = bookingRules(config); const to = jump('#services, #products'); const all = (config.products || []).filter((x) => x?.name && isShown(x));
    return { ...base, photos: true, products: all, toProducts: to, category: to, open: to, toWord: 'See our services', see: 'See it', priceOf: (x) => (asksPrice(x, rules.mode) ? 'Price on request' : `${rules.mode === 'quote' && priceKind(x) === 'f' ? 'From ' : ''}${priceText(x)}`), ...more };
  }
  const to = jump('#products'); const open = (p) => go?.(shopPath(config, p), { state: { keep: true } });
  return { ...base, products: applyOffersToProducts(config.products || [], shopOffers(config)), facts: shopFacts(config), toProducts: to, open: (id) => open({ productId: id }),
    category: (id) => { open(id === 'all' ? {} : { categoryId: categoryLinkId((config.categories || []).find((c) => c.id === id)) }); setTimeout(to, 60); }, ...more };
}
