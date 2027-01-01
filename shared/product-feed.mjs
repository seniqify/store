/**
 * shared/product-feed.mjs - the shop's products as a list that Google Merchant
 * Center and Meta Commerce Manager read by themselves every day (the App store's
 * "Google and Instagram shop list"). PURE: api/feed.js sends it.
 *
 * One line per product, with the price its page shows first: both of them compare
 * the list with the page and refuse a product when the two differ. Drinks of a bar,
 * products without a price and products without a photo are left out.
 */
import { productsToday } from './wa-price.mjs';
import { resolveSelection } from './pricing.mjs';
import { planPaused } from './plan-stage.mjs';
import { openOption, isSoldOut } from '../src/utils/stockCount.js';

// eslint-disable-next-line no-control-regex
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
const xml = (v) => clean(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const line = (v, n) => [...clean(v).replace(/\s+/g, ' ').trim()].slice(0, n).join('');
const money = (n) => `${Number(n).toFixed(2)} INR`;
const photo = (src, origin) => (typeof src !== 'string' ? null : /^https?:\/\//.test(src) ? src : src.startsWith('/') && !src.startsWith('//') ? origin + src : null);

/** The products that can be in the list, and why the others cannot. */
export function feedProducts(config, now = new Date()) {
  const take = []; const left = { price: 0, photo: 0 };
  for (const p of productsToday(config, now)) {
    if (!p?.name) continue;
    const one = resolveSelection(p, openOption(p));
    const price = Number(one.price);
    if (!(price > 0)) { left.price += 1; continue; }
    if (!photo(one.image || p.image, 'x')) { left.photo += 1; continue; }
    take.push({ p, one, price });
  }
  return { take, left };
}

/**
 * The whole list as RSS 2.0.
 *   storeBase  where this shop's pages live (its own domain once it is live)
 *   origin     where our own pictures live
 *   meta       written for Meta, which says "in stock" where Google says "in_stock"
 */
export function productFeed(config, { storeBase, origin, meta = false, now = new Date() }) {
  const shop = line(config.businessName, 70); const closed = planPaused(config, now.getTime());
  const cats = new Map((Array.isArray(config.categories) ? config.categories : []).map((c) => [String(c?.id), c?.label]));
  const has = meta ? ['in stock', 'out of stock'] : ['in_stock', 'out_of_stock'];
  const rows = feedProducts(config, now).take.map(({ p, one, price }) => {
    const mrp = Number(one.mrp); const sale = mrp > price; const kind = cats.get(String(p.category)) || '';
    const main = photo(one.image || p.image, origin);
    const more = [...new Set([p.image, ...(Array.isArray(p.images) ? p.images : [])].map((x) => photo(typeof x === 'string' ? x : x?.url, origin)).filter((x) => x && x !== main))].slice(0, 10);
    return [
      ['g:id', line(p.id, 50)], ['g:title', line(p.name, 150)],
      ['g:description', line(p.description, 5000) || `${line(p.name, 150)} from ${shop}`],
      ['g:link', `${storeBase}/p/${encodeURIComponent(String(p.id))}`],
      ['g:image_link', main], ...more.map((x) => ['g:additional_image_link', x]),
      ['g:availability', has[closed || isSoldOut(p) ? 1 : 0]],
      ['g:price', money(sale ? mrp : price)], ...(sale ? [['g:sale_price', money(price)]] : []),
      ['g:condition', 'new'], ['g:brand', line(p.brand, 70) || shop],
      ...(meta ? [] : [['g:identifier_exists', 'no']]), ...(kind ? [['g:product_type', line(kind, 200)]] : []),
    ].map(([k, v]) => `<${k}>${xml(v)}</${k}>`).join('');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${xml(shop)}</title><link>${xml(storeBase)}</link><description>${xml(`Products of ${shop}`)}</description>\n${rows.map((r) => `<item>${r}</item>`).join('\n')}\n</channel></rss>\n`;
}
