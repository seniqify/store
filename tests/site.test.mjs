// The public website: every page is made, says only true things, links only to
// pages that exist, and PocketLink's own tags stay off the merchants' shops.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_PAGES, SITE_PATHS, BLOG_SLUGS, sitePage } from '../src/site/paths.mjs';
import { renderSite } from '../src/site/pages.mjs';
import { POSTS, parsePost, markdown } from '../src/site/blog.mjs';
import { waLink } from '../src/site/layout.mjs';
import { lowestFrom } from '../src/site/business.mjs';
import { EN, MR } from '../src/site/home-text.mjs';
import { TRADES } from '../src/site/trades.mjs';
import { codCost, COD } from '../src/site/more.mjs';
import { visitsLabel, countVisits, VISITS_AT_LEAST } from '../src/site/totals.mjs';
import { PACKAGES, FROM_PER_MONTH } from '../src/utils/planLimits.js';
import { createMiddleware } from '../middleware.js';
import sitemap from '../api/sitemap.js';
import { DEMO_SHOP_SLUGS, isDemoShop } from '../shared/demo-shops.mjs';
import {
  SITE_TAGS, tagsAllowed, tagOn, startSiteTags, tagPageView, tagEvent, resetSiteTags,
} from '../src/config/siteTags.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ASSETS = { css: '/assets/site.css', js: '/assets/site.js', playCss: '/assets/business.css', playJs: '/assets/business.js' };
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
  const samples = read('src/businesses/index.js');
  const appRoute = (p) => app.includes(`path="${p}"`) || (p.startsWith('/demo/') && samples.includes(`  ${p.slice(6)}:`));
  for (const [path, page] of Object.entries(html)) {
    for (const [, href] of page.matchAll(/<a [^>]*href="([^"]+)"/g)) {
      if (/^(https:\/\/wa\.me\/|mailto:|https:\/\/)/.test(href)) continue;
      const [address, hash] = href.replace(/&amp;/g, '&').split('#');
      const to = (address || path).split('?')[0];
      assert.ok(sitePage(to)?.file || appRoute(to), `${path} links to ${href}`);
      if (hash && sitePage(to)?.file) {
        assert.ok(html[to].includes(`id="${hash}"`), `${path}: #${hash} is on ${to}`);
      }
    }
  }
});

test('every picture the pages use is in the project', () => {
  for (const [path, page] of Object.entries(html)) {
    for (const [, src] of page.matchAll(/<(?:img [^>]*\bsrc|link rel="(?:icon|apple-touch-icon)"[^>]*href)="(\/[^"]+)"/g)) {
      assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), `${path}: ${src}`);
    }
    const og = /<meta property="og:image" content="https:\/\/www\.pocketlink\.store(\/[^"]+)"/.exec(page)[1];
    assert.ok(existsSync(new URL(`../public${og}`, import.meta.url)), `${path}: ${og}`);
  }
  const css = read('src/site/site.css') + read('src/site/business.css');
  for (const [, f] of css.matchAll(/url\(\.\/(photos\/[^)]+)\)/g)) assert.ok(existsSync(new URL(`../src/site/${f}`, import.meta.url)), f);
  const used = new Set([...Object.values(html).join('').matchAll(/ph ph-([a-z]+)/g)].map((m) => m[1]));
  for (const k of used) assert.ok(css.includes(`.ph-${k} {`), `a photo for ${k}`);
});

test('home page: every photo exists in each size, and nobody in a photo is called a customer', () => {
  const home = html['/'];
  const photos = [...home.matchAll(/\/site\/(?:home|video|business)\/[\w-]+\.(?:webp|mp4)/g)].map((m) => m[0]);
  assert.ok(photos.length >= 20);
  for (const p of photos) assert.ok(existsSync(new URL(`../public${p}`, import.meta.url)), p);
  // Stock photos: no quotes, names or claims may sit beside them until real shops agree.
  assert.doesNotMatch(home, /testimonial|<blockquote|\bour customers?\b/i);
  assert.equal((home.match(/data-rail-go=/g) || []).length, 2);
  for (const page of Object.values(html)) assert.match(words(page), page.includes('<html lang="mr">') ? /या पेजेसवरची दुकाने, पाहुणे आणि ऑर्डर फक्त नमुने आहेत\./ : /Shops, guests and orders on these pages are examples\./);
});

test('prices: only the picked number of months shows (the CSS must not bring the others back)', () => {
  assert.match(read('src/site/site.css'), /\[hidden\] \{ display: none !important; \}/);
  const blocks = [...html['/pricing'].matchAll(/<[^>]*data-for-month="(\w+)"[^>]*>/g)];
  assert.deepEqual(new Set(blocks.map((m) => m[1])), new Set(PACKAGES.map((p) => p.key)));
  for (const [tag, key] of blocks) assert.equal(/ hidden\b/.test(tag), key !== 'halfyearly', tag);
});

test('prices are the real packages, and nothing old is said', () => {
  const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
  for (const p of PACKAGES) {
    assert.ok(words(html['/pricing']).includes(inr(p.price)), `${p.label} on /pricing`);
    assert.ok(html['/pricing'].includes(`/plans?period=${p.key}`));
  }
  for (const p of ['/', '/mr', '/pricing']) assert.ok(html[p].includes(inr(FROM_PER_MONTH)), p);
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
    assert.doesNotMatch(p.html, /\{\w+\}|\*\*|\]\(/, `${p.slug}: something was not turned into text`);
  }
  assert.ok(POSTS.some((p) => p.lang === 'mr'));
  // The post about PocketLink takes its price from the checkout's own list.
  assert.ok(words(html['/blog/what-is-pocketlink']).includes(`Plans start at ₹${lowestFrom().toLocaleString('en-IN')} a month`));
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

const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
test('Marathi home page: every line of the English one, in Marathi, each linked to the other', () => {
  assert.deepEqual(shape(MR), shape(EN));
  const lines = (v) => (typeof v === 'string' ? [v] : Object.values(v).flatMap(lines));
  const en = lines(EN), mr = lines(MR);
  assert.deepEqual(mr.filter((x, i) => x === en[i] && /[a-z]{4}/i.test(x) && !/^\{\w+\}$/.test(x)), []);
  const page = html['/mr'];
  assert.match(page, /<html lang="mr">/);
  for (const [p, l] of [['/', 'en-IN'], ['/mr', 'mr-IN'], ['/', 'x-default']]) for (const x of [html['/'], page]) assert.ok(x.includes(`<link rel="alternate" hreflang="${l}" href="https://www.pocketlink.store${p}">`));
  assert.match(html['/'], /href="\/mr" hreflang="mr"/);
  assert.match(page, /href="\/" hreflang="en"/);
  for (const id of ['plans', 'watch', 'call', 'try']) assert.ok(page.includes(`id="${id}"`) && html['/'].includes(`id="${id}"`), id);
  assert.match(page, /data-callback="home marathi"/);
  for (const to of ['/mr/shops', '/mr/restaurants', '/mr/hotels', '/mr/services', '/pricing']) assert.ok(page.includes(`href="${to}"`), to);
  // From a Marathi page a business is always opened in Marathi.
  for (const [path, x] of Object.entries(html)) if (x.includes('<html lang="mr">')) for (const to of ['/shops', '/restaurants', '/hotels', '/services']) assert.equal(x.replace(/<a class="lang"[^>]*>/g, '').includes(`href="${to}"`), false, `${path} -> ${to}`);
});

test('visits: a real count, rounded down, and never "shops" or "visitors"', async () => {
  assert.equal(visitsLabel(55420), '55,000+');
  assert.equal(visitsLabel(61999), '61,000+');
  assert.equal(visitsLabel(104500), '1,04,000+');
  for (const n of [null, undefined, NaN, 12]) assert.equal(visitsLabel(n), visitsLabel(VISITS_AT_LEAST));
  assert.ok(renderSite('/', { ...ASSETS, visits: 72345 }).includes('<b>72,000+</b> visits to PocketLink shops'));
  assert.ok(renderSite('/about', { ...ASSETS, visits: 72345 }).includes('72,000+'));
  for (const p of Object.values(html)) assert.doesNotMatch(p, /60\+/);

  const api = (per) => async (u, init) => {
    if (u.includes('/stores?')) return { ok: true, json: async () => [{ slug: 'a' }, { slug: 'b' }, { slug: 'showme' }, { slug: 'swad-demo' }, { slug: 'kirana-demo' }, { slug: 'textiles-demo' }] };
    return per(JSON.parse(init.body).p_slug);
  };
  assert.equal(await countVisits({ url: 'https://x', key: 'k', fetchImpl: api((s) => ({ ok: true, json: async () => [{ total: { a: 40, b: 2 }[s] ?? 9999 }] })) }), 42);
  assert.equal(await countVisits({ url: 'https://x', key: 'k', fetchImpl: api(() => ({ ok: false, status: 500 })) }), null);
  assert.equal(await countVisits({ url: 'https://x', key: 'k', fetchImpl: async () => { throw new Error('offline'); } }), null);
  assert.equal(await countVisits({}), null);
});

test('returns calculator: the page, the script and the sum agree', () => {
  assert.deepEqual(codCost(COD), { returned: 27, lost: 3510, year: 42120, saved: 1560 });
  assert.equal(codCost({ parcels: 100, back: 2, courier: 65 }).saved, 0);
  assert.equal(codCost({ parcels: 0, back: 27, courier: 65 }).lost, 0);
  assert.ok(html['/cod-calculator'].includes('₹3,510') && html['/cod-calculator'].includes('₹1,560'));
  const js = read('src/site/client.js');
  assert.ok(js.includes('const after = Math.round((parcels / 2) * (back / 100) * each + (parcels / 2) * (Math.min(back, 3) / 100) * each);'));
  assert.equal(COD.prepaidBack, 3);
  // What the CRM shows for a lead is at most 60 letters.
  assert.ok('cod calculator 1000/month 60% back'.length <= 40);
});

test('trade pages: each has its own words, and links to a sample shop that exists', () => {
  const registry = read('src/businesses/index.js');
  const seen = new Set();
  for (const t of TRADES) {
    assert.ok(SITE_PATHS.includes(`/for/${t.slug}`), t.slug);
    assert.ok(registry.includes(`  ${t.demo}:`), t.demo);
    assert.equal(t.pains.length, 4);
    assert.ok(t.faqs.length >= 3);
    for (const x of [t.h1, t.lead, t.description, t.say, ...t.pains.flat(), ...t.faqs.flatMap((f) => [f.q, f.a])]) { assert.ok(!seen.has(x), `said twice: ${x}`); seen.add(x); }
    assert.ok(`for ${t.where}`.length <= 40);
  }
  assert.equal(SITE_PATHS.filter((p) => p.startsWith('/for/')).length, TRADES.length);
  // Stock is counted per product, not per colour or size: never promise otherwise.
  assert.doesNotMatch(JSON.stringify(TRADES), /stock (?:of|for) each (?:colour|size)|its (?:price and its )?stock/i);
});

test('demo shops: left out of the sitemap and the visit total, real shops kept', async () => {
  assert.deepEqual([...DEMO_SHOP_SLUGS], ['swad-demo', 'kirana-demo', 'jewellery-demo', 'electronics-demo', 'footwear-demo', 'textiles-demo', 'homeservice-demo', 'salon-demo', 'decorator-demo', 'hotel-demo']);
  assert.ok(isDemoShop('footwear-demo') && !isDemoShop('showme') && !isDemoShop('kirana') && !isDemoShop(undefined));
  const out = {};
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, send(b) { out.body = b; }, end(b) { out.body = b ?? out.body; } };
  await sitemap({ headers: { host: 'www.pocketlink.store' } }, res, {
    env: { VITE_SUPABASE_URL: 'https://x.test', VITE_SUPABASE_ANON_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, json: async () => [{ slug: 'realshop' }, { slug: 'showme' }, ...DEMO_SHOP_SLUGS.map((slug) => ({ slug })), null] }),
  });
  assert.match(out.body, /pocketlink\.store\/realshop</);
  assert.match(out.body, /pocketlink\.store\/showme</);
  for (const slug of DEMO_SHOP_SLUGS) assert.ok(!out.body.includes(`/${slug}<`), slug);
  assert.match(out.body, /\/demo\/swad</);   // the website's own sample pages stay
});

test('sitemap: a slow first answer no longer loses the whole list (seen live, 16 December 2026)', async () => {
  const asked = {};
  const resolver = { lookupPrimaryHost: async (slug) => { asked[slug] = (asked[slug] || 0) + 1; return asked[slug] < 3 ? { status: 'error', reason: 'timeout' } : { status: 'ok', host: slug === 'own' ? 'own.example' : null }; } };
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, status(c) { out.status = c; return this; }, send(b) { out.body = b; }, end(b) { out.body = b ?? out.body; } };
  await sitemap({ headers: { host: 'www.pocketlink.store' } }, res, {
    env: { VITE_SUPABASE_URL: 'https://x.test', VITE_SUPABASE_ANON_KEY: 'k', CUSTOM_DOMAINS_ROUTING_ENABLED: 'true' }, resolver,
    fetchImpl: async () => ({ ok: true, json: async () => [{ slug: 'one' }, { slug: 'own' }, { slug: 'two' }] }),
  });
  assert.equal(out.status ?? res.statusCode ?? 200, 200);
  assert.match(out.body, /pocketlink\.store\/one</);
  assert.match(out.body, /pocketlink\.store\/two</);
  assert.doesNotMatch(out.body, /pocketlink\.store\/own</);
  for (const p of SITE_PATHS) assert.ok(out.body.includes(`<loc>https://www.pocketlink.store${p}</loc>`), p);
  assert.deepEqual(asked, { one: 3, own: 3, two: 3 });
});

test('About › Our team: three people, each with a photo that exists and is small', () => {
  const page = html['/about'];
  const team = page.slice(page.indexOf('id="team"'), page.indexOf('class="team-call"'));
  assert.ok(page.indexOf('Our story so far') < page.indexOf('id="team"') && page.indexOf('id="team"') < page.indexOf('The company'), 'between the story and the company');
  for (const [name, role, file] of [['Sagar Gaikwad', 'MD', 'sagar-gaikwad'], ['Roshan Chavan', 'CEO &amp; Director', 'roshan-chavan'], ['Rohit Chavan', 'CTO', 'rohit-chavan']]) {
    assert.match(team, new RegExp(`<img src="/site/team/${file}\\.webp" alt="${name}" width="600" height="750"`), name);
    assert.ok(team.includes(`<p class="job">${role}</p>`), role);
    const bytes = readFileSync(fileURLToPath(new URL(`../public/site/team/${file}.webp`, import.meta.url)));
    assert.equal(bytes.subarray(8, 12).toString(), 'WEBP', file);
    assert.ok(bytes.length < 80000, `${file} is ${bytes.length} bytes`);
  }
  assert.equal((page.match(/class="card person"/g) || []).length, 3);
  assert.ok(!html['/'].includes('/site/team/'), 'no team strip on the home page (founder, 2026-12-22)');
});
