// PocketLink's own sample shops in the database, made for sales demos (owner
// PIN in the team's demo guide). They are not real businesses, so they stay out
// of the public "visits to PocketLink shops" total and out of the sitemap.
// Their WhatsApp is the placeholder 9000000000, which already keeps them off the
// Marketplace (src/utils/marketplace.js) and out of the CRM (sales_capture_signup).
export const DEMO_SHOP_SLUGS = Object.freeze([
  'swad-demo',          // restaurant, 30 November 2026
  'kirana-demo',        // the five shops of 19 December 2026
  'jewellery-demo',
  'electronics-demo',
  'footwear-demo',
  'textiles-demo',
  'homeservice-demo',   // bookings: home visits and a salon, 26 December 2026
  'salon-demo',
  'decorator-demo',     // prices and events
  'hotel-demo',         // rooms and a restaurant, 26 December 2026
]);

export const isDemoShop = (slug) => DEMO_SHOP_SLUGS.includes(slug);
