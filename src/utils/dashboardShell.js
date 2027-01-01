// The frame around a shop's dashboard (Manage): the dark side menu on a computer,
// the top bar with search and the bell, and the phone's "More" screen.
// Redesigned 2026-11-13 from the approved prototype. PURE: no React, no network.

import { pinColors } from './pinGate.js';

/** Side-menu groups. Only tabs the shop actually has are shown. */
export const NAV_GROUPS = [
  { title: 'Hotel',      keys: ['desk', 'rooms', 'roomcal', 'guests'] },
  { title: 'Services',   keys: ['house', 'spa', 'act', 'staff', 'prices'] },
  { title: 'Run',        keys: ['home', 'tables', 'bookings', 'calendar', 'quotes', 'orders', 'payments', 'products', 'team', 'delivery'] },
  { title: 'Grow',       keys: ['apps', 'whatsapp', 'customers', 'reviews', 'offers', 'ads', 'abandoned'] },
  { title: 'Understand', keys: ['analytics', 'insights', 'assistant'] },
  { title: 'Set up',     keys: ['stay', 'setup', 'rules', 'settings'] },
];

/** The groups with the tabs this shop has, empty groups dropped. */
export function navGroups(tabs = []) {
  const byKey = new Map(tabs.map((t) => [t.key, t]));
  return NAV_GROUPS
    .map((g) => ({ title: g.title, items: g.keys.map((k) => byKey.get(k)).filter(Boolean) }))
    .filter((g) => g.items.length > 0);
}

/**
 * Colours for the dark side menu: a near-black green with a soft glow of the
 * shop colour in the top corner, the same look as the PIN screen.
 *   accent -- the shop colour (active icon, glow)
 *   button -- the shop colour 20% darker, readable under white text
 */
export function shellColors(themeColor) {
  const { accent, button, ring } = pinColors(themeColor);
  return {
    accent, button, ring,
    tint: `${accent}17`,
    // A very dark shop colour would vanish on the dark menu; use white then.
    activeIcon: contrast(accent, SIDEBAR_BG) >= 3 ? accent : '#ffffff',
    sidebarBg: SIDEBAR_BG,
    sidebarGlow: `radial-gradient(circle at 100% 0%, ${accent}38, transparent 42%), radial-gradient(circle at 0% 100%, rgba(20,184,166,0.12), transparent 45%)`,
  };
}

const SIDEBAR_BG = '#061310';

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrast(a, b) {
  const lum = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The line under the plan name in the side menu. For a paying shop the date is
 * when the plan runs out if no renewal lands (planExpiresAt), so it says
 * "Active till", not "Renews on": the renewal charge happens a little before.
 */
export function planLine({ plan, isPaying, onTrial, daysLeft, planExpiresAt, lapsed } = {}) {
  if (!plan || plan === 'free' || lapsed) return 'See plans';
  if (onTrial && daysLeft != null) return `Free trial · ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
  if (isPaying && planExpiresAt) {
    const d = new Date(planExpiresAt);
    if (!Number.isNaN(d.getTime())) {
      return 'Active till ' + d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    }
  }
  return 'Active';
}

// Other words a shopkeeper might type for a section.
const SECTION_WORDS = {
  tables: ['table', 'kitchen', 'nfc', 'qr', 'bill', 'dine', 'waiter'],
  payments: ['money', 'razorpay', 'payment link', 'hisaab', 'payout', 'cod'],
  delivery: ['courier', 'shipping', 'shadowfax', 'delhivery', 'parcel', 'awb', 'rto'],
  whatsapp: ['coins', 'message', 'wallet', 'chat', 'campaign', 'template'],
  abandoned: ['cart', 'reminder'],
  analytics: ['stats', 'sales', 'report', 'profit', 'visits'],
  insights: ['ai', 'ideas', 'bot'],
  offers: ['coupon', 'discount', 'code'],
  ads: ['facebook', 'instagram', 'boost', 'meta'],
  apps: ['theme', 'design', 'look', 'template', 'themes'],
  settings: ['pin', 'address', 'theme', 'colour', 'color', 'plan', 'domain', 'logo', 'upi'],
  products: ['stock', 'price', 'menu', 'item', 'category'],
  bookings: ['appointment', 'visit', 'job'],
  calendar: ['time', 'slot', 'break', 'holiday'],
  quotes: ['price', 'estimate', 'quotation', 'enquiry'],
  team: ['staff', 'worker', 'technician', 'day off'],
  desk: ['today', 'arrival', 'check in', 'check out', 'checkin', 'checkout', 'reception', 'needs'],
  rooms: ['key', 'free room'],
  house: ['clean', 'laundry', 'towels', 'cleaning', 'work'],
  spa: ['massage', 'treatment', 'steam'],
  act: ['boat', 'bonfire', 'pool', 'seats'],
  staff: ['team', 'pin', 'people', 'housekeeper', 'reception'],
  roomcal: ['booking', 'dates', 'tape'],
  guests: ['register', 'id', 'aadhaar', 'police', 'excel'],
  prices: ['hotel', 'tariff', 'rate', 'gst', 'season', 'rules', 'photos'],
  stay: ['room', 'lodge', 'rooms', 'booking'],
  rules: ['booking', 'appointment', 'hours', 'advance', 'calendar', 'photos', 'areas', 'questions'],
};

/**
 * What the dashboard search box offers for `query`:
 *   sections -- dashboard sections whose name matches ("deliv" -> Delivery)
 *   products -- up to `limit` of the shop's products whose name matches
 *   find     -- the text to hand to the Orders / Customers search, or '' when
 *               there is nothing to look for
 */
export function searchSuggestions(query, { tabs = [], products = [], limit = 4 } = {}) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return { sections: [], products: [], find: '' };
  const sections = tabs
    .filter((t) => String(t.label || '').toLowerCase().includes(q) || (SECTION_WORDS[t.key] || []).some((w) => w.startsWith(q)))
    .slice(0, 3);
  const found = (Array.isArray(products) ? products : [])
    .filter((p) => p && String(p.name || '').toLowerCase().includes(q))
    .slice(0, limit);
  return { sections, products: found, find: String(query).trim() };
}

const SUBTITLES = {
  tables: 'Table orders, kitchen and bills',
  orders: 'Accept, ship and track every order',
  payments: 'Online payments, cash on delivery and payment links',
  products: 'What buyers see on your page',
  delivery: 'Book couriers and track every parcel',
  whatsapp: 'Coins and automatic messages',
  customers: 'Everyone who bought from you',
  reviews: 'What buyers say about your shop',
  offers: 'Coupon codes for your buyers',
  ads: 'Facebook and Instagram',
  apps: 'Themes, widgets and connectors',
  abandoned: 'Added to cart but did not buy',
  analytics: 'Sales, profit and visits',
  setup: 'Email, GST, payments, delivery and invoices, in one place',
  insights: 'Ideas from your own shop data',
  assistant: 'Ask anything about your shop',
  settings: 'Shop details, delivery, payments and plan',
};

// A restaurant's food is cooked and sent, not shipped.
const FOOD_SUBTITLES = {
  orders: 'Delivery, takeaway and paid table bills',
  payments: 'Table bills, takeaway, delivery and online payments',
  products: 'What guests see on your page and at the table',
  delivery: 'Who delivers, where and for how much',
  reviews: 'What guests say about your restaurant',
};

// A hotel or lodge: the front desk, and other words for the kitchen's sections.
const HOTEL_SUBTITLES = {
  rooms: 'A key on the tile means the room is free',
  roomcal: 'Every room, every night',
  guests: 'Your guest register',
  prices: 'Rooms, services, prices, rules and what your page shows',
  house: 'Who cleans what, and what guests asked for',
  spa: 'Who gives which treatment, and when',
  act: 'Who comes, and how many seats are left',
  staff: 'Who works here, and the PIN of their phone page',
  tables: 'Food for the rooms and the tables',
  orders: 'Food for delivery and takeaway',
  payments: 'Room bills, food and online payments',
};

// A service shop that takes bookings.
const BOOKING_SUBTITLES = {
  bookings: 'Every booking, and what to do next',
  calendar: 'Who works when',
  orders: 'People who asked for a price',
  payments: 'What came in, and what is left to collect',
  products: 'Your price list, as customers see it',
  team: 'Days off, work lists and who does what',
  customers: 'Who is due again, and everyone who came',
  reviews: 'What customers say about your work',
  quotes: 'Requests, prices sent, and who said yes',
  whatsapp: 'Messages that go by themselves, and your Coins',
};
const QUOTE_SUBTITLES = {
  bookings: 'Every date you have taken, and what to do next',
  calendar: 'Which dates are taken, asked for and free',
  payments: 'Advances, what came in, and what is left to collect',
  products: 'What you do, as customers see it',
};

/** The grey line under a section's name in the computer's top bar. */
export function sectionSubtitle(key, { isService = false, isRestaurant = false, ownWhatsApp = false, booking = false, quoting = false, hotel = false, now = Date.now() } = {}) {
  if (key === 'home' || key === 'desk') return todayLine(now);
  if (hotel && HOTEL_SUBTITLES[key]) return HOTEL_SUBTITLES[key];
  if (key === 'stay') return 'Let guests book a room on your page';
  if (key === 'whatsapp' && ownWhatsApp) return 'Chats, campaigns and automatic messages';
  if (isRestaurant && FOOD_SUBTITLES[key]) return FOOD_SUBTITLES[key];
  if (booking && quoting && QUOTE_SUBTITLES[key]) return QUOTE_SUBTITLES[key];
  if (booking && BOOKING_SUBTITLES[key]) return BOOKING_SUBTITLES[key];
  if (key === 'rules') return 'How customers book, and when';
  if (key === 'orders' && isService) return 'Reply to every enquiry';
  return SUBTITLES[key] || '';
}

/** Today in the shop's own time zone, e.g. "Friday, 13 November". */
export function todayLine(now = Date.now()) {
  return new Date(now).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
}

/** A bell entry for an order that just arrived (from the new-order poll). */
export function arrivalText({ name, total, count } = {}, formatMoney = (n) => `₹${n}`) {
  const who = String(name || '').trim() || 'a customer';
  const money = Number(total) > 0 ? ` · ${formatMoney(Number(total))}` : '';
  return Number(count) > 1 ? `${count} new orders, latest from ${who}${money}` : `New order from ${who}${money}`;
}
