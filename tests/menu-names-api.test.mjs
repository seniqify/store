// api/menu-names.js run for real, with the network answered here: who may use
// it, exactly what is asked of the model, and what is done with the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/menu-names.js';

const PIN = 'a'.repeat(64);
const PAID = { businessType: 'restaurant', plan: 'premium', planExpiresAt: '2099-01-01T00:00:00Z' };
const ITEMS = [{ id: 'd:1', kind: 'dish', name: 'Special Veg Thali', about: 'Rice and dal', category: 'Thali' }, { id: 'c:drinks', kind: 'category', name: 'Drinks' }];
const names = (mr) => ({ mr, ta: 'சாப்பாடு' });

async function call(body, { config = PAID, pinOk = true, reply, status = 200 } = {}) {
  const asked = [];
  const before = globalThis.fetch;
  const key = process.env.ANTHROPIC_API_KEY;
  const quiet = console.error; console.error = () => {};
  process.env.ANTHROPIC_API_KEY = 'test-key';
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url?.url || url);
    const json = (v, s = 200) => new Response(JSON.stringify(v), { status: s, headers: { 'content-type': 'application/json' } });
    if (u.includes('verify_store_pin')) return json(pinOk);
    if (u.includes('/rest/v1/stores')) return json(config ? [{ config }] : []);
    if (u.includes('api.anthropic.com')) {
      asked.push({ url: u, headers: new Headers(init.headers), body: JSON.parse(init.body) });
      return status === 200 ? json({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply?.json ?? {}) }], ...reply?.over }) : json({ type: 'error', error: { type: 'invalid_request_error', message: 'no' } }, status);
    }
    throw new Error(`unexpected ${u}`);
  };
  const out = { status: 0, json: null };
  const res = { status(s) { out.status = s; return this; }, json(v) { out.json = v; return this; } };
  try { await handler({ method: 'POST', headers: { 'x-real-ip': '1.2.3.4' }, body }, res); } finally {
    globalThis.fetch = before; console.error = quiet;
    if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key;
  }
  return { ...out, asked };
}
const good = { slug: 'swad', hashedPin: PIN, langs: ['ta', 'mr', 'xx'], items: ITEMS };

test('only the owner of a paid restaurant gets names written', async () => {
  for (const [opts, status, error] of [[{ pinOk: false }, 403, 'pin'], [{ config: null }, 404, 'store'], [{ config: { ...PAID, businessType: 'product' } }, 403, 'kind'], [{ config: { ...PAID, plan: 'free' } }, 403, 'plan'], [{ config: { ...PAID, planExpiresAt: '2020-01-01T00:00:00Z' } }, 403, 'plan']]) {
    const r = await call(good, opts);
    assert.deepEqual([r.status, r.json.error, r.asked.length], [status, error, 0]);
  }
  for (const body of [{ ...good, items: [] }, { ...good, langs: ['xx'] }, { ...good, hashedPin: '1234' }, { ...good, slug: '' }]) assert.equal((await call(body)).status, 400);
});

test('the request asks for the chosen languages, and at most 8 names', async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `d:${i}`, name: `Dish ${i}`, about: 'x'.repeat(900) }));
  const { asked } = await call({ ...good, items: many }, { reply: { json: { items: [] } } });
  const b = asked[0].body;
  assert.equal(b.model, 'claude-opus-5-5');
  assert.equal(b.fallbacks, 'default');
  assert.match(asked[0].headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/);
  assert.equal(b.thinking, undefined);
  const row = b.output_config.format.schema.properties.items.items;
  assert.deepEqual(row.properties.names.required, ['mr', 'ta']);
  assert.equal(row.additionalProperties, false);
  const sent = JSON.parse(b.messages[0].content.split('\n')[1]);
  assert.equal(sent.length, 8);
  assert.equal(sent[0].description.length, 300);
});

test('a good answer comes back clean; ids nobody asked for are dropped', async () => {
  const r = await call(good, { reply: { json: { items: [{ id: 'd:1', names: names(' स्पेशल\nव्हेज थाळी '), about: { mr: 'भात आणि डाळ', ta: 'Rice' } }, { id: 'd:99', names: names('चोर'), about: {} }] } } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { items: { 'd:1': { names: { mr: 'स्पेशल व्हेज थाळी', ta: 'சாப்பாடு' }, about: { mr: 'भात आणि डाळ' } } } });
});

test('a refused, cut off, broken or failed answer is "busy", never half a menu', async () => {
  const items = [{ id: 'd:1', names: names('थाळी'), about: {} }];
  for (const over of [{ stop_reason: 'refusal' }, { stop_reason: 'max_tokens' }, { content: [{ type: 'text', text: '{"items":[{"id"' }] }, { content: [] }]) {
    const r = await call(good, { reply: { json: { items }, over } });
    assert.deepEqual([r.status, r.json], [200, { error: 'busy' }]);
  }
  assert.deepEqual((await call(good, { status: 400 })).json, { error: 'busy' });
});
