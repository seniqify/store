// The app a page installs as (app install + order alerts, 20 December 2026).
// Pure: api/manifest.js serves these, the tests read them.
//
//   manage   the shop owner's dashboard: "PocketLink", PocketLink's icon,
//            opening /{slug}/manage, with shortcuts on a long press
//   waiter   a restaurant waiter's phone: "Waiter", opening /{slug}/waiter
//   team     the phone of a hotel's staff: "Team", opening /{slug}/team
//   shop     a customer's copy of one shop: its name, its colour, its own icon
//            (api/app-icon), opening the shop. On a merchant's own domain the
//            shop is the whole site, so its base is '' (the root).

const HEX = /^#[0-9a-fA-F]{6}$/;
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** What fits under an icon (about 12 letters): the name, else its first words. */
export function shortName(name) {
  const n = clean(name, 45);
  if (n.length <= 12) return n;
  let out = '';
  for (const w of n.split(' ')) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > 12) break;
    out = next;
  }
  return out || n.slice(0, 12);
}

const PL_ICONS = [
  { src: '/pocketlink-app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/pocketlink-app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/pocketlink-app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
];

export function manageManifest(slug, cfg = {}) {
  const shop = clean(cfg?.businessName, 40) || slug;
  const base = `/${slug}/manage`;
  const sc = (name, tab) => ({ name, short_name: name, url: `${base}?tab=${tab}`, icons: [{ src: '/pocketlink-app-192.png', sizes: '192x192', type: 'image/png' }] });
  return {
    id: base,
    name: `PocketLink · ${shop}`,
    short_name: 'PocketLink',
    description: `${shop}: orders, payments and delivery in one place.`,
    start_url: `${base}?source=app`,
    scope: base,
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#065f46',
    icons: PL_ICONS,
    shortcuts: [sc('New orders', 'orders'), sc('Add a product', 'products'), sc('Payments', 'payments'), sc('Delivery', 'delivery')],
  };
}

export const waiterManifest = (slug, cfg) => staffManifest(slug, cfg, 'waiter', 'Waiter', 'orders to check, dishes to serve and tables.');
export const teamManifest = (slug, cfg) => staffManifest(slug, cfg, 'team', 'Team', 'rooms, housekeeping, spa and activities.');
function staffManifest(slug, cfg, page, name, words) {
  const shop = clean(cfg?.businessName, 40) || slug;
  const base = `/${slug}/${page}`;
  return {
    id: base,
    name: `${name} · ${shop}`,
    short_name: name,
    description: `${shop}: ${words}`,
    start_url: `${base}?source=app`,
    scope: base,
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#065f46',
    icons: PL_ICONS,
  };
}

export function shopManifest(slug, cfg = {}, base = `/${slug}`) {
  const name = clean(cfg?.businessName, 45) || slug;
  const color = HEX.test(cfg?.theme?.primary || '') ? cfg.theme.primary : '#0d9488';
  const icon = (size, maskable) => ({
    src: `/api/app-icon?slug=${encodeURIComponent(slug)}&size=${size}${maskable ? '&maskable=1' : ''}`,
    sizes: `${size}x${size}`, type: 'image/png', purpose: maskable ? 'maskable' : 'any',
  });
  const root = base || '/';
  return {
    id: root,
    name,
    short_name: shortName(name),
    description: clean(cfg?.tagline, 120) || `Order from ${name}.`,
    start_url: `${root}?source=app`,
    scope: root,
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: color,
    icons: [icon(192, false), icon(512, false), icon(512, true)],
  };
}
