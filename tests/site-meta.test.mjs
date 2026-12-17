// Telling Meta that a website lead became a paying shop: what may be sent, and
// that nothing personal ever is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE_PIXEL, adIds, saleEvent } from '../shared/site-meta.mjs';
import { SITE_TAGS } from '../src/config/siteTags.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FBC = 'fb.1.1765880000000.IwAR0abcDEF_123-xyz', FBP = 'fb.1.1765880000000.1234567890';
const NOW = Date.parse('2026-12-16T12:00:00Z');
const sale = (o = {}) => ({ id: '7f0c6f0e-1111-4222-8333-444455556666', lead_id: 'x', paid_at: '2026-12-16T10:00:00Z', amount: 7499, fbc: FBC, fbp: FBP, ua: 'Mozilla/5.0', ...o });

test('the website and the server speak about the same Meta dataset', () => {
  assert.equal(SITE_PIXEL, SITE_TAGS.metaPixel);
});

test('only Meta’s own numbers are kept from a form; anything else is dropped', () => {
  assert.deepEqual(adIds({ fbc: FBC, fbp: FBP }, 'Mozilla/5.0 (Linux)'), { fbc: FBC, fbp: FBP, ua: 'Mozilla/5.0 (Linux)' });
  assert.deepEqual(adIds({ fbp: FBP }), { fbp: FBP });
  for (const bad of [null, {}, { fbc: '' }, { fbc: 'x' }, { fbc: '9876543210' }, { fbc: 'fb.1.1765880000000.<script>' }, { fbc: `fb.1.1765880000000.${'a'.repeat(500)}` }, { fbc: 12 }, { fbc: { a: 1 } }]) assert.equal(adIds(bad, 'UA'), null, JSON.stringify(bad));
  assert.ok(adIds({ fbc: FBC }, 'x'.repeat(5000)).ua.length <= 300);
});

test('a sale becomes one Purchase, with the amount and Meta’s numbers', () => {
  assert.deepEqual(saleEvent(sale(), NOW), {
    event_name: 'Purchase', event_time: Date.parse('2026-12-16T10:00:00Z') / 1000, event_id: 'pl-sale-7f0c6f0e-1111-4222-8333-444455556666',
    action_source: 'website', event_source_url: 'https://www.pocketlink.store/checkout',
    user_data: { fbc: FBC, fbp: FBP, client_user_agent: 'Mozilla/5.0' },
    custom_data: { value: 7499, currency: 'INR', content_name: 'PocketLink plan' },
  });
  assert.equal('custom_data' in saleEvent(sale({ amount: null }), NOW), false);
});

test('not sent: no ad number, older than Meta accepts, or a date that makes no sense', () => {
  assert.equal(saleEvent(sale({ fbc: null, fbp: null }), NOW), null);
  assert.equal(saleEvent(sale({ paid_at: '2026-12-09T11:00:00Z' }), NOW), null);
  assert.equal(saleEvent(sale({ paid_at: 'soon' }), NOW), null);
  assert.equal(saleEvent(sale({ paid_at: '2026-12-17T12:00:00Z' }), NOW), null);
  assert.equal(saleEvent(null, NOW), null);
});

test('never a name, a phone, a shop or a city, even when handed one', () => {
  const s = JSON.stringify(saleEvent(sale({ name: 'Ramesh', phone: '9876543210', shop: 'Ramesh Sarees', city: 'Solapur', shop_name: 'Ramesh Sarees' }), NOW));
  assert.doesNotMatch(s, /Ramesh|9876543210|Solapur|"ph"|"fn"|"ln"|"em"|"ct"/);
  // The database does not even hand them over, and the function adds nothing.
  const sql = read('supabase/site-meta-forward.sql');
  const due = sql.slice(sql.indexOf('function public.sales_meta_due'), sql.indexOf('function public.sales_meta_result'));
  assert.doesNotMatch(due, /\bl\.(phone|owner_name|shop_name|city|area)|\bx\.(phone|name|shop|city)/);
  const fn = read('supabase/functions/site-meta/index.ts');
  assert.match(fn, /body: JSON\.stringify\(\{ data: \[event\] \}\)/);
  assert.doesNotMatch(fn, /console\.(log|error)\([^)]*token/i);
  assert.match(read('src/pages/Privacy.jsx'), /we also tell Meta that this ad click led to a sale/);
});

test('the job cannot be called by a stranger, and sleeps until the token is set', () => {
  const fn = read('supabase/functions/site-meta/index.ts');
  assert.ok(fn.indexOf("'unauthorized' }, 401") < fn.indexOf('META_SITE_CAPI_TOKEN\')'));
  assert.ok(fn.indexOf('if (!token) return json({ off: true })') < fn.indexOf("rpc('sales_meta_due'"));
  assert.match(read('supabase/functions/sales-lead-in/index.ts'), /leadIn\(db, 'website', l as Lead, ipHash, ad \? \{ ad \} : null\)/);
  assert.match(read('src/site/client.js'), /hp: val\('hp'\), \.\.\.ad\(\),/);
  assert.doesNotMatch(read('supabase/site-meta-forward.sql'), /create (or replace )?trigger/i);
});
