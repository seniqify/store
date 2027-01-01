/** The product list for Google and Instagram, and Google's proof tag (App store connectors). */
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { productFeed, feedProducts } from '../shared/product-feed.mjs';
import { feed } from '../api/feed.js';

const now = new Date('2027-01-05T06:00:00Z');
const shop = (more = {}) => ({
  businessName: 'Test & Sons', businessType: 'product', plan: 'pro', planExpiresAt: '2027-12-31', categories: [{ id: 'c1', label: 'Shoes' }],
  apps: { 'product-feed': { on: true } },
  products: [
    { id: 'p1', name: 'Runner <light>', price: 900, mrp: 1200, image: 'https://pics.test/a.jpg', images: ['https://pics.test/a.jpg', '/own/b.jpg'], category: 'c1', description: 'Soft & light' },
    { id: 'p2', name: 'Boot', price: 1500, image: '/own/boot.jpg', stock: 0 },
    { id: 'p3', name: 'No price', image: '/own/x.jpg' }, { id: 'p4', name: 'No photo', price: 10 }, { id: 'p5', name: 'Data', price: 10, image: 'data:image/png;base64,AA' },
    { id: 'p6', name: 'Sizes', image: '/own/s.jpg', price: 100, variants: { label: 'Size', options: [{ name: '7', price: 700, stock: 0 }, { name: '8', price: 800, stock: 2 }] } },
  ], ...more,
});
const at = { storeBase: 'https://www.pocketlink.store/test', origin: 'https://www.pocketlink.store', now };
const items = (x) => x.split('<item>').slice(1);

test('one line per product, with the price its page shows first', () => {
  const x = productFeed(shop(), at); const [a, b, c, ...rest] = items(x);
  assert.equal(rest.length, 0);
  assert.match(a, /<g:id>p1<\/g:id><g:title>Runner &lt;light&gt;<\/g:title><g:description>Soft &amp; light</);
  assert.match(a, /<g:link>https:\/\/www\.pocketlink\.store\/test\/p\/p1<\/g:link><g:image_link>https:\/\/pics\.test\/a\.jpg<\/g:image_link><g:additional_image_link>https:\/\/www\.pocketlink\.store\/own\/b\.jpg</);
  assert.match(a, /<g:availability>in_stock<\/g:availability><g:price>1200\.00 INR<\/g:price><g:sale_price>900\.00 INR</);
  assert.match(a, /<g:brand>Test &amp; Sons<\/g:brand><g:identifier_exists>no<\/g:identifier_exists><g:product_type>Shoes</);
  assert.match(b, /<g:availability>out_of_stock<\/g:availability><g:price>1500\.00 INR<\/g:price><g:condition>/);
  assert.match(c, /<g:price>800\.00 INR</);   // size 7 is finished, the page opens on 8
});
test('products that Google would refuse are left out, and counted', () => {
  const { take, left } = feedProducts(shop(), now);
  assert.deepEqual(take.map((t) => t.p.id), ['p1', 'p2', 'p6']); assert.deepEqual(left, { price: 1, photo: 2 });
});
test('a sale is in the list; Meta gets its own words', () => {
  const sale = { id: 's', name: 'Sale', active: true, discountType: 'percent', discountValue: 10, scope: 'all' };
  const x = productFeed(shop({ offers: [sale] }), { ...at, meta: true }); const [a, b] = items(x);
  assert.match(a, /<g:availability>in stock</); assert.match(b, /<g:availability>out of stock</); assert.doesNotMatch(x, /identifier_exists/);
  assert.match(a, /<g:sale_price>810\.00 INR</);
});
test('control characters and half emojis cannot break the list', () => {
  const x = productFeed(shop({ products: [{ id: 'a"b', name: `A\u0000\ud83d B${'😀'.repeat(200)}`, price: 5, image: '/a.jpg' }] }), at);
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(x, /\u0000|\ud83d(?![\udc00-\udfff])/); assert.match(x, /<g:id>a&quot;b</); assert.match(x, /\/p\/a%22b</);
});
test('a shop whose plan is paused shows everything as out of stock', () => {
  const x = productFeed(shop({ planExpiresAt: '2025-01-01' }), { ...at, now: new Date('2027-06-01T00:00:00Z') });
  assert.doesNotMatch(x, />in_stock</);
});

const ask = (path, o = {}) => feed(new Request(`https://www.pocketlink.store${path}`), { env: { VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'k', ...o.env }, now,
  guard: async () => ({ refused: null, merchantHost: Boolean(o.own) }), resolver: { lookupPrimaryHost: async () => o.host || { status: 'ok', host: null } },
  fetchImpl: async () => (o.down ? new Response('x', { status: 500 }) : Response.json(o.rows ?? [{ config: shop(), admin_status: null }])) });
test('the address answers only for a shop that has it', async () => {
  const ok = await ask('/api/feed?slug=test'); assert.equal(ok.status, 200); assert.match(ok.headers.get('content-type'), /application\/xml/); assert.match(await ok.text(), /in_stock/);
  assert.match(await (await ask('/api/feed?slug=test&for=meta')).text(), /in stock/);
  assert.equal((await ask('/api/feed?slug=test', { rows: [] })).status, 404);
  assert.equal((await ask('/api/feed?slug=test', { rows: [{ config: shop({ apps: {} }) }] })).status, 404);
  assert.equal((await ask('/api/feed?slug=test', { rows: [{ config: shop({ apps: { 'product-feed': { on: false } } }) }] })).status, 404);
  assert.equal((await ask('/api/feed?slug=test', { rows: [{ config: shop(), admin_status: 'paused' }] })).status, 404);
  assert.equal((await ask('/api/feed')).status, 404);
});
test('a database that does not answer is "try again", never an empty list', async () => {
  const r = await ask('/api/feed?slug=test', { down: true }); assert.equal(r.status, 503); assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('the addresses in vercel.json come before the product pages', () => {
  const r = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites.map((x) => x.source);
  assert.ok(r.indexOf('/:slug/products.xml') >= 0 && r.indexOf('/:slug/products.xml') < r.indexOf('/:slug'));
  assert.ok(r.indexOf('/:slug/products-meta.xml') < r.indexOf('/:slug'));
});
