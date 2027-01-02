/**
 * The App store's themes: what each one is, and how a shop wears it.
 *
 * A theme is bought in Manage > App store (founder, 2027-01-01). Which one a shop
 * wears is config.theme.look = { id, title?, photo?, color? }, written only by the
 * database for a theme the shop owns (supabase/app-store-forward.sql). Everything
 * else about a shop stays where it is: this file only changes how it is drawn.
 *
 * A theme never invents anything. Its words and pictures are the shop's own:
 * tagline, products, categories, address, delivery rules, real sales.
 *
 * Pure: no React, no network. Prices are in the database, never here.
 */
import { shopSort } from '../utils/shopSort.js';
import { filled } from './widget.mjs';
import { cleanDesign, isStudioId } from './design.mjs';
import { PREMIUM } from './premium.mjs';

// fh / fb: heading and text font. hs: heading size. r / rb: corners of photos and
// buttons. ratio: the shape of a product photo. align: text under it. fits: the
// kinds of shop that can wear it (src/utils/shopSort.js; the same in the database).
// top / after / short: the sections before the product list, after it, and in a
// small preview (src/looks/LookParts.jsx, PARTS). hero, card, heads, btn, chips, gap,
// names, list: the words of src/looks/design.mjs, where PocketLink Studio has them too.
const T = (id, name, suits, line, about, gives, o) => Object.freeze({ id, plan: id, name, suits, line, about, gives: Object.freeze(gives), fits: PRODUCT, hero: Object.freeze({ t: 'square' }), card: 'plain', ...o });
const PRODUCT = Object.freeze(['product']); const SERVICE = Object.freeze(['service']); const HOTEL = Object.freeze(['hotel']);

const READY = {
  paithani: T('paithani', 'Paithani', 'Sarees and jewellery', 'Zari gold and scallop edges',
    'Your best piece stands in a temple arch on deep magenta, with gold used the way a Paithani border uses it.',
    ['Your best photo in an arch', 'Round photos for your categories', 'A photo wall of your products', 'Your shop name large at the end'],
    { br: '#8a1250', brd: '#6d0c3e', ac: '#c9982e', bg: '#fffdfb', sf: '#f9ecf1', ink: '#2c0a1c', fh: 'Rozha One', fb: 'Mukta', hs: 1.12, hw: 400, hc: 'none', r: 4, rb: 2, ratio: '4/5', align: 'center',
      font: 'Rozha+One&family=Mukta:wght@400;500;600;700', header: 'centre', footer: 'bigname', hero: { t: 'arch', tone: 'brand', edge: 'bottom', deco: 'buti' }, card: 'outline', top: ['circles', 'loved', 'wall'], after: ['facts'], short: ['circles', 'loved'], match: /jewel|saree|sari|ethnic|bridal|bangle|boutique|paithani/i }),
  vitrine: T('vitrine', 'Vitrine', 'Jewellery and gifts', 'Dark glass case, quiet gold',
    'A dark shop where only the photos are lit, like a piece in a glass case. Best with photos on a dark or plain background.',
    ['One large photo at the top', 'A strip of photos to swipe', 'Your address and a button for the way', 'Dark pages all the way to the order'],
    { br: '#d9c08a', brd: '#c4a96f', ac: '#8fb7a5', bg: '#122019', sf: '#1c2e25', ink: '#f3efe2', fh: 'Bodoni Moda', fb: 'Figtree', hs: 1.1, hw: 500, hc: 'none', r: 0, rb: 0, ratio: '4/5', align: 'center', dark: true, wide: true, own: true,
      font: 'Bodoni+Moda:opsz,wght@6..96,500;6..96,600&family=Figtree:wght@400;500;600;700', header: 'split', footer: 'simple', hero: { t: 'case', go: 'Enter the shop' }, card: 'hair', top: ['loved', 'strip'], after: ['visit'], short: ['loved'], match: /jewel|gift|watch|perfume|cosmetic|luxury|silver|gold/i }),
  mul: T('mul', 'Mul', 'Home textiles and linen', 'Soft and airy, lots of space',
    'Named after mulmul cotton. Soft green, wide spaces and round buttons, so bedsheets and towels look like a calm room.',
    ['A large soft photo at the top', 'Arched photos for your categories', 'Plenty of space around every product', 'Your address and a button for the way'],
    { br: '#3f5d4c', brd: '#2f4739', ac: '#c77f5a', bg: '#fbfcfa', sf: '#e9efe8', ink: '#1f2d25', fh: 'Newsreader', fb: 'Figtree', hs: 1.12, hw: 400, hc: 'none', r: 10, rb: 99, ratio: '4/5', align: 'left',
      font: 'Newsreader:opsz,wght@6..72,400;6..72,500&family=Figtree:wght@400;500;600;700', header: 'centre', footer: 'simple', hero: { t: 'square', tone: 'soft', go: 'See everything' }, top: ['arches', 'loved'], after: ['facts', 'visit'], short: ['arches', 'loved'], match: /textile|bed|linen|towel|home|furnish|curtain|cotton|handloom|decor|blanket/i }),
  sprint: T('sprint', 'Sprint', 'Shoes, sports and youth', 'Huge letters, hard edges',
    'Your line in letters as big as the screen, a moving strip of facts, and product cards with hard black borders.',
    ['Your line in huge letters', 'A moving strip with your delivery facts', 'Your best seller on black', 'Your shop name large at the end'],
    { br: '#ff4a1c', brd: '#dd3408', ac: '#111111', bg: '#ffffff', sf: '#f1f1ef', ink: '#111111', fh: 'Anton', fb: 'Inter', hs: 1.3, hw: 400, hc: 'uppercase', r: 0, rb: 0, ratio: '4/5', align: 'left',
      font: 'Anton&family=Inter:wght@400;500;600;700', header: 'bold', footer: 'bigname', hero: { t: 'big' }, card: 'hard', btn: 'hard', top: ['ticker', 'rail', 'star'], after: ['ask'], short: ['ticker', 'rail'], match: /shoe|foot|sport|sneaker|gym|fitness|street|youth|men|t-?shirt|chappal|sandal/i }),
  circuit: T('circuit', 'Circuit', 'Electronics and mobiles', 'Clean facts, clear prices',
    'White, blue and very clear: search at the top, your categories in one row, and the biggest saving shown with its real price.',
    ['Search and categories at the top', 'Your delivery and payment facts with icons', 'Photo tiles for your categories', 'The product with the biggest saving'],
    { br: '#2447ff', brd: '#1a35cc', ac: '#00b39b', bg: '#ffffff', sf: '#edf1ff', ink: '#0d1b3e', fh: 'Sora', fb: 'DM Sans', hs: 0.95, hw: 800, hc: 'none', r: 22, rb: 99, ratio: '1/1', align: 'left',
      font: 'Sora:wght@600;700;800&family=DM+Sans:wght@400;500;600;700', header: 'tworow', footer: 'columns', hero: { t: 'side', tone: 'soft' }, card: 'box', top: ['facts', 'tiles', 'rail', 'saving'], after: ['ask'], short: ['facts', 'rail'], match: /electr|mobile|gadget|computer|appliance|headphone|laptop|camera|hardware|tool/i }),
  bazaar: T('bazaar', 'Bazaar', 'Kirana and daily needs', 'Big search, quick add',
    'For shops with many things: a big search, coloured tiles for your categories, and a + on every photo.',
    ['A big search at the top', 'Coloured tiles for your categories', 'Shop by budget', 'Your five best sellers in a list'],
    { br: '#0a7d3b', brd: '#07612d', ac: '#ffd21f', bg: '#ffffff', sf: '#eaf6ee', ink: '#10241a', fh: 'Baloo 2', fb: 'Mukta', hs: 0.98, hw: 800, hc: 'none', r: 16, rb: 10, ratio: '1/1', align: 'left', unit: true,
      font: 'Baloo+2:wght@600;700;800&family=Mukta:wght@400;500;600;700', header: 'search', footer: 'simple', hero: { t: 'offers' }, card: 'plus', list: 'Everyday needs', top: ['colour', 'budget'], after: ['top5', 'ask'], short: ['colour'], match: /kirana|grocer|food|dairy|vegetable|fruit|masala|general store|daily|snack|sweet|medical|stationery/i }),
  handloom: T('handloom', 'Handloom', 'Cotton, khadi and handmade', 'Indigo, stitched edges',
    'Your photo sits like a cloth sample: cut with pinking scissors, held with running stitches, on deep indigo waves.',
    ['Your photo cut like a cloth sample', 'Square samples for your categories', 'Your shop name large and centred at the top', 'Your address and a button for the way'],
    { br: '#27306b', brd: '#1c2453', ac: '#d1432f', bg: '#fbfbf9', sf: '#e9ebf5', ink: '#171b3c', fh: 'Laila', fb: 'Hind', hs: 1.02, hw: 600, hc: 'none', r: 6, rb: 4, ratio: '4/5', align: 'left',
      font: 'Laila:wght@500;600;700&family=Hind:wght@400;500;600;700', header: 'mast', footer: 'columns', hero: { t: 'stitch', tone: 'brand', deco: 'waves', go: 'See everything' }, card: 'stitch', heads: 'stitch', top: ['swatches', 'loved', 'wall'], after: ['facts', 'visit'], short: ['swatches', 'loved'], match: /handloom|khadi|cotton|handmade|craft|block print|dupatta|fabric|cloth|kurta|ikat|weav/i }),
  studio: T('studio', 'Studio', 'Fashion and boutiques', 'Tall photos, nothing else',
    'Like the first pages of a fashion magazine: three tall photos side by side, your name big above them, and a lot of white.',
    ['Three tall photos at the top', 'Your shop name like a magazine title', 'Large photos in an uneven grid', 'Your address and a button for the way'],
    { br: '#111111', brd: '#000000', ac: '#d9d9d6', bg: '#ffffff', sf: '#f3f3f1', ink: '#111111', fh: 'Manrope', fb: 'Manrope', hs: 1.02, hw: 500, hc: 'none', r: 0, rb: 0, ratio: '3/4', align: 'left',
      font: 'Manrope:wght@400;500;600;700', header: 'mast', footer: 'simple', hero: { t: 'pages', go: 'See the collection' }, card: 'ink', heads: 'tight', chips: 'quiet', gap: 'close', top: ['loved', 'pages'], after: ['facts', 'visit'], short: ['loved'], match: /fashion|boutique|dress|kurti|western|cloth|garment|designer|wear|lifestyle|bag/i }),
  raat: T('raat', 'Raat', 'Party wear and nightlife', 'Dark plum, photos in a fan',
    'For things people wear at night: a deep plum page, your best three photos opened like a hand of cards, and soft pink buttons.',
    ['Your three best photos in a fan', 'A row of photos to swipe', 'Your best seller, large', 'Dark pages all the way to the order'],
    { br: '#ffb3c7', brd: '#f592ad', ac: '#9fd3ff', bg: '#1d1226', sf: '#2b1c38', ink: '#fbeff5', fh: 'Unbounded', fb: 'Outfit', hs: 0.84, hw: 600, hc: 'none', r: 22, rb: 99, ratio: '4/5', align: 'center', dark: true, own: true,
      font: 'Unbounded:wght@500;600;700&family=Outfit:wght@400;500;600;700', header: 'centre', footer: 'bigname', hero: { t: 'fan' }, card: 'tint', top: ['rail', 'star', 'wall'], after: ['facts', 'ask'], short: ['rail'], match: /party|night|glam|makeup|cosmetic|lehenga|gown|perfume|fancy|imitation|heels|nail/i }),
  masala: T('masala', 'Masala', 'Spices, pickles and homemade food', 'Like a printed packet',
    'Your page looks like the packet itself: turmeric yellow, a red label with a double line, and your photo in the round window.',
    ['Your photo in the round window of a label', 'Photo tiles for your categories', 'Product cards like small packets', 'Your shop name large at the end'],
    { br: '#b3261e', brd: '#8f1a14', ac: '#1f6b3a', bg: '#f7c325', sf: '#ffdf75', ink: '#2b120b', fh: 'Tiro Devanagari Marathi', fb: 'Mukta', hs: 1.12, hw: 400, hc: 'none', r: 18, rb: 99, ratio: '1/1', align: 'center', own: true,
      font: 'Tiro+Devanagari+Marathi&family=Mukta:wght@400;500;600;700', header: 'centre', footer: 'bigname', hero: { t: 'label', go: 'See everything' }, card: 'packet', top: ['tiles', 'loved'], after: ['facts', 'ask'], short: ['tiles'], match: /masala|spice|pickle|achar|papad|chutney|homemade|chivda|farsan|namkeen|tea|chai|dry fruit|honey|ghee/i }),
  barfi: T('barfi', 'Barfi', 'Sweets, cakes and gifts', 'Photos cut like barfi',
    'Your photos are cut into soft diamonds and laid out like sweets in a box, in pista green and rose.',
    ['Your photos as a box of sweets', 'Diamonds for your categories', 'Shop by budget', 'Your address and a button for the way'],
    { br: '#c2347a', brd: '#9f2461', ac: '#8fc98a', bg: '#fffbfd', sf: '#ffe3ee', ink: '#3b1230', fh: 'Fredoka', fb: 'Nunito', hs: 1.06, hw: 600, hc: 'none', r: 26, rb: 99, ratio: '1/1', align: 'center',
      font: 'Fredoka:wght@500;600;700&family=Nunito:wght@400;600;700', header: 'centre', footer: 'simple', hero: { t: 'box', tone: 'soft' }, top: ['diamonds', 'loved', 'budget'], after: ['ask', 'visit'], short: ['diamonds', 'loved'], match: /sweet|mithai|cake|bak|chocolate|gift|hamper|toy|kids|baby|cookie|dessert|party suppl/i }),
  mela: T('mela', 'Mela', 'Festival season, any shop', 'Toran at the door, petals all round',
    'For the festival weeks: a toran hangs over your page and your best product sits in a ring of petals. Change back whenever you like.',
    ['A toran of leaves and marigold at the top', 'Your photo in a ring of petals', 'Round photos for your categories', 'A row of photos to swipe'],
    { br: '#c4125a', brd: '#9c0b45', ac: '#ff9a1f', bg: '#ffffff', sf: '#ffe9d3', ink: '#3a0a20', fh: 'Yatra One', fb: 'Hind', hs: 1.06, hw: 400, hc: 'none', r: 18, rb: 99, ratio: '1/1', align: 'center',
      font: 'Yatra+One&family=Hind:wght@400;500;600;700', header: 'centre', footer: 'bigname', hero: { t: 'petals', tone: 'brand', deco: 'toran' }, names: 'text', top: ['circles', 'rail', 'wall'], after: ['facts', 'ask'], short: ['circles', 'rail'], match: /festiv|pooja|puja|diwali|rakhi|rangoli|diya|idol|murti|agarbatti|decoration/i }),

  // Service shops that take bookings: src/looks/ServiceLook.jsx.
  haazir: T('haazir', 'Haazir', 'Repairs and home visits', 'The next free time, in big letters',
    'For people who need you today. The first thing they read is when you can come, then what you do, each with one tap to book.',
    ['Your next free time in big letters', 'Every service as a large tile', 'Call and WhatsApp always in reach', 'Your work photos and areas'],
    { fits: SERVICE, br: '#1740d6', brd: '#0f2fa6', ac: '#ffe14d', bg: '#ffffff', sf: '#edf1ff', ink: '#0c1642', fh: 'Anek Latin', fb: 'Anek Latin', hs: 1.1, hw: 700, hc: 'none', r: 18, rb: 12, ratio: '1/1', align: 'left',
      font: 'Anek+Latin:wght@400;500;600;700;800', match: /repair|\bac\b|plumb|electric|clean|pest|carpenter|paint|appliance|home|service|water|\bro\b/i }),
  aaina: T('aaina', 'Aaina', 'Salons, parlours and clinics', 'A lit mirror and a rate card',
    'Your photo in a mirror with its lamps on, and your prices as a neat rate card, the way people expect it at a good parlour.',
    ['Your photo in a lit mirror', 'Your services as a rate card', 'Your team’s faces near the top', 'Your work as a photo wall'],
    { fits: SERVICE, br: '#4a1d3f', brd: '#35122d', ac: '#e6a9b4', bg: '#fffafb', sf: '#fbeff0', ink: '#2c1026', fh: 'Gotu', fb: 'Mukta', hs: 1.06, hw: 400, hc: 'none', r: 16, rb: 99, ratio: '4/5', align: 'left',
      font: 'Gotu&family=Mukta:wght@400;500;600;700', match: /salon|parlour|parlor|beauty|spa|hair|bridal|makeup|nail|clinic|skin|dent|yoga|physio|massage/i }),
  mandap: T('mandap', 'Mandap', 'Weddings, events and photography', 'Full photos, dates in front',
    'Your best event fills the screen. Under it stand the next dates, because the date is the first thing a family asks.',
    ['One photo that fills the screen', 'The next dates, ready to tap', 'Large photo cards for what you do', 'Your past events as an album'],
    { fits: SERVICE, br: '#0f4a33', brd: '#0a3625', ac: '#e8920c', bg: '#ffffff', sf: '#edf4ef', ink: '#0b2a1d', fh: 'Rozha One', fb: 'Hind', hs: 1.08, hw: 400, hc: 'none', r: 10, rb: 6, ratio: '4/5', align: 'left',
      font: 'Rozha+One&family=Hind:wght@400;500;600;700', match: /event|wedding|decor|mandap|photo|cater|banquet|party|dj|band|flower|studio|video/i }),

  // Hotels, lodges and resorts: src/looks/StayLook.jsx.
  safar: T('safar', 'Safar', 'City hotels and lodges', 'Your name on a station board',
    'A yellow name board like the one at every railway station, rooms like tickets, and the price in front. Quick to read for a tired traveller.',
    ['Your name on a yellow station board', 'Rooms laid out like tickets', 'Short and quick on a phone', 'The way to you near the top'],
    { fits: HOTEL, own: true, br: '#1b3a6b', brd: '#12284b', ac: '#ffd400', bg: '#ffffff', sf: '#f4f3ee', ink: '#161616', fh: 'Khand', fb: 'Hind', hs: 1.2, hw: 700, hc: 'none', r: 6, rb: 4, ratio: '4/3', align: 'left',
      font: 'Khand:wght@500;600;700&family=Hind:wght@400;500;600;700', match: /lodge|guest house|inn|station|city|budget|residency/i }),
  haveli: T('haveli', 'Haveli', 'Heritage and family hotels', 'Your photo through three arches',
    'Guests see your hotel the way one looks out from a haveli: through three carved arches, in deep blue and brass.',
    ['Your photo through three arches', 'Arched photos for every room', 'Brass lines and deep blue', 'Your dishes and house rules in the same style'],
    { fits: HOTEL, own: true, br: '#1c2a5e', brd: '#131d45', ac: '#e0a526', bg: '#ffffff', sf: '#eef0f8', ink: '#131b3f', fh: 'Vesper Libre', fb: 'Mukta', hs: 1.1, hw: 500, hc: 'none', r: 6, rb: 4, ratio: '4/3', align: 'left',
      font: 'Vesper+Libre:wght@400;500;700&family=Mukta:wght@400;500;600;700', match: /palace|haveli|heritage|royal|wada|mahal|family|hotel/i }),
  sahyadri: T('sahyadri', 'Sahyadri', 'Hill, farm and forest resorts', 'Mountain lines and morning mist',
    'Your photo goes up behind three ridges of hills, with a small sun over them. Green, quiet, and made for places people go to breathe.',
    ['Your photo behind three ridges of hills', 'Mist colours through the whole page', 'Wide photos for your rooms', 'Your activities in front'],
    { fits: HOTEL, own: true, br: '#16382c', brd: '#0e271e', ac: '#f0a35a', bg: '#f8fbf9', sf: '#e6eee9', ink: '#10261e', fh: 'Halant', fb: 'Hind', hs: 1.12, hw: 500, hc: 'none', r: 14, rb: 99, ratio: '4/3', align: 'left',
      font: 'Halant:wght@400;500;600&family=Hind:wght@400;500;600;700', match: /hill|farm|forest|agro|mahabaleshwar|lonavala|camp|eco|valley|nature|jungle|resort/i }),
  samudra: T('samudra', 'Samudra', 'Beach, lake and pool resorts', 'Waves and an old travel poster',
    'Like a painted travel poster of the coast: your name in big round letters over the water, waves between the parts of the page, coral buttons.',
    ['Your name like an old travel poster', 'Waves between the parts of the page', 'Coral buttons on sea blue', 'Your pool and activities in front'],
    { fits: HOTEL, own: true, br: '#0a6c8a', brd: '#07526a', ac: '#ff6f52', bg: '#ffffff', sf: '#e8f4f7', ink: '#08323f', fh: 'Josefin Sans', fb: 'Nunito Sans', hs: 1.08, hw: 700, hc: 'none', r: 20, rb: 99, ratio: '4/3', align: 'left',
      font: 'Josefin+Sans:wght@500;600;700&family=Nunito+Sans:wght@400;600;700', match: /beach|sea|lake|pool|water|konkan|goa|coast|river|backwater|resort/i }),
};

/* ── colour ─────────────────────────────────────────────────────────────── */
const rgb = (h) => {
  let s = String(h ?? '').replace('#', '');
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) : null;
};
const hex = (a) => `#${a.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => { const y = rgb(b); return hex(rgb(a).map((v, i) => v + (y[i] - v) * t)); };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** White on a colour where it can be read, else near-black. */
export const onColor = (h) => (contrast(h, '#ffffff') >= 3.4 ? '#ffffff' : '#161a17');
/** The colour itself where it can be read as letters on `bg`, else mixed with the text colour until it can. */
export const readable = (h, bg, ink) => { for (let t = 0; t < 1; t += 0.12) { const c = mix(h, ink, t); if (contrast(c, bg) >= 3.6) return c; } return ink; };

/**
 * May the header lie over the top of the page, and on what: { on: 'dark' | 'light', flat }
 * or null. On a photo from edge to edge; when the page opens with a section of its own,
 * also on a canvas: there flat says that it is only a colour. `d`: a look or a design.
 */
export function underHeader(d, now = () => true) {
  const h = d.hero; const shade = (b) => (b?.light ? 'light' : 'dark');
  if (['case', 'pages'].includes(h.t) || h.b?.bg) return { on: shade(h.b) }; if (h.t !== 'none') return null;
  const o = (d.top || []).find((x) => now(x.b)); if (!o || o.b?.on) return null;
  if (o.b?.bg) return { on: shade(o.b) }; if (['photo', 'slider'].includes(o.t)) return o.b?.w === 'full' && !o.b.pt ? { on: 'dark' } : null; if (o.t !== 'free') return null;
  if (o.th.some((x) => x.p === 'photo' && x.d[0] <= 0 && x.d[1] <= 0 && x.d[0] + x.d[2] >= 1200 && o.b?.w === 'full')) return { on: 'dark' };
  const c = d.c || d; const behind = o.b?.col || { brand: c.br, accent: c.ac, soft: c.sf, dark: '#101413' }[o.tone] || c.bg; return { on: onColor(behind) === '#ffffff' ? 'dark' : 'light', flat: true };
}

/* ── all of them ────────────────────────────────────────────────────────── */
/** A premium theme (premium.mjs) in the same words. `design`: what PocketLink Studio starts from. */
function premium([id, name, suits, line, about, gives, match, d]) {
  const k = cleanDesign(d);
  return Object.freeze({ name, suits, line, about, gives: Object.freeze(gives), match, ...k.c, brd: mix(k.c.br, '#000000', 0.2), fh: k.fh, fb: k.fb, font: k.font, hs: k.hs, hw: k.hw, hc: k.hc, r: k.r, rb: k.rb, dark: k.dark, own: true, made: true, premium: true, design: k, ...drawnBy(id, k) });
}
export const LOOKS = Object.freeze({ ...READY, ...Object.fromEntries(PREMIUM.map((x) => [x[0], premium(x)])) });

/* ── who can wear one, and what they wear ───────────────────────────────── */
/** Can this shop wear this theme? Each is made for one kind of page (the database says the same). */
export const canWear = (config, id) => Object.hasOwn(LOOKS, id) && LOOKS[id].fits.includes(shopSort(config));

const NOT_SAID = Object.freeze({ suits: '', line: '', about: '', gives: Object.freeze([]), match: /(?!)/ });
/**
 * A theme made in PocketLink Studio, in the same words as the ones above, or null.
 * `d`: its design (design.mjs). One for services or rooms is an existing page in other
 * colours and letters: `plan` says which. `own`: the owner's words for what it asks.
 */
export function studioLook(id, d, listing = {}, own = null) {
  let k = isStudioId(id) ? cleanDesign(d) : null; if (!k) return null; if (own && typeof own === 'object') k = filled(k, own);
  const page = k.base && Object.hasOwn(LOOKS, k.base) && LOOKS[k.base].fits[0] !== 'product' ? LOOKS[k.base] : null;
  const same = { ...k.c, brd: mix(k.c.br, '#000000', 0.2), fh: k.fh, fb: k.fb, font: k.font, hs: k.hs, hw: k.hw, hc: k.hc, r: k.r, rb: k.rb, own: !k.shop, made: true, dark: k.dark };
  const more = { ...(k.po ? { po: k.po } : {}), ...(k.ba ? { ba: k.ba } : {}) };
  if (page) return { ...page, ...NOT_SAID, name: page.name, ...listing, ...same, id, plan: page.id, dark: undefined, top: k.top, after: k.after, off: k.off || [], ...more };
  return { ...NOT_SAID, name: 'Studio theme', ...listing, ...same, ...drawnBy(id, k), ...more };
}
/** What a design of a shop that sells products says about its page, in the words of the themes above. */
function drawnBy(id, k) {
  const t = (o) => o.t; const wide = k.hero.t === 'case' || k.hero.t === 'banner';
  return { id, plan: id, fits: PRODUCT, wide, ratio: k.ratio, align: k.align, unit: k.unit, header: k.header, footer: k.footer, foot: k.foot, ann: k.ann, hero: k.hero,
    card: k.card, cut: k.cut, names: k.names, cols: k.cols, gap: k.gap, fill: k.fill, heads: k.heads, btn: k.btn, chips: k.chips, list: k.list, top: k.top, after: k.after, lb: k.lb, hd: k.hd, ft: k.ft, ct: k.ct, pp: k.pp, un: k.un, short: k.top.filter((o) => t(o) !== 'ticker').slice(0, 2) };
}
/** The Studio themes among what the database says is in the App store (theme: what Studio wrote about it). */
export const storeLooks = (items) => (items || []).filter((i) => i?.theme).map((i) => {
  const { d, name, suits, line, about, gives, match } = i.theme; const say = clean(match, 300).split(',').map((w) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter((w) => w.length > 2);
  return studioLook(i.id, d, { name: clean(name || i.name, 60), suits: clean(suits, 80), line: clean(line, 120), about: clean(about, 400), gives: (Array.isArray(gives) ? gives : []).map((g) => clean(g, 80)).filter(Boolean).slice(0, 6), match: say.length ? new RegExp(say.join('|'), 'i') : /(?!)/, v: Number(i.theme.v) || 1 });
}).filter(Boolean);
/** An existing theme as the start of a new one. */
export const designOf = (k) => k.design || cleanDesign({ base: k.fits[0] === 'product' ? '' : k.plan, c: { br: k.br, ac: k.ac, bg: k.bg, sf: k.sf, ink: k.ink }, dark: k.dark === true, shop: !k.own, fh: k.fh, fb: k.fb, font: k.font, hs: k.hs, hw: k.hw, hc: k.hc, r: k.r, rb: k.rb,
  header: k.header, ann: k.ann, hero: k.hero, top: k.id === 'barfi' ? k.top.map((t) => (t === 'budget' ? { t, pill: true } : t)) : k.top, after: k.after, list: k.list, card: k.card, ratio: k.ratio, cut: k.cut, align: k.align, names: k.names, cols: k.cols, gap: k.gap, unit: k.unit === true, heads: k.heads, btn: k.btn, chips: k.chips, footer: k.footer, foot: k.foot });

const clean = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/**
 * The theme a shop wears, ready to draw, or null for the ordinary look.
 * `tryId`: a theme being tried on in the App store, with what was chosen there.
 */
export function lookOf(config, tryLook = null) {
  const worn = tryLook ?? config?.theme?.look;
  const made = worn?.d ? studioLook(worn.id, worn.d, worn.name ? { name: clean(worn.name, 60) } : {}, worn.own?.asks) : null;
  const def = made ? (made.fits.includes(shopSort(config)) ? made : null) : worn && canWear(config, worn.id) ? LOOKS[worn.id] : null;
  if (!def) return null;
  const look = { ...def, title: clean(worn.title, 80), photo: clean(worn.photo, 80), color: worn.color === 'shop' && !def.own ? 'shop' : 'theme', ...(made && worn.own && typeof worn.own === 'object' ? { mine: worn.own } : {}) };
  const mine = config?.theme?.primary;
  if (look.color === 'shop' && rgb(mine)) {
    look.br = mine; look.brd = mix(mine, '#000000', 0.2); look.sf = mix(mine, def.bg, 0.91); look.ink = mix(mine, '#121212', 0.82);
  }
  look.on = onColor(look.br); look.onac = onColor(look.ac);
  if (look.made) look.brt = readable(look.br, look.bg, look.ink);
  return look;
}

/** The shop's settings with the theme's colours in them, for every part of the page. */
export function dressed(config, look) {
  if (!look || !config) return config;
  return { ...config, theme: { ...config.theme, primary: look.br, primaryDark: look.brd, accent: look.ac, accentDark: mix(look.ac, '#000000', 0.15), mode: look.dark ? 'dark' : 'light' } };
}

/** The same colours, fonts and corners as CSS variables. */
export const lookVars = (k) => ({
  '--lk-br': k.br, '--lk-brd': k.brd, '--lk-on': k.on, '--lk-ac': k.ac, '--lk-onac': k.onac, '--lk-bg': k.bg, '--lk-sf': k.sf, '--lk-ink': k.ink,
  '--lk-fh': `'${k.fh}','Mukta',system-ui,sans-serif`, '--lk-fb': `'${k.fb}','Mukta',system-ui,sans-serif`, '--lk-hs': String(k.hs), '--lk-hw': String(k.hw), '--lk-hc': k.hc,
  '--lk-r': `${k.r}px`, '--lk-rb': `${k.rb}px`, '--lk-ratio': k.ratio, '--color-brand': k.br, '--color-brand-dark': k.brd, '--color-accent': k.ac,
  ...(k.brt ? { '--lk-brt': k.brt } : {}), ...(k.dark ? { '--lk-amb': '.26' } : {}),   // on a dark page a white photo would throw too much light
});

/** What looks.css, more.css and own.css read on the page (or on a preview's box): which card, heading, button... */
export const lookAttrs = (k) => ({ 'data-look': k.plan, 'data-made': k.made && k.plan === k.id ? '' : undefined, 'data-card': k.card, 'data-align': k.align === 'center' ? 'center' : undefined, 'data-heads': k.heads || undefined, 'data-btn': k.btn || undefined, 'data-chips': k.chips || undefined,
  'data-gap': k.gap || undefined, 'data-names': k.names || undefined, 'data-cut': k.cut || undefined, 'data-cols': k.cols && k.cols !== 4 ? String(k.cols) : undefined, 'data-ann': k.ann || undefined, 'data-fill': k.fill ? '' : undefined, 'data-unlit': k.made && k.plan === k.id && !k.dark ? '' : undefined });

export const fontUrl = (k) => `https://fonts.googleapis.com/css2?family=${k.font}&display=swap`;

/* ── the shop's own words and pictures ──────────────────────────────────── */
const photoOf = (p) => (Array.isArray(p?.images) ? p.images.find(Boolean) : null) || p?.image || null;
const soldOut = (p) => p?.stock !== null && p?.stock !== undefined && p?.stock !== '' && Number(p.stock) <= 0;
export const withPhoto = (products) => (products || []).filter((p) => photoOf(p));
export { photoOf };

/** The line at the top: the one the owner wrote for it, else the tagline, else the name. */
export function heroWords(config, look) {
  const tag = clean(config?.tagline, 160); const name = clean(config?.businessName, 80);
  const place = [clean(config?.category, 60), clean(config?.city, 40)].filter(Boolean).join(', ');
  // "Bedsheets and towels · Solapur": the first part is the big line, the rest goes under it.
  const cut = tag.match(/^(.{12,}?\S)\s*[·•|]\s*(\S.*)$/);
  // A hotel's big word is its own name, like the board on the building.
  if (shopSort(config) === 'hotel') { const big = look?.title || name; return { title: big, sub: tag === big ? '' : tag, size: big.length <= 10 ? 'l' : big.length <= 20 ? 'm' : 's' }; }
  const title = look?.title || (cut ? cut[1] : tag) || name;
  return { title, sub: !look?.title && cut ? cut[2] : title === tag || title === name ? place : tag, size: title.length <= 26 ? 'l' : title.length <= 58 ? 'm' : 's' };
}

/** The photo at the top. The owner's choice, else the cover (wide themes) or the first product that can be sold. */
export function heroPhoto(config, look, products = config?.products) {
  const list = withPhoto(products); const cover = config?.coverImage || null;
  if (look?.photo === 'cover' && cover) return { src: cover, wide: true };
  const own = look?.photo && list.find((p) => String(p.id) === look.photo);
  if (own) return { src: photoOf(own), id: own.id, wide: false };
  const first = list.find((p) => !soldOut(p)) || list[0];
  const product = first ? { src: photoOf(first), id: first.id, wide: false } : null;
  const banner = cover ? { src: cover, wide: true } : null;
  return look?.wide ? banner || product : product || banner;
}

/**
 * The photos an owner can choose from for the top of the page: { id, src, label }.
 * A product shop has its products, a service shop its work and its services, a hotel
 * its rooms. The cover is 'cover' everywhere.
 */
export function photoChoices(config) {
  const sort = shopSort(config); const arr = (v) => (Array.isArray(v) ? v : []);
  const out = sort === 'hotel' ? arr(config?.stay?.types).flatMap((t) => arr(t?.photos).filter(Boolean).slice(0, 3).map((src, i) => ({ id: `r-${t.id}-${i}`.slice(0, 80), src, label: clean(t.name, 60) })))
    : [...(sort === 'product' ? [] : arr(config?.booking?.photos).filter(Boolean).map((src, i) => ({ id: `w-${i}`, src, label: 'Our work' }))), ...withPhoto(config?.products).map((p) => ({ id: String(p.id), src: photoOf(p), label: clean(p.name, 60) }))];
  return [...(config?.coverImage ? [{ id: 'cover', src: config.coverImage, label: 'Your cover photo' }] : []), ...out];
}
/** The photo at the top of a service shop's or a hotel's page: the owner's choice, else the cover, else the first one. */
export const pagePhoto = (config, look) => { const all = photoChoices(config); return (all.find((p) => p.id === look?.photo) || all[0])?.src || null; };

/** The photo at the top and the next ones after it, for a theme that shows several. */
export function heroPhotos(config, look, products = config?.products, n = 3) {
  const first = heroPhoto(config, look, products); if (!first) return [];
  const rest = withPhoto(products).filter((p) => !soldOut(p) && photoOf(p) !== first.src).map((p) => ({ src: photoOf(p), id: p.id, wide: false }));
  return [first, ...rest.filter((x, i) => rest.findIndex((y) => y.src === x.src) === i)].slice(0, n);
}

/** Letters as big as the screen: at most three lines of about the same length, and their size. */
export function bigLines(text) {
  const words = clean(text, 60).split(' ').filter(Boolean);
  if (!words.length) return { lines: [], size: 20 };
  let best = null;
  const cut = (n, from, lines) => {
    if (n === 1) { const all = [...lines, words.slice(from).join(' ')]; const long = Math.max(...all.map((l) => l.length)); if (!best || long < best.long) best = { long, lines: all }; return; }
    for (let i = from + 1; i <= words.length - n + 1; i++) cut(n - 1, i, [...lines, words.slice(from, i).join(' ')]);
  };
  for (let n = 1; n <= Math.min(3, words.length); n++) cut(n, 0, []);
  return { lines: best.lines, size: Math.round(Math.min(23, Math.max(9, 196 / best.long)) * 10) / 10 };
}

/** Categories with at least one product, a photo from inside each, and no photo twice. */
export function categoryPhotos(config, products = config?.products) {
  const used = new Set();
  return (config?.categories || []).filter((c) => c?.id && c.id !== 'all').map((c) => {
    const inside = (products || []).filter((p) => p.category === c.id);
    const pics = withPhoto(inside).map(photoOf);
    const src = c.image || pics.find((x) => !used.has(x)) || pics[0] || null;
    if (src) used.add(src);
    return { id: c.id, label: c.label || '', emoji: c.emoji || '', src, n: inside.length };
  }).filter((c) => c.n > 0);
}

/** What is true about this shop's delivery and payment, and what its owner ticked. */
export function shopFacts(config, { payOnline = false } = {}) {
  const cart = config?.cart || {}; const above = Number(cart.freeShippingAbove) || 0; const fee = Number(cart.shippingCharge) || 0;
  const pickup = config?.delivery?.mode === 'pickup'; const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
  const delivery = pickup ? { icon: 'shop', title: 'Pick up from the shop', sub: clean(config?.city, 40) }
    : fee > 0 && above > 0 ? { icon: 'truck', title: 'Free delivery', sub: `On orders above ${inr(above)}` }
    : fee > 0 ? { icon: 'truck', title: `Delivery ${inr(fee)}`, sub: 'On every order' }
    : { icon: 'truck', title: 'Free delivery', sub: 'On all orders' };
  return [
    delivery,
    pickup ? null : payOnline ? { icon: 'card', title: 'Pay online', sub: 'UPI, cards and net banking' } : { icon: 'cash', title: 'Cash on delivery', sub: 'Pay when it reaches you' },
    // The owner's own badges, without the ones that say the same again.
    ...(config?.features || []).filter((f) => f?.title && !/cash|\bcod\b|free delivery|pay online|whatsapp/i.test(f.title)).slice(0, 2).map((f) => ({ icon: 'tick', emoji: f.emoji || '', title: clean(f.title, 40), sub: clean(f.desc || f.description, 60) })),
    config?.whatsappNumber ? { icon: 'chat', title: 'Ask on WhatsApp', sub: 'Before you order, or after' } : null,
  ].filter(Boolean);
}

const lowest = (p) => {
  const ps = (p?.variants?.options || []).map((o) => Number(o?.price)).filter((n) => n > 0);
  return ps.length ? Math.min(...ps) : Number(p?.price) || 0;
};
export { lowest };

/** Three round amounts that split this shop's prices, e.g. 99, 199, 499. None when they would not help. */
export function budgets(products) {
  const all = (products || []).map(lowest).filter((n) => n > 0).sort((a, b) => a - b);
  if (all.length < 8) return [];
  const steps = [49, 99, 149, 199, 299, 499, 699, 999, 1499, 1999, 2999, 4999, 9999, 19999, 49999];
  const out = [];
  for (const q of [0.3, 0.55, 0.85]) {
    const want = all[Math.min(all.length - 1, Math.floor(all.length * q))];
    const step = steps.find((s) => s >= want && !out.includes(s));
    if (step) out.push(step);
  }
  const under = out.map((s) => all.filter((n) => n <= s).length);
  return out.length === 3 && under[0] >= 2 && under[0] < under[1] && under[1] < under[2] ? out : [];
}

/** The product with the biggest real saving (MRP against price), if it is worth showing. */
export function biggestSaving(products) {
  let best = null;
  for (const p of withPhoto(products)) {
    const price = Number(p.price) || 0, mrp = Number(p.mrp) || 0;
    if (soldOut(p) || price <= 0 || mrp <= price) continue;
    const off = Math.round(((mrp - price) / mrp) * 100);
    if (off >= 15 && off < 95 && (!best || off > best.off)) best = { p, off, saving: mrp - price };
  }
  return best;
}

/** The themes in the order to show them to this shop: made for its kind of products first. `more`: the ones made in Studio. */
export function forShop(config, more = []) {
  const said = [config?.category, config?.tagline, config?.businessName, ...(config?.categories || []).map((c) => c?.label)].filter(Boolean).join(' ');
  const sort = shopSort(config);
  return [...Object.values(LOOKS), ...more].filter((k) => k.fits.includes(sort)).map((k, i) => ({ k, i, hit: (said.match(new RegExp(k.match.source, 'gi')) || []).length }))
    .sort((a, b) => b.hit - a.hit || a.i - b.i).map(({ k, hit }) => ({ ...k, suited: hit > 0 }));
}
