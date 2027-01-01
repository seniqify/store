// Edge routing, before vercel.json and before the filesystem.
//
// Whether a host is routed as a merchant's domain is routingMode() (api/_hosts.js),
// the decision render, sitemap and the og/qr guard use too:
//   'off'     PocketLink hosts, this project's own Vercel URLs, and every custom
//             host not routed: the retired market.pocketlink.store root is 308'd
//             here (vercel.json redirects its other paths); on PocketLink's own
//             hosts the public website's pages (/, /pricing, /blog, ...) are
//             served from dist/site/; everything else falls through untouched.
//   'global'  CUSTOM_DOMAINS_ROUTING_ENABLED on: every custom host, as below.
//   'test'    the flag off, the host listed in CUSTOM_DOMAINS_ROUTING_TEST_HOSTS:
//             as below, but never indexed -- every HTML answer says noindex,
//             nofollow; robots.txt allows crawling (so the noindex is seen) but
//             names no sitemap, and /sitemap.xml is 404.
//
// A routed merchant domain (see src/utils/customDomainRoutes.js). The database
// decides which ONE store the domain serves (resolve_store_host: connected
// groups only); the path never chooses a store:
//   generic assets (/assets/*, favicon, logo, version.json)   as they are, no lookup
//   not connected / unknown                     404 "not connected", every path
//   the lookup failed or timed out              503 -- never a store, never PocketLink
//   a non-primary name of the domain            307 to the primary, same path
//   /, /p/{id}, /c/{id}                         that store (api/render)
//   /robots.txt, /sitemap.xml                   that store's own ('test': robots
//                                               without a sitemap; no sitemap)
//   /api/og, /api/qr                            only for that store's slug
//   /api/render, /api/sitemap directly, and any
//   other path to the four functions (/api/og/,
//   /api/og.js, ...)                            404 (render/sitemap: reached only
//                                               through here)
//   PocketLink pages (/manage, /start, /terms, /order/{token}, ...)
//                                               307 to PocketLink (/manage -> this
//                                               store's dashboard)
//   anything else                               404
// Nothing here trusts a request header, query value or path segment to name a
// store. Every redirect is temporary (a domain's store and primary name can
// change). Answers made here are no-store; the CDN keeps only the store's pages
// (api/render.js), under a URL that names the store the database gave (&store=),
// and this middleware runs, and asks the database, before that copy is used.
import { classifyHost, normalizeHost, routingMode } from './api/_hosts.js';
import { isCrmHost } from './src/crm/crmHost.js';
import { isAdminHost } from './src/admin/adminHost.js';
import { isStudioHost } from './src/studio/studioHost.js';
import { resolverFromEnv } from './api/_resolve.js';
import { sitePage } from './src/site/paths.mjs';
import { responses, TEST_ROBOTS } from './api/_pages.js';
import {
  storeRoute, pocketlinkTarget, isPassThrough, imageEndpointSlug,
} from './src/utils/customDomainRoutes.js';

// Every page path, plus every path to the four API functions that render or
// list store pages -- with the variants Vercel also sends to them (a trailing
// slash, ".js"). Other /api/* routes, /_vercel/* and the hashed /assets/* never
// reach the middleware, so vercel.json never falls back to the SPA for those
// three prefixes: a miss there is a plain 404. (Vercel finds a function by its
// DECODED path but matches this matcher against the raw one, so render, sitemap,
// og and qr each check a merchant's domain again themselves.)
export const config = {
  matcher: ['/((?!assets/|_vercel/|api/).*)', '/api/(render|sitemap|og|qr)(.*)'],
};


const rewrite = (target) => new Response(null, { headers: { 'x-middleware-rewrite': String(target) } });

/**
 * Hosts that are not a routed merchant's domain. The retired market.* root goes
 * to the main site. On PocketLink's own hosts (and this project's own Vercel
 * URLs) the website's pages (src/site/paths.mjs) are served from their
 * ready-made files. Everything else -- shops, the app, a custom host that is not
 * routed -- falls through untouched.
 */
function legacy(req, host, env) {
  const url = new URL(req.url);
  const { hostname, pathname } = url;
  if (hostname.startsWith('market.')) {
    return pathname === '/' ? Response.redirect('https://www.pocketlink.store/', 308) : undefined;
  }
  const page = classifyHost(host, env) === 'custom' ? null : sitePage(pathname);
  if (!page) return undefined;
  if (page.redirect) return Response.redirect(new URL(page.redirect + url.search, url).href, 308);
  if (page.missing) {
    return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Article not found | PocketLink</title></head><body style="font-family:system-ui,sans-serif;background:#061310;color:#e6efe9;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div><h1>This article is not here</h1><p><a style="color:#6ee7b7" href="/blog">See all articles</a></p></div></body></html>',
      { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return rewrite(new URL(page.file, url));
}

// A test domain may be crawled -- a crawler kept out would never see the pages'
// noindex -- but names no sitemap.
function robotsTxt(host, mode) {
  const body = mode === 'test' ? 'User-agent: *\nAllow: /\n' : `User-agent: *\nAllow: /\n\nSitemap: https://${host}/sitemap.xml\n`;
  return new Response(body, {
    status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function routeMerchantDomain(req, resolver, mode) {
  const url = new URL(req.url);
  const path = url.pathname;
  // On a merchant's domain the middleware never just lets routing continue:
  // what it allows, it rewrites to the very URL it checked. req.url has its dot
  // segments resolved (WHATWG), but Vercel goes on routing the RAW path -- so
  // /x/../favicon.svg looks like the favicon here, yet left alone it would find
  // no file and fall back to the SPA shell.
  const allow = () => rewrite(url);
  if (isPassThrough(path)) return allow();

  const robots = mode === 'test' ? TEST_ROBOTS : undefined;
  const host = normalizeHost(url.hostname);
  const r = await resolver.resolveHost(host);
  if (r.status === 'error') return responses.unavailable(robots);
  if (r.status !== 'connected') return responses.notConnected(robots);
  if (!r.isPrimary) return responses.redirect(`https://${r.primaryHost}${path}${url.search}`);

  if (path.startsWith('/api/')) {
    // Only the image endpoints, by their exact path, for this store.
    const image = path === '/api/og' || path === '/api/qr';
    return image && imageEndpointSlug(url.searchParams.get('slug')) === r.slug ? allow() : responses.notFound(robots);
  }
  if (path === '/robots.txt') return robotsTxt(host, mode);
  if (path === '/sitemap.xml') return mode === 'test' ? responses.notFound(robots) : rewrite(new URL('/api/sitemap', url));
  if (storeRoute(path)) return rewrite(new URL(`/api/render?path=${encodeURIComponent(path)}&store=${r.slug}`, url));

  const pl = pocketlinkTarget(path, url.search, r.slug);
  if (pl) return responses.redirect(pl);
  return responses.notFound(robots);
}

/**
 * crm.pocketlink.store (the Sales CRM), admin.pocketlink.store (PocketLink Admin)
 * and studio.pocketlink.store (PocketLink Studio, where the team makes App store
 * themes) are one app each and nothing else: every page is the SPA (which
 * renders only that app there), robots are told to stay out, and the four
 * store endpoints the matcher sends here (render, sitemap, og, qr) are 404 --
 * no shop is ever served on these hosts. Checked before custom-domain routing,
 * so turning that on can never treat them as a merchant's domain.
 */
function crmHost(req) {
  const { pathname } = new URL(req.url);
  if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (pathname === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /\n', { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (pathname === '/sitemap.xml') return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  // Real files (the logo, favicon, training screenshots) are served as they are;
  // every page path is the single-page app.
  if (/\.(svg|png|jpe?g|webp|gif|ico|txt|json|webmanifest|woff2?)$/i.test(pathname)) return undefined;
  return rewrite(new URL('/index.html', req.url));
}

/**
 * The middleware, given where its database lookups come from. The deployed
 * middleware (default export) uses one resolver per instance, so answers are
 * cached across requests for RESOLVE_CACHE_MS (api/_resolve.js).
 */
export function createMiddleware({ env = process.env, resolverFor = (e) => resolverFromEnv(e) } = {}) {
  let resolver = null;
  return async function middleware(req) {
    const host = normalizeHost(new URL(req.url).hostname);
    if (isCrmHost(host) || isAdminHost(host)) return crmHost(req);
    if (isStudioHost(host)) return crmHost(req);
    const mode = routingMode(host, env);
    if (mode === 'off') return legacy(req, host, env);
    return routeMerchantDomain(req, (resolver ??= resolverFor(env)), mode);
  };
}

export default createMiddleware();
