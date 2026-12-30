// Shared SEO helpers for the render function. Pure string/JSON builders — no I/O.
import { categoryLinkId } from './_categoryLink.js';
import { isSoldOut } from '../src/utils/stockCount.js';
import { noBar } from '../shared/bar.mjs';
// (Underscore prefix tells Vercel this is a helper, not a routable function.)

export function esc(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absImage(src, origin) {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('http')) return src;       // Supabase storage / external
  if (src.startsWith('/')) return origin + src; // site-relative
  return null;                                  // data: URLs etc. — skip
}

// Short, stable token over the fields that change the dynamic /api/og card.
// Appended to the og:image URL so a logo/name/brand edit yields a NEW image URL
// — which busts the CDN cache and prompts scrapers to re-fetch the fresh card.
function ogToken(config) {
  const basis = [
    config.logo, config.logoEmoji, config.businessName,
    config.tagline, config.theme && config.theme.primary,
  ].join('|');
  let h = 0;
  for (let i = 0; i < basis.length; i++) h = (Math.imul(h, 31) + basis.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const TYPE_SCHEMA = {
  restaurant: 'Restaurant',
  hotel:      'LodgingBusiness',
  service:    'LocalBusiness',
  product:    'Store',
};


// ── Store page ────────────────────────────────────────────────────────────────
// `rating` (optional) = { avg, count } from approved reviews → drives the
// star rich result in Google when there's at least one real review.
// `section` is the store's own category when the URL is /{slug}/c/{id}. A link
// whose whole purpose is being shared must preview as what it actually opens —
// "Masalas — Royal Foods & Spices", not the generic shop card — or it reads as a
// stray link and nobody taps it.
// `item` is a single product when the URL is /{slug}/p/{id}. Product links are
// shared more than any other kind — a seller sends one item to a customer — and
// until now they previewed as the whole shop, so the customer saw a generic card
// instead of the thing being sold.
//
// Two bases, kept apart on purpose:
//   origin     the site serving the page: site-relative images, the /api/og card,
//              the marketplace breadcrumb.
//   storeBase  where THIS store lives, with no trailing slash: the canonical,
//              og:url, JSON-LD url/@id and the store breadcrumb. Defaults to
//              {origin}/{slug}, the only form that exists today. A verified custom
//              domain will be passed here instead (e.g. https://brand.com), and
//              product/category URLs follow it as {storeBase}/p/{id},
//              {storeBase}/c/{id} — the shapes src/utils/storeUrls.js builds.
// `marketplace` false (a merchant's own domain): no PocketLink Marketplace
// breadcrumb and no marketplace link — that domain never leads to other shops.
export function storeSeo(config, slug, origin, rating = null, section = null, item = null, { storeBase = `${origin}/${slug}`, marketplace = true } = {}) {
  config = noBar(config);
  const name    = config.businessName || 'Local business';
  const cat     = config.category || '';
  const city    = config.city || '';
  const tagline = (config.tagline || `Order from ${name} on WhatsApp.`).trim();

  let title = name;
  if (item) title = `${item.name} — ${name}`;
  else if (section) title = `${section.label} — ${name}`;
  else if (cat && city) title = `${name} — ${cat} in ${city}`;
  else if (city)   title = `${name} in ${city}`;
  else if (cat)    title = `${name} — ${cat}`;
  // A hotel or lodge (config.stay, src/utils/stay.js): the page books rooms.
  const hotel = config.stay?.on === true && !item && !section;
  if (hotel) title = city ? `${name} in ${city}` : name;
  title += hotel ? ' | Book a room' : ' | Order on WhatsApp';

  // Build a description that's UNIQUE per store even when the owner never wrote
  // a custom tagline (otherwise every page gets a near-identical meta description
  // → Google treats them as duplicates). Lead with the tagline when it's real,
  // else with name + category + city, then fold in a few product names.
  // For a category link, describe THAT category's products — the whole point of
  // the link is that it is narrower than the shop.
  const allProducts = Array.isArray(config.products) ? config.products : [];
  const scoped = section
    ? allProducts.filter((p) => p && p.category === section.id)
    : allProducts;
  const productNames = scoped.map((p) => p && p.name).filter(Boolean);
  const sample = productNames.slice(0, 4).join(', ');
  const genericTagline = !config.tagline
    || /order\s+(from|on|via).*whatsapp/i.test(config.tagline)
    || /just a message away/i.test(config.tagline);
  // A product preview should read like a price tag, not a shop description: what
  // it is, what it costs, who sells it.
  const itemPrice = item && item.price != null && Number(item.price) > 0 ? Number(item.price) : null;
  const lead = item
    ? `${item.name}${itemPrice ? ` — ₹${itemPrice.toLocaleString('en-IN')}` : ''}. ${(item.description && String(item.description).trim()) || `From ${name}${city ? ` in ${city}` : ''}.`}`
    : section
    ? `${section.label} from ${name}${city ? ` in ${city}` : ''}.`
    : genericTagline
      ? `${name}${cat ? ` — ${cat}` : ''}${city ? ` in ${city}` : ''}.`
      : tagline.replace(/\.?$/, '.');
  const kinds = hotel && Array.isArray(config.stay.types) ? config.stay.types.filter((t) => t && Number(t.price) > 0) : [];
  const description = hotel ? [
    genericTagline ? `Rooms at ${name}${city ? `, ${city}` : ''}.` : tagline.replace(/\.?$/, '.'),
    kinds.length ? `${kinds.slice(0, 4).map((t) => t.name).join(', ')}. From ₹${Math.min(...kinds.map((t) => Number(t.price))).toLocaleString('en-IN')} a night.` : '',
    'See which rooms are free and book on this page.',
  ].filter(Boolean).join(' ').slice(0, 300) : [
    lead,
    // On a product page the other products are noise — the reader is looking at
    // one thing.
    item || !sample ? '' : `Shop ${sample}${productNames.length > 4 ? ' & more' : ''}.`,
    'Order directly on WhatsApp — no app needed.',
  ].filter(Boolean).join(' ').slice(0, 300);
  const url = item ? `${storeBase}/p/${item.id}`
    : section ? `${storeBase}/c/${categoryLinkId(section)}`
    : storeBase;
  // For a category, a photo of something IN that category beats the shop cover —
  // it shows what the link opens. Otherwise the owner's cover photo wins, and
  // failing that a dynamic branded card (their logo/emoji + name + brand colour,
  // rendered by /api/og) — never the generic PocketLink image, so every shared
  // link looks shop-specific.
  const focusImage = item
    ? absImage(item.image, origin)
    : section
      ? absImage(scoped.find((p) => p && p.image)?.image, origin)
      : null;
  const image = focusImage
    || absImage(config.coverImage, origin)
    || `${origin}/api/og?slug=${encodeURIComponent(slug)}&v=${ogToken(config)}`;
  const wa    = String(config.whatsappNumber || '').replace(/\D/g, '');
  const products = Array.isArray(config.products) ? config.products.slice(0, 40) : [];

  const hasRating = rating && rating.count > 0 && rating.avg > 0;

  const business = {
    '@type': (config.stay?.on === true && TYPE_SCHEMA.hotel) || TYPE_SCHEMA[config.businessType] || 'LocalBusiness',
    '@id': `${url}#business`,
    name,
    description,
    url,
    image,
    areaServed: city || 'India',
    priceRange: '₹₹',
    ...(wa ? { telephone: `+${wa}` } : {}),
    ...((config.address || city || config.state)
      ? { address: {
            '@type': 'PostalAddress',
            ...(config.address ? { streetAddress: config.address } : {}),
            ...(city ? { addressLocality: city } : {}),
            ...(config.state ? { addressRegion: config.state } : {}),
            addressCountry: 'IN',
          } }
      : {}),
    ...(hasRating
      ? { aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: String(rating.avg),
            reviewCount: String(rating.count),
            bestRating: '5', worstRating: '1',
          } }
      : {}),
  };

  // Product nodes — each with its OWN offers, so they're valid product snippets
  // (a Product without offers/review/rating is rejected). Variant products use an
  // AggregateOffer (low→high). Products with no determinable price are skipped
  // rather than emitted as invalid (price-less Products can't be a rich result).
  const avail = (p) => (isSoldOut(p) ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock');
  // Shipping is a store-level flat charge (free when 0). Attaching it to every
  // Offer is what lets these pages qualify as Google "merchant listings".
  const shipCharge = Number(config.cart && config.cart.shippingCharge) || 0;
  const shippingDetails = {
    '@type': 'OfferShippingDetails',
    shippingRate: { '@type': 'MonetaryAmount', value: String(shipCharge), currency: 'INR' },
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' },
  };
  function productNode(p) {
    if (!p || !p.name) return null;
    const img  = absImage(p.image, origin);
    const opts = p.variants && Array.isArray(p.variants.options) ? p.variants.options : null;
    let offers = null;
    if (opts && opts.length) {
      const prices = opts.map((o) => Number(o.price)).filter((n) => !Number.isNaN(n) && n > 0);
      if (prices.length) {
        offers = {
          '@type': 'AggregateOffer',
          lowPrice: String(Math.min(...prices)),
          highPrice: String(Math.max(...prices)),
          offerCount: String(prices.length),
          priceCurrency: 'INR',
          availability: avail(p),
          shippingDetails,
        };
      }
    } else if (p.price != null && Number(p.price) > 0) {
      offers = { '@type': 'Offer', price: String(p.price), priceCurrency: 'INR', availability: avail(p), url, shippingDetails };
    }
    if (!offers) return null;   // no price → not a valid product snippet
    // description + brand round out the snippet. brand doubles as the "global
    // identifier" Google asks for (small shops have no GTIN/barcode). Fall back
    // to a store-specific line so the field is never empty.
    const description = ((p.description && String(p.description).trim())
      || `${p.name} from ${name}${city ? ` in ${city}` : ''}. Order on WhatsApp — no app needed.`).slice(0, 500);
    return {
      '@type': 'Product',
      name: p.name,
      ...(img ? { image: img } : {}),
      description,
      brand: { '@type': 'Brand', name },
      offers,
    };
  }
  // A product page describes ONE product, a category page the products in it,
  // and the shop page everything. Emitting the whole catalogue on a product page
  // buries the item the URL is actually about.
  const nodeSource = item ? [item] : section ? scoped : products;
  const productNodes = nodeSource.slice(0, 30).map(productNode).filter(Boolean);

  // Breadcrumb: Marketplace → this store → (category or product), so Google can
  // show a trail that matches the URL.
  const trail = [
    ...(marketplace ? [{ '@type': 'ListItem', position: 1, name: 'PocketLink Marketplace', item: `${origin}/marketplace` }] : []),
    { '@type': 'ListItem', position: marketplace ? 2 : 1, name, item: storeBase },
  ];
  if (section) trail.push({ '@type': 'ListItem', position: trail.length + 1, name: section.label, item: url });
  if (item)    trail.push({ '@type': 'ListItem', position: trail.length + 1, name: item.name, item: url });
  const breadcrumb = { '@type': 'BreadcrumbList', itemListElement: trail };

  const ld = { '@context': 'https://schema.org', '@graph': [business, ...productNodes, breadcrumb] };

  return { title, description, url, image, ld, name, city, cat, tagline, wa, products, rating: hasRating ? rating : null, storeBase, marketplace };
}

export function storeBody(config, slug, origin, seo) {
  const wa = seo.wa ? `https://wa.me/${seo.wa}` : (seo.storeBase || `${origin}/${slug}`);
  const items = seo.products
    .map((p) => `<li>${esc(p.name)}${p.price ? ` — ₹${esc(p.price)}` : ''}</li>`)
    .join('');
  const sub = [seo.cat, seo.city].filter(Boolean).join(' · ');
  return `<main style="max-width:680px;margin:0 auto;padding:24px;font-family:system-ui,-apple-system,sans-serif;color:#111">
  <h1>${esc(seo.name)}</h1>
  <p>${esc(seo.tagline)}</p>
  ${sub ? `<p>${esc(sub)}</p>` : ''}
  ${seo.rating ? `<p>Rated ${esc(seo.rating.avg)} out of 5 by ${esc(seo.rating.count)} customer${seo.rating.count === 1 ? '' : 's'}.</p>` : ''}
  ${config.address ? `<p>${esc(config.address)}</p>` : ''}
  <p><a href="${esc(wa)}">Order on WhatsApp</a></p>
  ${items ? `<h2>Products</h2><ul>${items}</ul>` : ''}
  ${seo.marketplace === false ? '' : `<p><a href="${origin}/marketplace">Discover more local businesses on PocketLink</a></p>`}
</main>`;
}

// ── Marketplace page ──────────────────────────────────────────────────────────
export function marketplaceSeo(stores, origin, storeOrigin = origin) {
  const n = stores.length;
  const title = 'Discover Local Businesses Near You | PocketLink Marketplace';
  const description = `Browse ${n ? `${n}+ ` : ''}local shops, restaurants, salons and services near you and order directly on WhatsApp. No app, no login, 0% commission.`;
  const url = `${origin}/marketplace`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'PocketLink Marketplace',
    url,
    description,
    isPartOf: { '@id': 'https://www.pocketlink.store/#website' },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: n,
      itemListElement: stores.slice(0, 100).map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${storeOrigin}/${s.slug}`,
        name: (s.config && s.config.businessName) || s.slug,
      })),
    },
  };
  return { title, description, url, ld };
}

export function marketplaceBody(stores, origin) {
  const uniq = (vals) => [...new Set(vals.filter(Boolean).map((v) => String(v).trim()).filter(Boolean))];
  const cats   = uniq(stores.map((s) => s.config && s.config.category)).slice(0, 24);
  const cities = uniq(stores.map((s) => s.config && s.config.city)).slice(0, 24);
  const items = stores.slice(0, 100).map((s) => {
    const c = s.config || {};
    const meta = [c.category, c.city].filter(Boolean).join(', ');
    return `<li><a href="${origin}/${esc(s.slug)}">${esc(c.businessName || s.slug)}</a>${c.tagline ? ` — ${esc(c.tagline)}` : (meta ? ` — ${esc(meta)}` : '')}</li>`;
  }).join('');
  return `<main style="max-width:680px;margin:0 auto;padding:24px;font-family:system-ui,-apple-system,sans-serif;color:#111">
  <h1>Discover Local Businesses Near You</h1>
  <p>PocketLink is a local marketplace to browse shops, restaurants, salons and services near you and order directly on WhatsApp — no app, no login, 0% commission.</p>
  ${cats.length ? `<h2>Browse by category</h2><p>${cats.map(esc).join(' · ')}</p>` : ''}
  ${cities.length ? `<h2>Shops by city</h2><p>${cities.map(esc).join(' · ')}</p>` : ''}
  <h2>Businesses on PocketLink</h2>
  ${items ? `<ul>${items}</ul>` : '<p>No businesses listed yet. Be the first to list yours.</p>'}
  <p><a href="${origin}/">List your business free on PocketLink</a></p>
</main>`;
}
