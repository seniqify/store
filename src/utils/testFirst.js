/**
 * New things go live for the test shop first (founder, 2027-01-01): only the shops
 * named here see them, until the founder has tried them and says yes for everyone.
 * Opening one for all shops = its line becomes true.
 */
export const TEST_SHOPS = Object.freeze(['showme']);
/** PocketLink's own sample shops for what a product shop cannot show: rooms and services. Nobody's business. */
export const OWN_DEMOS = Object.freeze(['hotel-demo', 'salon-demo', 'homeservice-demo', 'decorator-demo']);

export const OPEN_FOR = Object.freeze({
  appStore: Object.freeze([...TEST_SHOPS, ...OWN_DEMOS]),   // Manage > App store; true = every shop
});

/** Is this new thing open for this shop? Something that is not in the list is closed. */
export function openFor(feature, slug, list = OPEN_FOR) {
  const who = Object.hasOwn(list, feature) ? list[feature] : false;
  return who === true || (Array.isArray(who) && who.includes(slug));
}

/** The App store: an open shop, or one that already has something it bought there. */
export const appStoreOpen = (slug, config) => openFor('appStore', slug) || Boolean(config?.theme?.look) || Object.keys(config?.apps || {}).length > 0;
