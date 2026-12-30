/**
 * shared/bar.mjs - beer, wine and other drinks that go on the bar bill
 * (product.bar === true). They are sold at a table or in a room only: never on
 * the shop page, by delivery, in a WhatsApp chat, or shown to a search engine.
 * PURE; one rule for the page, the server and the edge functions.
 */
export const isBar = (product) => product?.bar === true;

/** The same shop without its bar drinks. */
export const noBar = (config) => (Array.isArray(config?.products) && config.products.some(isBar)
  ? { ...config, products: config.products.filter((p) => !isBar(p)) }
  : config);
