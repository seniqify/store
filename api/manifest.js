// The web app manifest for one page (app install + order alerts, 20 December 2026):
//   /api/manifest?slug={slug}&app=manage   the shop owner's PocketLink app
//   /api/manifest?slug={slug}&app=waiter   a restaurant waiter's phone
//   /api/manifest?slug={slug}&app=team     the phone of a hotel's staff
//   /api/manifest?slug={slug}&app=shop     a customer's copy of that shop
// Built by src/pwa/manifest.mjs. On a merchant's own domain only that store's
// shop manifest is served (never the dashboard or the waiter's), never cached
// (api/_storeImageGuard.js, the same check as the store images).
import { createStoreImageGuard, noStore } from './_storeImageGuard.js';
import { manageManifest, shopManifest, teamManifest, waiterManifest } from '../src/pwa/manifest.mjs';

export const config = { runtime: 'edge' };

const guard = createStoreImageGuard();

// Public anon credentials (already shipped in the client bundle — safe to inline).
const SB = 'https://uoyqbexemoheipwrtkcz.supabase.co';
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVveXFiZXhlbW9oZWlwd3J0a2N6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2OTYzMTksImV4cCI6MjA5NTI3MjMxOX0.LWkT6EUVGuUIUE38XYGcfmn8DgAKMz3JC20bxuTCcx0';

const notFound = () => new Response('{"error":"not_found"}', {
  status: 404, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

export default async function handler(req) {
  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const app = ['manage', 'waiter', 'team'].includes(url.searchParams.get('app')) ? url.searchParams.get('app') : 'shop';
  if (!slug) return notFound();
  const { refused, merchantHost } = await guard(req, slug);
  if (refused) return refused;
  if (merchantHost && app !== 'shop') return noStore(notFound());

  let cfg = null;
  try {
    const r = await fetch(`${SB}/rest/v1/stores?slug=eq.${slug}&select=config:public_config&limit=1`,
      { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
    if (r.ok) cfg = (await r.json())[0]?.config || null;
  } catch { /* answered below */ }
  if (!cfg) return merchantHost ? noStore(notFound()) : notFound();

  const body = app === 'manage' ? manageManifest(slug, cfg) : app === 'waiter' ? waiterManifest(slug, cfg) : app === 'team' ? teamManifest(slug, cfg) : shopManifest(slug, cfg, merchantHost ? '' : `/${slug}`);
  const res = new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
  return merchantHost ? noStore(res) : res;
}
