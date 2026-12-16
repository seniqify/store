// "This lead became a paying shop", told to Meta, so PocketLink's ads can look
// for more people who PAY, not only people who fill in the form.
//
// What is sent: that a sale happened, when, how much, and the number Meta
// itself gave the person's ad click (fbc) and browser (fbp). Never a name, a
// phone number, a shop or a city, not even scrambled: the privacy page promises
// it, and tests/site-meta.test.mjs holds us to it.
//
// PURE: used by the site-meta and sales-lead-in edge functions and the tests.
export const SITE_PIXEL = '1483740153932572';           // same as src/config/siteTags.js (a test compares)

// fb.<subdomain>.<time>.<click or browser number>, as Meta writes it.
const FB_ID = /^fb\.[0-2]\.\d{10,13}\.[A-Za-z0-9_-]{5,400}$/;
const fbId = (v) => (typeof v === 'string' && FB_ID.test(v) ? v : '');

/** The ad numbers a website form may carry. Anything that does not look like Meta's own is dropped. */
export function adIds(body, userAgent = '') {
  const fbc = fbId(body?.fbc), fbp = fbId(body?.fbp);
  if (!fbc && !fbp) return null;
  const ua = String(userAgent || '').replace(/[^\x20-\x7e]/g, '').slice(0, 300);
  return { ...(fbc ? { fbc } : {}), ...(fbp ? { fbp } : {}), ...(ua ? { ua } : {}) };
}

/**
 * One sale -> Meta's event, or null when it cannot be sent (no ad number, or
 * older than the 7 days Meta accepts).
 * sale: { id, paid_at, amount, fbc, fbp, ua }
 */
export function saleEvent(sale, now = Date.now()) {
  const fbc = fbId(sale?.fbc), fbp = fbId(sale?.fbp);
  const at = Date.parse(sale?.paid_at);
  if ((!fbc && !fbp) || !Number.isFinite(at) || at > now + 60_000 || now - at > 7 * 864e5 - 3600e3) return null;
  const amount = Number(sale.amount);
  return {
    event_name: 'Purchase',                              // the browser's own event on /checkout is "Subscribe", so nothing is counted twice
    event_time: Math.floor(Math.min(at, now) / 1000),
    event_id: `pl-sale-${sale.id}`,                      // Meta drops a repeat of the same id
    action_source: 'website',
    event_source_url: 'https://www.pocketlink.store/checkout',
    user_data: { ...(fbc ? { fbc } : {}), ...(fbp ? { fbp } : {}), client_user_agent: sale.ua || 'unknown' },
    ...(amount > 0 ? { custom_data: { value: amount, currency: 'INR', content_name: 'PocketLink plan' } } : {}),
  };
}
