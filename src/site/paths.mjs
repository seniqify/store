// The public website's addresses (founder's mockup, 2026-12-12). PURE and tiny:
// the edge middleware imports it, so nothing heavy goes here.
//
// The website is ready-made HTML, written at build time into dist/site/ (see
// vite.config.js), not the app: it opens fast from an ad and search engines
// read it as it is. The middleware serves each address from its file.
export const SITE_PAGES = Object.freeze({
  '/': 'home', '/pricing': 'pricing', '/product': 'product',
  // One page per kind of business (business.mjs), in English and Marathi.
  '/shops': 'shops', '/restaurants': 'restaurants', '/hotels': 'hotels', '/services': 'services',
  '/mr/shops': 'shops-mr', '/mr/restaurants': 'restaurants-mr', '/mr/hotels': 'hotels-mr', '/mr/services': 'services-mr',
  '/meta-partner': 'meta-partner', '/about': 'about', '/contact': 'contact', '/blog': 'blog',
  '/mr': 'home-mr', '/cod-calculator': 'cod-calculator',
  // One page per trade (trades.mjs).
  '/for/saree-shops': 'for-saree-shops', '/for/sweet-shops': 'for-sweet-shops', '/for/kirana-shops': 'for-kirana-shops',
  '/for/jewellery-shops': 'for-jewellery-shops', '/for/homemade-food': 'for-homemade-food', '/for/salons': 'for-salons',
});

// Newest first. Each one is src/site/blog/<slug>.md
export const BLOG_SLUGS = Object.freeze([
  'price-products-for-online-selling',
  'own-shop-or-marketplace',
  'san-2027-vikri-calendar',
  'build-a-brand-small-shop',
  'what-is-pocketlink',
  'sell-on-whatsapp-guide',
  'stop-cod-parcels-coming-back',
  'whatsapp-var-online-dukan',
  'upi-razorpay-or-cod',
  'instagram-followers-to-orders',
  'qr-menu-table-ordering',
  'cod-parcel-parat-ka-yetat',
  'product-photos-with-a-phone',
]);

// Addresses that moved. "See how your page looks" (/business#hotel) became one
// page per business; the browser keeps the #hotel, and the home page has it.
const MOVED = Object.freeze({ '/business': '/' });

/** '/pricing/' and '/pricing' are one page. */
const trim = (path) => (path.length > 1 ? path.replace(/\/+$/, '') || '/' : path);

/**
 * Where an address is served from: { file } for a page, { redirect } for the
 * same page with a slash at the end or a page that moved, { missing: true } for
 * a blog post that does not exist, or null when it is not the website's (a shop,
 * the app).
 */
export function sitePage(pathname) {
  const path = trim(String(pathname || ''));
  if (Object.hasOwn(MOVED, path)) return { redirect: MOVED[path] };
  const post = path.startsWith('/blog/') ? path.slice(6) : null;
  const file = Object.hasOwn(SITE_PAGES, path) ? `/site/${SITE_PAGES[path]}.html`
    : post !== null && BLOG_SLUGS.includes(post) ? `/site/blog/${post}.html` : null;
  if (file) return path === pathname ? { file } : { redirect: path };
  return post !== null ? { missing: true } : null;
}

/** Every address, for the sitemap. */
export const SITE_PATHS = Object.freeze([...Object.keys(SITE_PAGES), ...BLOG_SLUGS.map((s) => `/blog/${s}`)]);
