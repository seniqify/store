// "55,000+ visits to PocketLink shops": the real total, counted when the site is
// built. It uses the same public counter a shop's own page shows its owner
// (get_store_view_stats). One device counts once a day per shop, so this is
// VISITS, not different people: say "visits", never "visitors".
//
// If the count cannot be read during a build, the last known figure is shown.
import { DEMO_SHOP_SLUGS } from '../../shared/demo-shops.mjs';

export const VISITS_AT_LEAST = 55000;               // 55,420 on 16 December 2026, demo shops left out
// Left out: PocketLink's own test shop and the sales demo shops.
const DEMO_SHOPS = new Set(['showme', ...DEMO_SHOP_SLUGS]);

/** 55420 -> "55,000+". Rounded down, and never below the last known figure. */
export const visitsLabel = (n) => `${(Math.floor(Math.max(Number(n) || 0, VISITS_AT_LEAST) / 1000) * 1000).toLocaleString('en-IN')}+`;

/** The total over every public shop, or null when any part of it cannot be read. */
export async function countVisits({ url, key, fetchImpl = globalThis.fetch, withinMs = 15000 } = {}) {
  if (!url || !key) return null;
  const signal = AbortSignal.timeout(withinMs);
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    const r = await fetchImpl(`${url}/rest/v1/stores?select=slug`, { headers, signal });
    if (!r.ok) return null;
    const slugs = (await r.json()).map((s) => s.slug).filter((s) => s && !DEMO_SHOPS.has(s));
    let total = 0;
    for (let i = 0; i < slugs.length; i += 8) {
      const part = await Promise.all(slugs.slice(i, i + 8).map(async (p_slug) => {
        const x = await fetchImpl(`${url}/rest/v1/rpc/get_store_view_stats`, { method: 'POST', headers, signal, body: JSON.stringify({ p_slug }) });
        if (!x.ok) throw new Error(`views ${x.status}`);
        const j = await x.json();
        const n = Number((Array.isArray(j) ? j[0] : j)?.total);
        if (!Number.isFinite(n)) throw new Error('views: no total');
        return n;
      }));
      total += part.reduce((a, b) => a + b, 0);
    }
    return total;
  } catch { return null; }
}
