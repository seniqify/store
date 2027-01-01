// studio.pocketlink.store: the address, what is served there, and the frames that
// show our own shops in the theme being made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createMiddleware } from '../middleware.js';
import { isStudioHost } from '../src/studio/studioHost.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// The selectors of one rule: split at the commas that are not inside brackets.
const parts = (s) => { const out = ['']; let deep = 0; for (const ch of s) { if (ch === '(') deep += 1; if (ch === ')') deep -= 1; if (ch === ',' && !deep) out.push(''); else out[out.length - 1] += ch; } return out; };
const files = readdirSync(new URL('../src/studio/', import.meta.url)).map((f) => `src/studio/${f}`);

test('studio.pocketlink.store is Studio and nothing else', async () => {
  for (const h of ['studio.pocketlink.store', 'STUDIO.PocketLink.store.']) assert.equal(isStudioHost(h), true, h);
  for (const h of ['www.pocketlink.store', 'pocketlink.store', 'admin.pocketlink.store', 'studio.example.com', 'xstudio.pocketlink.store', 'studio.pocketlink.store.evil.com', '', null]) assert.equal(isStudioHost(h), false, String(h));
  const mw = createMiddleware({ env: { CUSTOM_DOMAINS_ROUTING_ENABLED: 'true' }, resolverFor: () => { throw new Error('the Studio address must never be looked up as a shop'); } });
  const at = (p) => mw(new Request(`https://studio.pocketlink.store${p}`));
  for (const p of ['/', '/t/st-1a2b3c4d', '/showme?studio=1&w=ph', '/hotel-demo']) assert.equal(new URL((await at(p)).headers.get('x-middleware-rewrite')).pathname, '/index.html', p);
  for (const p of ['/api/render?path=/x', '/api/og?slug=x', '/api/sitemap', '/sitemap.xml']) assert.equal((await at(p)).status, 404, p);
  for (const p of ['/favicon.svg', '/pocketlink-logo.svg']) assert.equal(await at(p), undefined, `${p} is a file`);
  assert.equal(await (await at('/robots.txt')).text(), 'User-agent: *\nDisallow: /\n');
});

test('the app: Studio on its own address and at /admin/studio; a shop page there only inside a frame', () => {
  const app = read('src/App.jsx');
  assert.match(app, /const StudioApp\s+= lazy\(\(\) => import\('\.\/studio\/StudioApp'\)\);/);
  const host = app.slice(app.indexOf(') : isStudio ? ('), app.indexOf('</Routes>', app.indexOf(') : isStudio ? (')));
  const routes = host.match(/<Route [^\n]*/g); assert.equal(routes.length, 4); assert.equal((host.match(/\{inStudio && <Route path="\/:businessSlug/g) || []).length, 3, 'a shop page only while inStudio'); assert.match(host, /\{!inStudio && <Route path="\/\*" element=\{<StudioApp base="" \/>\} \/>\}/);
  assert.match(app, /<Route path="\/admin\/studio\/\*"\s+element=\{<StudioApp base="\/admin\/studio" \/>\} \/>/); assert.ok(app.indexOf('path="/admin/studio/*"') > 0);
});

test('a shop in a Studio frame: our own pages only, no sign-in, nothing counted, nothing ordered', () => {
  const t = read('src/utils/tryOn.js'); assert.match(t, /window\.self === window\.top \|\| window\.parent\.location\.origin !== window\.location\.origin\) return null/);
  assert.match(read('src/lib/supabase.js'), /inStudio \? \{ auth: \{ persistSession: false, autoRefreshToken: false, detectSessionInUrl: false \} \}/);
  assert.match(read('src/App.jsx'), /\{!inStudio && <Analytics \/>\}/); assert.match(t, /export const tryingOn = Boolean\(inStudio/);
  const f = read('src/looks/studioFrame.js'); assert.match(f, /e\.origin !== window\.location\.origin \|\| e\.source !== window\.parent/); assert.doesNotMatch(f, /postMessage\([^\n]*'\*'/); assert.doesNotMatch(f, /innerHTML/);
  const stage = read('src/studio/Stage.jsx'); assert.match(stage, /e\.origin !== (window\.)?location\.origin/); assert.doesNotMatch(stage, /postMessage\([^\n]*'\*'/);
});

test('Studio asks the database for everything and decides nothing by itself', () => {
  const sql = read('supabase/studio-1-forward.sql'); const s = read('src/studio/studioService.js');
  const asked = [...s.matchAll(/rpc\('(studio_\w+)'/g)].map((m) => m[1]); assert.ok(asked.length >= 11);
  for (const fn of asked) { assert.ok(sql.includes(`function public.${fn}(`), fn); assert.match(sql, new RegExp(`revoke [^;]*public\\.${fn}\\([^;]*from [^;]*anon`), `${fn} is closed to visitors`); }
  for (const f of files) { const c = read(f); assert.doesNotMatch(c, /\.from\('|service_role|dangerouslySetInnerHTML/, f); assert.doesNotMatch(c, /\bwindow\.(alert|confirm|prompt)\(/, f); }
});

test('the ready themes stay as they are: every rule for Studio themes hangs on a word only they have', () => {
  const css = read('src/looks/own.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("[^"]*"\)/g, 'url()');
  const only = /data-made|data-unlit|data-heads="(line|centre|bar|stitch|tight)"|data-btn|data-chips="tabs"|data-cut|data-gap|data-cols|data-ann|data-edge="(wave|zigzag|slant)"|data-deco="toran"|\.lk-pat\[data-d|data-side="left"|\.lk-(only|banner|pair|band|say|hr|wide)|\.lk-bud\[data-pill\]|\.lkf-big span/;
  for (const m of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) { const sel = m[1].trim(); if (!sel || sel.startsWith('@') || /^(from|to|\d+%)/.test(sel)) continue; for (const one of parts(sel)) assert.match(one, only, one.trim()); }
});
