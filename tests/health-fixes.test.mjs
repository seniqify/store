// Small repairs from the December 2026 check of everything: page titles for
// search engines, the half-hourly parcel and payment job, the reason Meta gives
// for a refused event, buying costs in the dashboard, photos left in a shop's data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import render from '../api/render.js';
import { shiftOk } from '../src/crm/crmLogic.js';
import { makeFetch, runHandler, canonicals, canonicalHref } from './helpers/renderHarness.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const BASE = read('index.html');
const WWW = 'www.pocketlink.store';
/** A function of an edge function's file, without its types. */
const fnOf = (src, name) => {
  const at = src.indexOf(`function ${name}(`);
  const text = src.slice(at, src.indexOf('\n}\n', at) + 2);
  return new Function(`${stripTypeScriptTypes(text)}; return ${name};`)();
};

test('the app pages in the sitemap have their own title, words and address', async () => {
  const seen = new Set();
  for (const path of ['/plans', '/start', '/terms', '/privacy']) {
    assert.match(read('vercel.json'), new RegExp(`"source": "${path}", "destination": "/api/render\\?path=${path}"`));
    const { fetchImpl } = makeFetch(BASE, {});
    const out = await runHandler(render, { host: WWW, url: `/api/render?path=${path}` }, fetchImpl);
    assert.equal(out.status, 200, path);
    const title = /<title>([^<]*)<\/title>/.exec(out.body)[1];
    assert.match(title, /\| PocketLink$/);
    seen.add(title);
    assert.deepEqual(canonicals(out.body).map(canonicalHref), [`https://www.pocketlink.store${path}`]);
    assert.ok(out.body.includes('<div id="root"></div>'), 'the app itself is unchanged');
  }
  assert.equal(seen.size, 4);
});

test('the data deletion page Meta checks is a page of ours, not a shop that is gone', async () => {
  const { fetchImpl } = makeFetch(BASE, {});
  const out = await runHandler(render, { host: WWW, url: '/api/render?path=/data-deletion' }, fetchImpl);
  assert.equal(out.status, 200);
  assert.match(out.body, /<title>Data deletion \| PocketLink<\/title>/);
  assert.deepEqual(canonicals(out.body).map(canonicalHref), ['https://www.pocketlink.store/data-deletion']);
});

test('no page of the app itself is taken for a shop', () => {
  const reserved = /const RESERVED = new Set\(\[([\s\S]*?)\]\)/.exec(read('api/render.js'))[1];
  const own = [...read('src/App.jsx').matchAll(/path="\/([a-z][a-z-]*)(?:\/\*)?"/g)].map((m) => m[1]);
  assert.ok(own.includes('data-deletion') && own.length > 8, own.join());
  for (const p of own) assert.ok(reserved.includes(`'${p}'`), `/${p} would answer 404`);
});

test('the policy pages name the real buttons and cover a shop’s own WhatsApp number', () => {
  const [privacy, deletion, manage, wa] = ['src/pages/Privacy.jsx', 'src/pages/DataDeletion.jsx', 'src/pages/ManageStore.jsx', 'src/components/manage/wa/WaOverview.jsx'].map(read);
  assert.match(privacy, /id: 'whatsapp'/);
  assert.match(deletion, /id: 'whatsapp'/);
  assert.match(deletion, /What we keep:/, 'old orders of a deleted shop stay for the accounts, and the page says so');
  for (const [button, screen] of [['Delete this page', manage], ['Disconnect this number', wa]]) {
    assert.ok(deletion.includes(button) && screen.includes(button), button);
  }
});

test('a shop that is gone is a 404, a paused one is not listed, and a database that cannot answer changes nothing', async () => {
  const ask = async (answer) => {
    const env = { VITE_SUPABASE_URL: 'https://db.test', VITE_SUPABASE_ANON_KEY: 'k' };
    const fetchImpl = async (url) => (String(url).endsWith('/index.html') ? new Response(BASE) : answer());
    const out = { headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status: (c) => { out.status = c; return res; }, send: (b) => { out.body = b; } };
    await render({ headers: { host: WWW }, url: '/api/render?path=/someshop' }, res, { env, fetchImpl });
    return out;
  };
  const rows = (r) => () => new Response(JSON.stringify(r));
  for (const gone of [rows([]), rows([{ slug: 'someshop', config: { businessName: 'S' }, admin_status: 'deleted' }])]) {
    const out = await ask(gone);
    assert.deepEqual([out.status, out.headers['x-robots-tag'], out.headers['cache-control']], [404, 'noindex', 'no-store']);
    assert.equal(out.body, BASE, 'people still get the app, which says so itself');
  }
  const paused = await ask(rows([{ slug: 'someshop', config: { businessName: 'S' }, admin_status: 'paused' }]));
  assert.deepEqual([paused.status, paused.headers['x-robots-tag']], [200, 'noindex']);
  for (const down of [() => new Response('', { status: 500 }), () => { throw new Error('down'); }]) {
    const out = await ask(down);
    assert.deepEqual([out.status, out.headers['x-robots-tag']], [200, undefined], 'a hiccup never takes a shop off Google');
  }
});

test('unpaid checkouts: every run for 3 days, then twice a day at their own times', () => {
  const askNow = fnOf(read('supabase/functions/status-sweep/index.ts'), 'askNow');
  for (const n of [50, 30]) assert.ok(read('supabase/functions/status-sweep/index.ts').includes(`.order('created_at', { ascending: false }).limit(${n})`), 'the newest first');
  const now = Date.parse('2026-12-24T10:00:00Z');
  const slot = Math.floor(now / 1800000);
  const at = (days, id = 'x') => ({ id, created_at: new Date(now - days * 86400000).toISOString() });
  for (const days of [0, 1, 2.9]) for (let i = 0; i < 48; i++) assert.equal(askNow(at(days), slot + i, now), true);
  assert.equal(askNow({ id: 'x', created_at: null }, slot, now), true, 'no date: asked');
  const perSlot = new Array(48).fill(0);
  for (let n = 0; n < 480; n++) {
    const id = `0f${n.toString(16).padStart(6, '0')}-aaaa-4bbb-8ccc-1234567890ab`;
    let asked = 0;
    for (let i = 0; i < 48; i++) if (askNow(at(9, id), slot + i, now)) { asked++; perSlot[i]++; }
    assert.equal(asked, 2, id);
  }
  assert.ok(Math.max(...perSlot) < 60, `spread over the day, not all at once: ${Math.max(...perSlot)}`);
});

test('parcels nobody can ask about do not fill the list of open parcels', () => {
  for (const f of ['status-sweep', 'shipping-sync']) {
    const src = read(`supabase/functions/${f}/index.ts`);
    assert.match(src, /\.is\('shipment_outcome', null\)[\s\S]{0,260}\.or\('courier\.is\.null,courier\.neq\.indiapost'\)[\s\S]{0,120}\.limit\(1000\)/, f);
  }
});

test('Meta: only a refused token asks for a reconnect; every other refusal keeps its own reason', () => {
  const src = read('supabase/functions/meta-capi/index.ts');
  assert.match(src, /if \(rb\?\.error\?\.code === 190\) \{ errText = 'reauth'; break; \}/);
  assert.equal(/type === 'OAuthException'/.test(src), false);
  const metaError = fnOf(src, 'metaError');
  assert.equal(metaError({ code: 100, error_subcode: 2804010, message: 'Invalid parameter', error_user_msg: 'No pixel access' }, 400), '#100/2804010: Invalid parameter (No pixel access)');
  assert.equal(metaError({ code: 200, message: 'Permissions error' }, 403), '#200: Permissions error');
  assert.equal(metaError(undefined, 502), 'http 502');
  assert.equal(metaError({ code: 1, message: 'x'.repeat(900) }, 400).length, 300);
});

test('a new CRM person cannot get a shift that ends before it starts', () => {
  assert.equal(shiftOk('10:00', '07:00'), false);
  assert.equal(shiftOk('10:00', '19:00'), true);
  assert.match(read('src/admin/AdminAddPerson.jsx'), /if \(!shiftOk\(f\.shiftStart \|\| '10:00', f\.shiftEnd \|\| '18:30'\)\) \{ setErr\(/);
});

test('the dashboard: costs are read with the PIN, the product form waits for them, the phone keeps none', () => {
  const m = read('src/pages/ManageStore.jsx');
  assert.match(m, /updateStore\(businessSlug, finalConfig, storePin, \{ privateKnown: priv\.current !== null \}\)/);
  assert.match(m, /cacheStore\(withoutPrivate\(finalConfig\)\)/);
  assert.match(m, /\(tab === 'delivery' \|\| \(tab === 'products' && !langsOpen\)\) && !privateRead \?/);
  assert.match(m, /await removeStore\(config\.slug, deletePin\)/);
  assert.equal(/₹249/.test(m), false, 'an old price');
});

test('a photo is added, never replaced, and one left inside a shop\'s data is found', async () => {
  const up = read('src/utils/imageStorage.js');
  assert.equal(/upsert: true/.test(up), false);
  const src = read('src/utils/inlinePhotos.js');
  const body = src.slice(src.indexOf('export function hasInlinePhotos'), src.indexOf('/**\n * Upload those photos'));
  const has = new Function('isBase64Image', `${body.replace('export ', '')}; return hasInlinePhotos;`)((x) => typeof x === 'string' && x.startsWith('data:image'));
  const D = 'data:image/jpeg;base64,x';
  assert.equal(has(null), false);
  assert.equal(has({ logo: 'https://x/a.jpg', products: [{ image: 'https://x/b.jpg', images: ['https://x/c.jpg'] }, null] }), false);
  for (const c of [{ logo: D }, { coverImage: D }, { products: [{ image: D }] }, { products: [{ images: [D] }] }, { products: [{ variants: { options: [{ image: D }] } }] }]) assert.equal(has(c), true);
});
