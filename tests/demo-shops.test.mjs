// The sample shops (/demo/<name>) are open to everyone: an order there must
// never be saved, sent or paid, and no button may reach a made-up number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import REGISTRY from '../src/businesses/index.js';
import { asDemo } from '../src/businesses/demo.js';
import { shopPath } from '../src/utils/storeUrls.js';
import { SUPPORT_WA } from '../src/utils/support.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('one sample for a shop, a service and a restaurant', () => {
  assert.deepEqual(Object.keys(REGISTRY), ['aanyaboutique', 'glowup', 'swad']);
  assert.deepEqual(Object.values(REGISTRY).map((c) => c.businessType), ['product', 'service', 'restaurant']);
});

test('a sample shop reaches PocketLink only, and can take no money', () => {
  for (const c of Object.values(REGISTRY)) {
    const d = asDemo(c);
    assert.equal(d.demo, true);
    assert.equal(d.slug, null);
    assert.equal(d.whatsappNumber, SUPPORT_WA);
    assert.equal(d.phone.replace(/\D/g, ''), SUPPORT_WA);
    for (const k of ['upi', 'bank', 'gst', 'email']) assert.ok(!d[k], k);
    const text = JSON.stringify(d);
    assert.doesNotMatch(text, /9876543210|98765 43210|9000000000|90000 00000/, c.slug);
  }
});

test('a product or category opened in a sample stays in the sample; real shops are unchanged', () => {
  const d = asDemo(REGISTRY.aanyaboutique);
  assert.equal(shopPath(d), '/demo/aanyaboutique');
  assert.equal(shopPath(d, { productId: 2 }), '/demo/aanyaboutique/p/2');
  assert.equal(shopPath(d, { categoryId: 'saree' }), '/demo/aanyaboutique/c/saree');
  assert.equal(shopPath({ slug: 'myshop' }), '/myshop');
  assert.equal(shopPath({ slug: 'myshop' }, { productId: 2 }), '/myshop/p/2');
  assert.doesNotMatch(read('src/pages/Home.jsx'), /storePath\(/);
  for (const p of ['/demo/:demoSlug', '/demo/:demoSlug/p/:productId', '/demo/:demoSlug/c/:categoryId']) assert.ok(read('src/App.jsx').includes(`path="${p}"`), p);
});

test('checkout stops before saving, messaging or paying', () => {
  const s = read('src/components/form/CustomerDetailsForm.jsx');
  const stop = s.indexOf('if (config.demo) {');
  assert.ok(stop > 0);
  for (const after of ['await saveOrder(', 'await payOnline(', 'await sendOrderNotifications(', 'openOrderOnWhatsApp(sendData']) assert.ok(s.indexOf(after) > stop, after);
  const t = read('src/templates/ServiceTemplate.jsx');
  assert.ok(t.indexOf('if (config.demo)') < t.indexOf('saveLead(form, config);') && t.includes('if (config.demo) { setSent(true); return; }'));
});

test('the bar on top no longer promises a free page', () => {
  const app = read('src/App.jsx');
  assert.doesNotMatch(app, /free page/i);
  assert.match(app, /nothing is charged or sent/);
});
