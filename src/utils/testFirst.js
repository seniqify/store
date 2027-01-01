/**
 * New things go live for the test shop first (founder, 2027-01-01): only the shops
 * named here see them, until the founder has tried them and says yes for everyone.
 * Opening one for all shops = its line becomes true.
 */
export const TEST_SHOPS = Object.freeze(['showme']);

export const OPEN_FOR = Object.freeze({
  appStore: TEST_SHOPS,   // Manage > App store; true = every shop
});

/** Is this new thing open for this shop? Something that is not in the list is closed. */
export function openFor(feature, slug, list = OPEN_FOR) {
  const who = Object.hasOwn(list, feature) ? list[feature] : false;
  return who === true || (Array.isArray(who) && who.includes(slug));
}

/** The App store: an open shop, or one that already wears a theme it bought. */
export const appStoreOpen = (slug, config) => openFor('appStore', slug) || Boolean(config?.theme?.look);
