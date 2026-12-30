// Beer and wine (product.bar) are sold at a table or in a room only. Nothing
// outside the hotel may list, price or take them: not Google's copy of the
// shop, not the WhatsApp chat, not an online order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noBar, isBar } from '../shared/bar.mjs';
import { productsToday, priceChatOrder } from '../shared/wa-price.mjs';
import { checkOrder, holdsPayment } from '../shared/order-check.mjs';
import { priceOrder } from '../shared/pricing.mjs';
import { storeSeo, storeBody } from '../api/_seo.js';

const shop = {
  businessName: 'Hotel Test', category: 'Restaurant', city: 'Solapur', businessType: 'restaurant',
  products: [
    { id: 'thali', name: 'Veg thali', price: 180, category: 'meals' },
    { id: 'beer', name: 'Strong beer', price: 280, category: 'drinks', bar: true },
  ],
};
const row = (id, name, price) => ({ status: 'new', total: price, payment_method: 'cod', destination: 'Station Road', items: [{ productId: id, name, qty: 1, price }] });

test('noBar takes out only the bar drinks and leaves the shop itself alone', () => {
  assert.deepEqual(noBar(shop).products.map((p) => p.id), ['thali']);
  assert.equal(shop.products.length, 2);
  const dry = { products: [shop.products[0]] };
  assert.equal(noBar(dry), dry, 'a shop without a bar is the same object');
  assert.equal(noBar(null), null);
  assert.deepEqual(noBar({}), {});
  assert.equal(isBar({ bar: 'yes' }), false);
});

test("Google's copy of the shop has the thali and not the beer", () => {
  const seo = storeSeo(shop, 'test', 'https://example.com');
  const all = JSON.stringify(seo) + storeBody(shop, 'test', 'https://example.com', seo);
  assert.match(all, /Veg thali/); assert.doesNotMatch(all, /beer/i);
});

test('a chat order cannot offer or price it', () => {
  assert.deepEqual(productsToday(shop).map((p) => p.id), ['thali']);
  assert.equal(priceChatOrder(shop, [{ productId: 'beer', qty: 1 }]).ok, false);
  assert.equal(priceChatOrder(shop, [{ productId: 'thali', qty: 1 }]).ok, true);
});

test('an online order for it is flagged, and its payment does not start', () => {
  assert.equal(priceOrder(shop, { lines: [{ productId: 'beer', qty: 1 }] }).ok, false);
  const bad = checkOrder(shop, row('beer', 'Strong beer', 280));
  assert.equal(bad.verdict, 'unknown'); assert.equal(holdsPayment(bad, 280), true);
  assert.equal(checkOrder(shop, row('thali', 'Veg thali', 180)).verdict, 'ok');
});

test('the sitemap, the shared link, the chat assistant and the bot file use the same rule', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('api/sitemap.js'), /!isBar\(p\)/);
  assert.equal(read('api/render.js').match(/noBar\(config\)\.products/g).length, 2);
  assert.match(read('api/ai-chat.js'), /noBar\(await loadStore\(slug\)\)/);
  assert.match(read('src/utils/botKnowledge.js'), /!isBar\(p\)/);
});
