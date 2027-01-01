// The product list for Google Merchant Center and Meta Commerce Manager:
//   /{slug}/products.xml        for Google    (vercel.json sends both here)
//   /{slug}/products-meta.xml   for Meta
// Only for a shop that has the App store's "Google and Instagram shop list" switched
// on. Built by shared/product-feed.mjs. The products link to the shop's own domain once
// it is live. On a merchant's own domain only that store's list is served, never cached
// (api/_storeImageGuard.js, the same check as the store images and the manifest).
import { createStoreImageGuard, noStore } from './_storeImageGuard.js';
import { routingEnabled } from './_hosts.js';
import { resolverFromEnv } from './_resolve.js';
import { productFeed } from '../shared/product-feed.mjs';
import { appsOf } from '../src/apps/apps.mjs';

export const config = { runtime: 'edge' };

const PL = 'https://www.pocketlink.store';
const answer = (body, status, cache, type = 'text/plain; charset=utf-8') => new Response(body, { status, headers: { 'Content-Type': type, 'Cache-Control': cache, 'X-Robots-Tag': 'noindex' } });
const none = () => answer('There is no product list at this address.', 404, 'no-store');
const later = () => answer('Please try again in a few minutes.', 503, 'no-store');

export async function feed(req, { env = process.env, fetchImpl = globalThis.fetch, guard = createStoreImageGuard({ env }), resolver = resolverFromEnv(env), now = new Date() } = {}) {
  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  if (!slug) return none();
  const { refused, merchantHost } = await guard(req, slug);
  if (refused) return refused;

  // A list that cannot be read is "try again", never an empty list: an empty one
  // would take every product of the shop off Google.
  let row;
  try {
    const key = env.VITE_SUPABASE_ANON_KEY;
    const r = await fetchImpl(`${env.VITE_SUPABASE_URL}/rest/v1/stores?slug=eq.${slug}&select=config:public_config,admin_status&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    if (!r.ok) return later();
    [row] = await r.json();
  } catch { return later(); }
  if (!row?.config || row.admin_status || !appsOf(row.config, { now })['product-feed']) return none();

  let storeBase = `${PL}/${slug}`;
  if (routingEnabled(env)) {
    const own = await resolver.lookupPrimaryHost(slug);
    if (own.status !== 'ok') return later();
    if (own.host) storeBase = `https://${own.host}`;
  }
  const res = answer(productFeed(row.config, { storeBase, origin: PL, meta: url.searchParams.get('for') === 'meta', now }), 200, 'public, s-maxage=900', 'application/xml; charset=utf-8');
  return merchantHost ? noStore(res) : res;
}
export default (req) => feed(req);
