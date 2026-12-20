// A shop's own app icon (app install + order alerts, 20 December 2026):
//   /api/app-icon?slug={slug}&size=180|192|512[&maskable=1]
// The shop's colour edge to edge, its logo (or emoji, or first letter) in the
// middle: a customer's home screen shows the shop, not PocketLink. Maskable
// icons keep the mark inside Android's safe circle. Also the icon on a
// customer's order alerts. Same merchant-domain check as /api/og.
import { ImageResponse } from '@vercel/og';
import { createStoreImageGuard, noStore } from './_storeImageGuard.js';

export const config = { runtime: 'edge' };

const guard = createStoreImageGuard();

// Public anon credentials (already shipped in the client bundle — safe to inline).
const SB = 'https://uoyqbexemoheipwrtkcz.supabase.co';
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVveXFiZXhlbW9oZWlwd3J0a2N6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2OTYzMTksImV4cCI6MjA5NTI3MjMxOX0.LWkT6EUVGuUIUE38XYGcfmn8DgAKMz3JC20bxuTCcx0';

const SIZES = new Set([180, 192, 512]);
const HEX = /^#[0-9a-fA-F]{6}$/;

function h(type, props, ...children) {
  const kids = children.flat().filter((c) => c != null && c !== false);
  return { type, props: { ...(props || {}), children: kids.length === 1 ? kids[0] : kids } };
}

export default async function handler(req) {
  const url = new URL(req.url);
  const slug = (url.searchParams.get('slug') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const asked = Number(url.searchParams.get('size'));
  const size = SIZES.has(asked) ? asked : 192;
  const maskable = url.searchParams.get('maskable') === '1';
  const { refused, merchantHost } = await guard(req, slug);
  if (refused) return refused;
  const res = await draw(slug, size, maskable);
  return merchantHost ? noStore(res) : res;
}

async function draw(slug, size, maskable) {
  let cfg = null;
  if (slug) {
    try {
      const r = await fetch(`${SB}/rest/v1/stores?slug=eq.${slug}&select=config:public_config&limit=1`,
        { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } });
      if (r.ok) cfg = (await r.json())[0]?.config || null;
    } catch { /* the letter tile below */ }
  }
  const name = String(cfg?.businessName || slug || 'Shop').trim();
  const color = HEX.test(cfg?.theme?.primary || '') ? cfg.theme.primary : '#0d9488';
  const logo = typeof cfg?.logo === 'string' && cfg.logo.startsWith('https://') ? cfg.logo : null;
  const emoji = typeof cfg?.logoEmoji === 'string' && cfg.logoEmoji.trim() ? cfg.logoEmoji.trim().slice(0, 4) : null;
  const letter = (name.match(/[\p{L}\p{N}]/u) || ['S'])[0].toUpperCase();

  // Inside Android's safe circle for maskable icons; a little larger otherwise.
  const inner = Math.round(size * (maskable ? 0.56 : 0.7));
  const mark = logo
    ? h('div', {
        style: {
          width: `${inner}px`, height: `${inner}px`, borderRadius: `${Math.round(inner * 0.22)}px`, background: '#ffffff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
        },
      }, h('img', { src: logo, width: Math.round(inner * 0.86), height: Math.round(inner * 0.86), style: { objectFit: 'contain' } }))
    : h('div', {
        style: { display: 'flex', color: '#ffffff', fontSize: `${Math.round(inner * (emoji ? 0.8 : 0.78))}px`, fontWeight: 700, lineHeight: 1 },
      }, emoji || letter);

  return new ImageResponse(
    h('div', { style: { width: `${size}px`, height: `${size}px`, display: 'flex', alignItems: 'center', justifyContent: 'center', background: color } }, mark),
    {
      width: size,
      height: size,
      emoji: 'noto',
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800' },
    },
  );
}
