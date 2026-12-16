// The public website: every page is made, says only true things, links only to
// pages that exist, and PocketLink's own tags stay off the merchants' shops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { SITE_PAGES, SITE_PATHS, BLOG_SLUGS, sitePage } from '../src/site/paths.mjs';
import { renderSite } from '../src/site/pages.mjs';
import { POSTS, parsePost, markdown } from '../src/site/blog.mjs';
import { waLink } from '../src/site/layout.mjs';
import { PREVIEWS } from '../src/site/previews.mjs';
import { PACKAGES, FROM_PER_MONTH } from '../src/utils/planLimits.js';
import { createMiddleware } from '../middleware.js';
import {
  SITE_TAGS, tagsAllowed, tagOn, startSiteTags, tagPageView, tagEvent, resetSiteTags,
} from '../src/config/siteTags.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ASSETS = { css: '/assets/site.css', js: '/assets/site.js' };
const html = Object.fromEntries(SITE_PATHS.map((p) => [p, renderSite(p, ASSETS)]));
const words = (s) => s.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('every address makes a whole page, with one heading, its own title and description', () => {
  const titles = new Set();
  for (const [path, page] of Object.entries(html)) {
    assert.match(page, /^<!doctype html>/, path);
    assert.equal(page.match(/<h1[ >]/g).length, 1, `${path}: one h1`);
    assert.doesNotMatch(words(page), /undefined|NaN|\[object|\{\{|\$\{/, path);
    const title = /<title>([^<]+)<\/title>/.exec(page)[1];
    const about = /<meta name="description" content="([^"]+)"/.exec(page)[1];
    assert.ok(title.length > 10 && !titles.has(title), `${path}: own title`);
    titles.add(title);
    assert.ok(about.length >= 60 && about.length <= 220, `${path}: description is ${about.length} letters`);
    assert.match(page, new RegExp(`<link rel="canonical" href="https://www\\.pocketlink\\.store${path.replace(/[/.]/g, '\\$&')}">`), path);
    JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)[1]);
  }
});

test('every link on the website goes somewhere that exists', () => {
  const app = read('src/App.jsx');
  const appRoute = (p) => app.includes(`path="${p}"`);
  for (const [path, page] of Object.entries(html)) {
    for (const [, href] of page.matchAll(/<a [^>]*href="([^"]+)"/g)) {
      if (/^(https:\/\/wa\.me\/|mailto:|https:\/\/)/.test(href)) continue;
      const [address, hash] = href.replace(/&amp;/g, '&').split('#');
      const to = (address || path).split('?')[0];
      assert.ok(sitePage(to)?.file || appRoute(to), `${path} links to ${href}`);
      if (hash && sitePage(to)?.file) {
        const there = html[to];
        assert.ok(there.includes(`id="${hash}"`) || there.includes(`data-kind-tab="${hash}"`), `${path}: #${hash} is on ${to}`);
      }
    }
  }
});

test('every picture the pages use is in the project', () => {
  for (const [path, page] of Object.entries(html)) {
    for (const [, src] of page.matchAll(/<(?:img [^>]*src|link rel="(?:icon|apple-touch-icon)"[^>]*href)="(\/[^"]+)"/g)) {
      assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), `${path}: ${src}`);
    }
    const og = /<meta property="og:image" content="https:\/\/www\.pocketlink\.store(\/[^"]+)"/.exec(page)[1];
    assert.ok(existsSync(new URL(`../public${og}`, import.meta.url)), `${path}: ${og}`);
  }
  const css = read('src/site/site.css');
  for (const [, f] of css.matchAll(/url\(\.\/(photos\/[^)]+)\)/g)) assert.ok(existsSync(new URL(`../src/site/${f}`, import.meta.url)), f);
  const used = new Set([...Object.values(html).join('').matchAll(/ph ph-([a-z]+)/g)].map((m) => m[1]));
  for (const k of used) assert.ok(css.includes(`.ph-${k} {`), `a photo for ${k}`);
});

test('home page: every photo exists in each size, and nobody in a photo is called a customer', () => {
  const home = html['/'];
  const photos = [...home.matchAll(/(?:src|srcset)="(\/site\/home\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(photos.length >= 10);
  for (const p of photos) assert.ok(existsSync(new URL(`../public${p}`, import.meta.url)), p);
  // Stock photos: no quotes, names or claims may sit beside them until real shops agree.
  assert.doesNotMatch(home, /testimonial|<blockquote|\bour customers?\b/i);
  assert.equal((home.match(/class="step"/g) || []).length, 5);
  assert.equal((home.match(/data-rail-go=/g) || []).length, 2);
  assert.match(words(home), /Example/);
});

test('a hidden preview stays hidden (the CSS must not bring it back)', () => {
  assert.match(read('src/site/site.css'), /\[hidden\] \{ display: none !important; \}/);
  assert.equal((html['/business'].match(/data-kind="[a-z]+"/g) || []).length, 4);
  assert.deepEqual(Object.keys(PREVIEWS), ['shop', 'restaurant', 'hotel', 'service']);
});

test('prices are the real packages, and nothing old is said', () => {
  const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
  for (const p of PACKAGES) {
    assert.ok(words(html['/pricing']).includes(inr(p.price)), `${p.label} on /pricing`);
    assert.ok(words(html['/']).includes(inr(p.price)), `${p.label} on the home page`);
    assert.ok(html['/pricing'].includes(`/plans?period=${p.key}`));
  }
  assert.ok(html['/pricing'].includes(inr(FROM_PER_MONTH)));
  const all = Object.values(html).map(words).join(' ');
  for (const old of [/₹1,499/, /₹699/, /₹1,099/, /free forever/i, /free plan/i, /free trial/i, /\/sell\b/, /lorem/i]) assert.doesNotMatch(all, old);
});

test('the WhatsApp number is the support number the app uses', () => {
  const n = /SUPPORT_WA\s*=\s*['"](\d+)['"]/.exec(read('src/utils/support.js'))[1];
  assert.ok(waLink('x').startsWith(`https://wa.me/${n}?`));
  assert.ok(words(html['/contact']).includes(`+${n.slice(0, 2)} ${n.slice(2, 7)} ${n.slice(7)}`));
});

test('blog: every post has a file, a cover and a working page; Marathi pages say so', () => {
  assert.deepEqual(readdirSync(new URL('../src/site/blog/', import.meta.url)).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort(), [...BLOG_SLUGS].sort());
  assert.deepEqual(POSTS.map((p) => p.slug), [...BLOG_SLUGS]);
  for (const p of POSTS) {
    const page = html[`/blog/${p.slug}`];
    assert.match(page, new RegExp(`<html lang="${p.lang}">`));
    assert.match(page, /"@type":"BlogPosting"/);
    for (const ext of ['jpg', 'webp']) assert.ok(existsSync(new URL(`../public/site/blog/${p.slug}.${ext}`, import.meta.url)), `${p.slug}.${ext}`);
    assert.ok(html['/blog'].includes(`href="/blog/${p.slug}"`));
    assert.ok(page.includes('data-callback="blog '), 'a way to ask for a call');
  }
  assert.ok(POSTS.some((p) => p.lang === 'mr'));
});

test('blog writing: only the safe part of Markdown, and a clear error for a bad file', () => {
  assert.equal(markdown('## Hi\n\nA **b** [c](/pricing) <script>x</script>'), '<h2>Hi</h2>\n<p>A <strong>b</strong> <a href="/pricing">c</a> &lt;script&gt;x&lt;/script&gt;</p>');
  assert.equal(markdown('[x](javascript:alert(1))').includes('<a'), false);
  assert.equal(markdown('Say "yes" now'), '<p>Say “yes” now</p>');
  assert.match(markdown('| a | b |\n|---|---|\n| 1 | 2 |'), /<th scope="col">a<\/th>.*<td>2<\/td>/);
  assert.throws(() => parsePost('x', 'no header'), /blog\/x\.md/);
  assert.throws(() => parsePost('x', '---\ntitle: a\ndate: 2026-01-01\n---\nhi'), /description is missing/);
  assert.throws(() => parsePost('x', '---\ntitle: a\ndescription: b\ndate: 1 Jan\n---\nhi'), /YYYY-MM-DD/);
});

test('addresses: pages, a slash at the end, unknown posts, and everything that is not ours', () => {
  assert.deepEqual(sitePage('/'), { file: '/site/home.html' });
  assert.deepEqual(sitePage('/pricing/'), { redirect: '/pricing' });
  assert.deepEqual(sitePage('/blog/sell-on-whatsapp-guide'), { file: '/site/blog/sell-on-whatsapp-guide.html' });
  assert.deepEqual(sitePage('/blog/nope'), { missing: true });
  for (const p of ['/showme', '/showme/manage', '/start', '/plans', '/crm', '/constructor', '/pricing/x', '']) assert.equal(sitePage(p), null, p);
  assert.equal(new Set(Object.values(SITE_PAGES)).size, Object.keys(SITE_PAGES).length);
});

test('the server gives the website on PocketLink’s own address, never on a shop’s domain', async () => {
  const mw = createMiddleware({ env: {} });
  const to = async (host, path) => { const r = await mw(new Request(`https://${host}${path}`, { headers: { host } })); return r && { status: r.status, rewrite: r.headers.get('x-middleware-rewrite'), location: r.headers.get('location') }; };
  for (const host of ['www.pocketlink.store', 'pocketlink.store']) {
    assert.match((await to(host, '/')).rewrite, /\/site\/home\.html$/);
    assert.match((await to(host, '/blog/upi-razorpay-or-cod')).rewrite, /\/site\/blog\/upi-razorpay-or-cod\.html$/);
    assert.equal((await to(host, '/about/')).status, 308);
    assert.equal((await to(host, '/blog/nope')).status, 404);
    assert.equal(await to(host, '/showme'), undefined);
  }
  for (const path of ['/', '/pricing', '/blog', '/about/']) assert.equal(await to('some-merchant.example', path), undefined, path);
});

test('tags: only PocketLink’s own pages, and nothing at all while the ids are empty', () => {
  for (const p of ['/plans', '/start', '/onboarding', '/checkout/yearly', '/plans/']) assert.equal(tagsAllowed(p), true, p);
  for (const p of ['/', '/showme', '/showme/manage', '/showme/product/1', '/crm', '/admin', '/console', '/hub', '/order/x', '/cart/x', '/confirm/x', '/review/x', '/bill/x', '/marketplace', '/plansx', '/a/plans']) assert.equal(tagsAllowed(p), false, p);
  assert.equal(tagOn('metaPixel', { metaPixel: 'abc' }), false);
  assert.equal(tagOn('googleTag', { googleTag: 'UA-1' }), false);

  const page = () => { const added = []; return { added, document: { createElement: () => ({}), head: { appendChild: (s) => added.push(s.src) } } }; };
  const empty = { metaPixel: '', googleTag: '', googleAds: '', adsLead: '', adsPaid: '' };
  resetSiteTags();
  const off = page();
  startSiteTags(empty, off); tagPageView('/', empty, off); tagEvent('lead', {}, empty, off);
  assert.deepEqual([off.added, off.fbq, off.gtag], [[], undefined, undefined]);

  resetSiteTags();
  const ids = { metaPixel: '123456789012345', googleTag: 'G-ABCD123456', googleAds: 'AW-123456789', adsLead: 'LEAD', adsPaid: 'PAID' };
  const on = page();
  startSiteTags(ids, on); startSiteTags(ids, on); tagPageView('/pricing', ids, on);
  tagEvent('paid', { value: 7499, id: 'pay_1', plan: 'halfyearly' }, ids, on);
  assert.equal(on.added.length, 2);
  const meta = on.fbq.queue.find((x) => x[2] === 'Subscribe');
  assert.deepEqual(meta.slice(0, 2), ['trackSingle', ids.metaPixel]);
  assert.equal(meta[3].value, 7499);
  const google = on.dataLayer.map((a) => [...a]);
  assert.ok(google.some((x) => x[1] === 'purchase' && x[2].transaction_id === 'pay_1'));
  assert.ok(google.some((x) => x[1] === 'conversion' && x[2].send_to === 'AW-123456789/PAID'));
  resetSiteTags();
});

test('tags: the ids in the project are real ones or empty', () => {
  for (const k of ['metaPixel', 'googleTag', 'googleAds']) assert.ok(SITE_TAGS[k] === '' || tagOn(k), k);
  assert.equal(SITE_TAGS.metaPixel, '1483740153932572');
  // Meta's dataset has automatic matching on, which can read forms. Off here: the
  // privacy page says we never send a name or a number.
  assert.match(read('src/config/siteTags.js'), /fbq\('set', 'autoConfig', false, tags\.metaPixel\)/);
});

test('the app sends "/" to the website and no longer carries the old landing page', () => {
  const app = read('src/App.jsx');
  assert.doesNotMatch(app, /Landing/);
  assert.equal(existsSync(new URL('../src/pages/Landing.jsx', import.meta.url)), false);
});
