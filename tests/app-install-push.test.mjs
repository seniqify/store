// App install + order alerts (founder-approved mockup GdiMaiqUcFtbc19rJza1Jt,
// 20 December 2026): the shop owner installs PocketLink, customers install
// their shop, and both get alerts by Web Push.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { encryptPayload, vapidHeader, sendPush, b64urlToBytes, bytesToB64url } from '../shared/webpush.mjs';
import { manageManifest, shopManifest, shortName } from '../src/pwa/manifest.mjs';
import { devicePlatform, deviceLabel } from '../src/pwa/pwa.js';
import { ALERT_KINDS, alertKindsFor, alertSettings } from '../src/pwa/alertSettings.js';
import { isPassThrough } from '../src/utils/customDomainRoutes.js';
import { VAPID_PUBLIC_KEY } from '../src/pwa/pushConfig.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

// ── A. Web Push ──────────────────────────────────────────────────────────────

/** RFC 8291 decryption, written here from the standard, apart from the code it checks. */
function decrypt(body, uaEcdh, auth) {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const cipher = body.subarray(21 + idlen);
  assert.equal(rs, 4096);
  const secret = uaEcdh.computeSecret(asPublic);
  const hk = (s, ikm, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, s, info, n));
  const ikm = hk(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), uaEcdh.getPublicKey(), asPublic]), 32);
  const cek = hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, 'the last record ends with 0x02');
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

test('web push: a message encrypted for a browser opens with that browser\'s keys only', async () => {
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const msg = JSON.stringify({ title: 'New order · ₹3,299', body: 'Vaishali, Nashik · Room Heater', url: '/sai/manage?tab=orders' });
  const body = Buffer.from(await encryptPayload({ p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') }, msg));
  assert.equal(decrypt(body, ua, auth), msg);
  const other = crypto.createECDH('prime256v1'); other.generateKeys();
  assert.throws(() => decrypt(body, other, auth), 'another browser cannot read it');
  assert.throws(() => decrypt(body, ua, crypto.randomBytes(16)), 'nor without its auth secret');
});

test('web push: the VAPID header is an ES256 JWT for the push service, signed with our key', async () => {
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const j = pair.privateKey.export({ format: 'jwk' });
  const pub = bytesToB64url(Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]));
  const h = await vapidHeader('https://fcm.googleapis.com/fcm/send/abc', { publicKey: pub, privateKey: j.d, subject: 'https://www.pocketlink.store' }, 1800000000);
  const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.ok(m);
  assert.equal(m[4], pub);
  assert.deepEqual(JSON.parse(Buffer.from(m[1], 'base64url')), { typ: 'JWT', alg: 'ES256' });
  assert.deepEqual(JSON.parse(Buffer.from(m[2], 'base64url')), { aud: 'https://fcm.googleapis.com', exp: 1800000000 + 43200, sub: 'https://www.pocketlink.store' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: pair.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')));
});

test('web push: sendPush posts the right headers, and reads 404 / 410 as gone', async () => {
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const j = pair.privateKey.export({ format: 'jwk' });
  const vapid = { publicKey: bytesToB64url(Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')])), privateKey: j.d, subject: 'https://www.pocketlink.store' };
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const sub = { endpoint: 'https://push.example/abc', p256dh: ua.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
  let seen = null;
  const ok = await sendPush(sub, { title: 'x' }, vapid, { fetchImpl: async (url, init) => { seen = { url, init }; return new Response('', { status: 201 }); } });
  assert.deepEqual([ok.ok, ok.gone], [true, false]);
  assert.equal(seen.url, sub.endpoint);
  assert.equal(seen.init.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(seen.init.headers.TTL, '86400');
  assert.match(seen.init.headers.Authorization, /^vapid t=/);
  for (const status of [404, 410]) {
    const r = await sendPush(sub, { title: 'x' }, vapid, { fetchImpl: async () => new Response('gone', { status }) });
    assert.deepEqual([r.ok, r.gone], [false, true]);
  }
  const busy = await sendPush(sub, { title: 'x' }, vapid, { fetchImpl: async () => new Response('slow down', { status: 429 }) });
  assert.deepEqual([busy.ok, busy.gone], [false, false]);
  assert.equal((await sendPush({ ...sub, endpoint: 'http://insecure' }, {}, vapid)).gone, true);
});

test('the public key in the app is an uncompressed P-256 point, and the private one is nowhere in code', () => {
  const k = b64urlToBytes(VAPID_PUBLIC_KEY);
  assert.equal(k.length, 65);
  assert.equal(k[0], 4);
  const fn = read('supabase/functions/push-send/index.ts');
  assert.match(fn, /Deno\.env\.get\('VAPID_PRIVATE_KEY'\)/);
  const cfg = read('src/pwa/pushConfig.js');
  assert.deepEqual([...cfg.matchAll(/^export const (\w+)/gm)].map((m) => m[1]), ['VAPID_PUBLIC_KEY'], 'only the public half is in code');
  assert.doesNotMatch(cfg, /PRIVATE_KEY\s*=/);
});

// ── B. The sender ────────────────────────────────────────────────────────────

test('push-send: only the database wakes it, and it sends only what the database queued', () => {
  const fn = read('supabase/functions/push-send/index.ts');
  assert.match(fn, /\.from\('automation_secrets'\)\.select\('secret'\)\.eq\('name', 'push-send'\)/);
  assert.match(fn, /sameSecret\(String\(cfg\?\.secret \|\| ''\), req\.headers\.get\('x-sweep-secret'\) \|\| ''\)/);
  assert.match(fn, /rpc\('push_claim', \{ p_limit: 100 \}\)/);
  assert.match(fn, /rpc\('push_finish', \{ p_done: done, p_subs: perSub \}\)/);
  assert.doesNotMatch(fn, /await req\.json\(\)/, 'nothing taken from the caller');
  assert.match(fn, /if \(!vapid\.publicKey \|\| !vapid\.privateKey\) return json\(\{ skipped: 'not_configured' \}\);/);
  const admin = read('supabase/functions/admin-system/index.ts');
  assert.match(admin, /'push-send'/);
});

// ── C. The SQL ───────────────────────────────────────────────────────────────

const FWD = read('supabase/push-alerts-forward.sql');

test('SQL: an alert can never stop an order or a review being saved', () => {
  for (const fn of ['orders_push_events', 'reviews_push_event']) {
    const body = FWD.slice(FWD.indexOf(`create or replace function public.${fn}()`));
    const end = body.indexOf('$fn$;', body.indexOf('as $fn$') + 7);
    const src = body.slice(0, end);
    assert.match(src, /exception when others then\s+raise warning/, `${fn} catches every error`);
    assert.match(src, /if not exists \(select 1 from public\.push_subscriptions where store_slug = NEW\.store_slug/, `${fn} skips shops with no device`);
  }
  assert.match(FWD, /create trigger trg_push_events\s+after insert or update on public\.orders/);
  assert.match(FWD, /create trigger trg_push_review\s+after insert on public\.reviews/);
});

test('SQL: what rings by default, as decided', () => {
  assert.match(FWD, /when p_kind in \('order', 'paid', 'confirm', 'back', 'summary'\)\s+then coalesce\(p_cfg -> 'alerts' -> p_kind, 'true'::jsonb\) <> 'false'::jsonb/);
  assert.match(FWD, /when p_kind in \('delivered', 'review', 'stock'\)\s+then coalesce\(p_cfg -> 'alerts' -> p_kind, 'false'::jsonb\) = 'true'::jsonb/);
  // 'call' and 'table' (restaurants) came with hotel-fixes-forward.sql, 24 December 2026.
  const FIX = read('supabase/hotel-fixes-forward.sql');
  for (const k of ALERT_KINDS) assert.match(k.food ? FIX : FWD, new RegExp(`'${k.key}'`), k.key);
  assert.match(FIX, /when p_kind in \('order', 'paid', 'confirm', 'back', 'summary', 'table', 'call'\)/);
});

test('SQL: the browser reaches only the PIN-checked and token-checked functions', () => {
  for (const fn of ['push_owner_subscribe', 'push_owner_devices', 'push_owner_remove', 'push_owner_test']) {
    const body = FWD.slice(FWD.indexOf(`create or replace function public.${fn}(`));
    assert.match(body.slice(0, body.indexOf('$fn$;', body.indexOf('as $fn$') + 7)), /if not public\.verify_store_pin\(p_slug, p_hashed_pin\) then return/, fn);
  }
  assert.match(FWD, /select \* into o from public\.orders where confirm_token = p_token;/);
  assert.match(FWD, /revoke all on public\.push_subscriptions from public, anon, authenticated;/);
  assert.match(FWD, /revoke all on public\.push_outbox from public, anon, authenticated;/);
  assert.match(FWD, /grant execute on function public\.push_claim\(integer\) to service_role;/);
  assert.doesNotMatch(FWD, /grant execute on function public\.push_(claim|finish|enqueue|kick)\([^)]*\) to [^;]*anon/);
  // The devices list never hands out where a device's alerts go.
  const devices = FWD.slice(FWD.indexOf('create or replace function public.push_owner_devices('), FWD.indexOf('create or replace function public.push_owner_remove('));
  assert.doesNotMatch(devices, /'endpoint'|'p256dh'|'auth',/);
});

test('SQL: the verify, schedule and undo files go with it', () => {
  const verify = read('supabase/push-alerts-verify.sql');
  for (const n of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']) assert.match(verify, new RegExp(`'${n} `));
  const sched = read('supabase/push-alerts-schedule.sql');
  assert.match(sched, /cron\.schedule\('pocketlink-push-send', '\* \* \* \* \*', \$\$select public\.push_kick\(\)\$\$\)/);
  assert.match(sched, /cron\.schedule\('pocketlink-push-summary', '30 15 \* \* \*', \$\$select public\.push_daily_summary\(\)\$\$\)/);
  const undo = read('supabase/push-alerts-ROLLBACK.sql');
  assert.match(undo, /drop trigger if exists trg_push_events on public\.orders;/);
  assert.match(undo, /drop table if exists public\.push_subscriptions;/);
});

// ── D. Install ───────────────────────────────────────────────────────────────

test('manifest: the owner installs "PocketLink", opening their dashboard, shortcuts inside it', () => {
  const m = manageManifest('sai-electronics', { businessName: 'Sai Electronics' });
  assert.equal(m.short_name, 'PocketLink');
  assert.equal(m.name, 'PocketLink · Sai Electronics');
  assert.equal(m.id, '/sai-electronics/manage');
  assert.equal(m.scope, '/sai-electronics/manage');
  assert.ok(m.start_url.startsWith(m.scope));
  assert.equal(m.display, 'standalone');
  assert.deepEqual(m.icons.map((i) => `${i.sizes} ${i.purpose}`), ['192x192 any', '512x512 any', '512x512 maskable']);
  assert.ok(m.shortcuts.length >= 3 && m.shortcuts.every((s) => s.url.startsWith(m.scope)), 'every shortcut opens inside the app');
  assert.deepEqual(m.shortcuts.map((s) => s.url.split('tab=')[1]), ['orders', 'products', 'payments', 'delivery']);
});

test('manifest: a customer installs the shop itself: its name, colour and icon', () => {
  const cfg = { businessName: 'Laxmi Kirana & General Stores', theme: { primary: '#c2410c' }, tagline: 'Fresh atta, dal and rice' };
  const m = shopManifest('kirana-demo', cfg);
  assert.equal(m.name, 'Laxmi Kirana & General Stores');
  assert.equal(m.short_name, 'Laxmi Kirana');
  assert.equal(m.theme_color, '#c2410c');
  assert.equal(m.scope, '/kirana-demo');
  assert.equal(m.start_url, '/kirana-demo?source=app');
  assert.ok(m.icons.every((i) => i.src.startsWith('/api/app-icon?slug=kirana-demo&size=')));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable' && /maskable=1/.test(i.src)));
  const own = shopManifest('kirana-demo', cfg, '');
  assert.deepEqual([own.id, own.scope, own.start_url], ['/', '/', '/?source=app'], 'on the shop\'s own domain the shop is the whole site');
  assert.equal(shopManifest('x', { theme: { primary: 'red;}' } }).theme_color, '#0d9488', 'only a real colour');
  assert.equal(shortName('Sai'), 'Sai');
  assert.equal(shortName('Riddhi Fashion Jewellery'), 'Riddhi');
  assert.equal(shortName('Supercalifragilistic'), 'Supercalifra');
});

test('api: the dashboard manifest is never served on a merchant\'s domain; both endpoints use the store guard', () => {
  const mf = read('api/manifest.js');
  assert.match(mf, /const \{ refused, merchantHost \} = await guard\(req, slug\);/);
  assert.match(mf, /if \(merchantHost && app !== 'shop'\) return noStore\(notFound\(\)\);/);
  assert.match(mf, /'Content-Type': 'application\/manifest\+json; charset=utf-8'/);
  const icon = read('api/app-icon.js');
  assert.match(icon, /const \{ refused, merchantHost \} = await guard\(req, slug\);/);
  assert.match(icon, /const SIZES = new Set\(\[180, 192, 512\]\);/);
});

test('the service worker shows alerts and opens their page, and never touches page loads', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  assert.doesNotMatch(sw, /addEventListener\('fetch'/, 'no fetch handler: nothing cached, every deploy reaches people at once');
  assert.doesNotMatch(sw, /caches\./);
  for (const f of ['/sw.js', '/pocketlink-app-192.png', '/pocketlink-app-512.png', '/pocketlink-app-maskable-512.png', '/pocketlink-badge-96.png']) {
    assert.ok(isPassThrough(f), `${f} is served on a merchant's domain too`);
  }
});

test('device names in Settings › Notifications', () => {
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const ipadDesktop = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
  const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
  assert.equal(devicePlatform(android, 5), 'android');
  assert.equal(devicePlatform(iphone, 5), 'ios');
  assert.equal(devicePlatform(ipadDesktop, 5), 'ios', 'an iPad that says Macintosh');
  assert.equal(devicePlatform(ipadDesktop, 0), 'desktop');
  assert.equal(deviceLabel(android, 5), 'Android · Chrome');
  assert.equal(deviceLabel(iphone, 5), 'iPhone · Safari');
  assert.equal(deviceLabel(windows, 0), 'Windows · Edge');
});

test('alert settings: every switch filled in, quiet hours checked', () => {
  const d = alertSettings({});
  assert.deepEqual(ALERT_KINDS.filter((k) => d[k.key]).map((k) => k.key), ['call', 'table', 'order', 'paid', 'confirm', 'back', 'summary']);
  assert.ok(!alertKindsFor({ businessType: 'product' }).some((k) => k.food), 'table alerts are for restaurants only');
  assert.equal(alertKindsFor({ businessType: 'restaurant' }).length, ALERT_KINDS.length);
  assert.deepEqual(d.quiet, { on: false, from: '22:00', to: '07:00' });
  const c = alertSettings({ alerts: { order: false, review: true, quiet: { on: true, from: '23:00', to: 'x' } } });
  assert.equal(c.order, false);
  assert.equal(c.review, true);
  assert.deepEqual(c.quiet, { on: true, from: '23:00', to: '07:00' });
});

// ── E. The screens ───────────────────────────────────────────────────────────

test('Manage: the app is the dashboard; Home has the two cards; Settings has Notifications; ?tab= opens a section', () => {
  const m = read('src/pages/ManageStore.jsx');
  assert.match(m, /setPageApp\(\{ manifest: `\/api\/manifest\?slug=\$\{encodeURIComponent\(businessSlug\)\}&app=manage`/);
  assert.match(m, /<AppInstallCard slug=\{businessSlug\} themeColor=\{themeColor\} \/>/);
  assert.match(m, /<AlertsCard slug=\{businessSlug\} pin=\{storePin\} themeColor=\{themeColor\} \/>/);
  assert.match(m, /<NotificationSettings config=\{config\} pin=\{pin\}/);
  assert.match(m, /onSave=\{\(alerts\) => \{ onSaveWith\(\{ alerts \}\); setDirty\(false\); \}\}/);
  assert.match(m, /useState\(initialTab\)/);
  assert.match(m, /if \(pinVerified && \(tab === 'orders' \|\| tab === 'bookings' \|\| tab === 'desk'\)\) clearAppBadge\(\);/);
  assert.match(read('src/main.jsx'), /captureInstallPrompt\(\)/);
});

test('the customer: the shop is its own app, the sheet after an order, updates on the order page', () => {
  assert.match(read('src/App.jsx'), /manifest: `\/api\/manifest\?slug=\$\{encodeURIComponent\(businessSlug\)\}&app=shop`/);
  assert.match(read('src/components/form/CustomerDetailsForm.jsx'), /<ShopAppSheet config=\{config\} token=\{s\.track \? s\.track\.split\('\/'\)\.pop\(\) : null\} \/>/);
  assert.match(read('src/pages/OrderTracking.jsx'), /\{!delivered && !cancelled && <OrderAlertsRow token=\{token\} brand=\{brand\}/);
  const sheet = read('src/components/store/ShopAppSheet.jsx');
  assert.match(sheet, /if \(!slug \|\| config\?\.demo\) return undefined;/, 'never in a sample shop');
  assert.match(sheet, /localStorage\.setItem\(SEEN_KEY\(slug\)/, 'once a shop per device');
});
