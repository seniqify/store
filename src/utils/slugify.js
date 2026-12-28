/**
 * slugify — converts a business name into a clean URL slug.
 * uniqueSlug — resolves collisions by appending a counter.
 */

// These paths are used by the app itself and cannot be claimed as store slugs.
const RESERVED = new Set([
  'onboarding', 'landing', 'admin', 'api', 'login', 'dashboard',
  'demo', 'terms', 'privacy', 'manage', 'store', 'app', 'help',
  // Top-level link paths: /cart/<token> (cart reminder), /order/<token>,
  // /confirm/<token>, /review/<token>. A store with one of these names would
  // clash with them.
  'cart', 'order', 'confirm', 'review', 'o',
  // /bill/<token>: a restaurant table's bill.
  'bill',
  // /booking/<token>, /quote/<token> and /work/<key>: a service shop's booking,
  // a price asked for, a worker's list. /stay/<token>: a guest's hotel stay.
  'booking', 'quote', 'work', 'stay',
  // The public website (src/site/paths.mjs) and the app's own first words.
  'pricing', 'product', 'business', 'shops', 'restaurants', 'hotels', 'services', 'metapartner', 'about', 'contact', 'blog', 'site', 'mr', 'for', 'codcalculator',
  'start', 'plans', 'checkout', 'marketplace', 'explore', 'sell', 'register', 'hub', 'crm', 'console', 'assets',
]);

export function slugify(name) {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '')        // collapse spaces
      .replace(/[^a-z0-9]/g, '')  // strip non-alphanumeric
      .slice(0, 24) || 'store'
  );
}

export function uniqueSlug(name, existingSlugs = []) {
  const taken = new Set([...existingSlugs, ...RESERVED]);
  const base   = slugify(name);

  if (!taken.has(base)) return base;

  let i = 2;
  while (taken.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}
