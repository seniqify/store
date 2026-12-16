// PocketLink's OWN visitor tags: the Meta Pixel and the Google tag, so ads for
// PocketLink can learn who asks for a call, signs up and pays.
//
// Only PocketLink's own pages load them: the website, /plans, /start, /checkout
// and /onboarding. NEVER a merchant's shop, Manage, an order page, the CRM or
// Admin: a shop's customers are the shop's, and have their own pixel
// (src/utils/metaPixel.js). These ids are public by nature, not secrets.
// An empty id loads nothing.
export const SITE_TAGS = Object.freeze({
  metaPixel: '1483740153932572',      // Meta Events Manager > Data sources > Dataset ID (15 or 16 digits)
  googleTag: '',      // Google tag / GA4 "Measurement ID", G-XXXXXXXXXX
  googleAds: '',      // Google Ads tag, AW-XXXXXXXXXX
  adsLead: '',        // conversion label for "asked for a call", from Google Ads
  adsPaid: '',        // conversion label for "paid for a plan"
});

/** May this address carry PocketLink's tags? (The app; the website pages always do.) */
export const tagsAllowed = (pathname) => /^\/(plans|start|onboarding)\/?$|^\/checkout\/[^/]+\/?$/.test(String(pathname || ''));

const valid = {
  metaPixel: (v) => /^\d{10,20}$/.test(v), googleTag: (v) => /^G-[A-Z0-9]{6,14}$/.test(v), googleAds: (v) => /^AW-\d{6,14}$/.test(v),
};
export const tagOn = (key, tags = SITE_TAGS) => valid[key](String(tags[key] || ''));

// What each event is called on each side.
const EVENTS = {
  lead: { meta: 'Lead', google: 'generate_lead', ads: 'adsLead' },
  signup: { meta: 'CompleteRegistration', google: 'sign_up' },
  checkout: { meta: 'InitiateCheckout', google: 'begin_checkout' },
  paid: { meta: 'Subscribe', google: 'purchase', ads: 'adsPaid' },
  whatsapp: { meta: 'Contact', google: 'contact_whatsapp' },
};

let started = false;
/** Load the tags once. Safe to call on every page. */
export function startSiteTags(tags = SITE_TAGS, w = typeof window === 'undefined' ? null : window) {
  if (!w || started) return started;
  const d = w.document;
  const script = (src) => { const s = d.createElement('script'); s.async = true; s.src = src; d.head.appendChild(s); };
  if (tagOn('metaPixel', tags)) {
    if (!w.fbq) {
      const n = function fbq(...a) { if (n.callMethod) n.callMethod(...a); else n.queue.push(a); };
      n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
      w.fbq = n; w._fbq = w._fbq || n;
      script('https://connect.facebook.net/en_US/fbevents.js');
    }
    // No automatic button tracking: only the events named here are sent.
    w.fbq('set', 'autoConfig', false, tags.metaPixel);
    w.fbq('init', tags.metaPixel);
  }
  const google = ['googleTag', 'googleAds'].filter((k) => tagOn(k, tags)).map((k) => tags[k]);
  if (google.length) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = w.gtag || function gtag() { w.dataLayer.push(arguments); };
    w.gtag('js', new Date());
    for (const id of google) w.gtag('config', id, { send_page_view: false });
    script(`https://www.googletagmanager.com/gtag/js?id=${google[0]}`);
  }
  started = true;
  return true;
}

/** One page opened. */
export function tagPageView(path, tags = SITE_TAGS, w = typeof window === 'undefined' ? null : window) {
  if (!w || !started) return;
  if (tagOn('metaPixel', tags)) w.fbq('trackSingle', tags.metaPixel, 'PageView');
  if (w.gtag && (tagOn('googleTag', tags) || tagOn('googleAds', tags))) w.gtag('event', 'page_view', { page_path: path });
}

/** Something worth knowing: 'lead' | 'signup' | 'checkout' | 'paid' | 'whatsapp'. Never throws, never sends a name or number. */
export function tagEvent(name, { value, id, plan } = {}, tags = SITE_TAGS, w = typeof window === 'undefined' ? null : window) {
  const e = EVENTS[name];
  if (!e || !w || !started) return;
  try {
    const money = Number(value) > 0 ? { value: Number(value), currency: 'INR' } : {};
    if (tagOn('metaPixel', tags)) w.fbq('trackSingle', tags.metaPixel, e.meta, { ...money, ...(plan ? { content_name: plan } : {}) }, id ? { eventID: String(id) } : undefined);
    if (w.gtag) {
      if (tagOn('googleTag', tags)) w.gtag('event', e.google, { ...money, ...(id ? { transaction_id: String(id) } : {}), ...(plan ? { item_name: plan } : {}) });
      const label = e.ads && tags[e.ads];
      if (label && tagOn('googleAds', tags)) w.gtag('event', 'conversion', { send_to: `${tags.googleAds}/${label}`, ...money, ...(id ? { transaction_id: String(id) } : {}) });
    }
  } catch { /* a tag must never break the page */ }
}
/** For tests. */
export const resetSiteTags = () => { started = false; };
