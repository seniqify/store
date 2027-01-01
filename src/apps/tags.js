import { alsoTell } from '../utils/metaPixel.js';

/**
 * Google Analytics, Google Ads and Microsoft Clarity of the shop itself. They hear
 * the same events as the Meta Pixel (utils/metaPixel.js): a product opened, a cart,
 * an order with its value. Everything goes to this shop's own numbers only.
 *
 * No name, number or address is ever in an event. Clarity hides everything typed,
 * and the order and booking steps carry data-clarity-mask, so they are never recorded.
 */
const add = (src) => { const s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s); };
const begun = new Set();
const gtag = (...a) => window.gtag(...a);

function google(id) {
  if (begun.has(id)) return;
  if (!window.gtag) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function tell() { window.dataLayer.push(arguments); };   // Google reads the arguments object itself
    gtag('js', new Date());
    add(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`);
  }
  begun.add(id); gtag('config', id);
}
function clarity(id) {
  if (window.clarity || begun.has('clarity')) return;
  begun.add('clarity');
  window.clarity = function tell() { (window.clarity.q = window.clarity.q || []).push(arguments); };
  add(`https://www.clarity.ms/tag/${encodeURIComponent(id)}`);
}

const NAMES = { ViewContent: 'view_item', AddToCart: 'add_to_cart', InitiateCheckout: 'begin_checkout', Purchase: 'purchase' };
/** One event of the page in Google's words: what goes to Analytics and to Ads. */
export function googleEvents([ga, ads], event, data = {}, id = '') {
  const value = Number(data.value) || 0; const out = [];
  if (ga && NAMES[event]) out.push([NAMES[event], { send_to: ga.id, currency: 'INR', value, ...(data.content_ids?.length ? { items: data.content_ids.map((x) => ({ item_id: String(x), item_name: data.content_name, price: value })) } : {}), ...(event === 'Purchase' ? { transaction_id: String(id) } : {}) }]);
  if (ads && event === 'Purchase') out.push(['conversion', { send_to: `${ads.id}/${ads.label}`, currency: 'INR', value, transaction_id: String(id) }]);
  return out;
}

let running = 0;
/** Are any of these on this page? Then a page with a secret address opens as a new page, away from them. */
export const tagsRunning = () => running > 0;
export function startTags([ga, ads, cl]) {
  if (!ga && !ads && !cl) return undefined;
  if (ga) google(ga.id);
  if (ads) google(ads.id);
  if (cl) clarity(cl.id);
  running += 1;
  const stop = alsoTell((event, data, id) => googleEvents([ga, ads], event, data, id).forEach(([name, more]) => gtag('event', name, more)));
  return () => { running -= 1; stop(); };
}
