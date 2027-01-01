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

// fh / fb: heading and text font. hs: heading size. r / rb: corners of photos and
// buttons. ratio: the shape of a product photo. align: text under it.
const T = (id, name, suits, line, about, gives, o) => Object.freeze({ id, name, suits, line, about, gives: Object.freeze(gives), ...o });

export const LOOKS = Object.freeze({
  paithani: T('paithani', 'Paithani', 'Sarees and jewellery', 'Zari gold and scallop edges',
    'Your best piece stands in a temple arch on deep magenta, with gold used the way a Paithani border uses it.',
    ['Your best photo in an arch', 'Round photos for your categories', 'A photo wall of your products', 'Your shop name large at the end'],
    { br: '#8a1250', brd: '#6d0c3e', ac: '#c9982e', bg: '#fffdfb', sf: '#f9ecf1', ink: '#2c0a1c', fh: 'Rozha One', fb: 'Mukta', hs: 1.12, hw: 400, hc: 'none', r: 4, rb: 2, ratio: '4/5', align: 'center',
      font: 'Rozha+One&family=Mukta:wght@400;500;600;700', header: 'centre', footer: 'bigname', match: /jewel|saree|sari|ethnic|bridal|bangle|boutique|paithani/i }),
  vitrine: T('vitrine', 'Vitrine', 'Jewellery and gifts', 'Dark glass case, quiet gold',
    'A dark shop where only the photos are lit, like a piece in a glass case. Best with photos on a dark or plain background.',
    ['One large photo at the top', 'A strip of photos to swipe', 'Your address and a button for the way', 'Dark pages all the way to the order'],
    { br: '#d9c08a', brd: '#c4a96f', ac: '#8fb7a5', bg: '#122019', sf: '#1c2e25', ink: '#f3efe2', fh: 'Bodoni Moda', fb: 'Figtree', hs: 1.1, hw: 500, hc: 'none', r: 0, rb: 0, ratio: '4/5', align: 'center', dark: true, wide: true, own: true,
      font: 'Bodoni+Moda:opsz,wght@6..96,500;6..96,600&family=Figtree:wght@400;500;600;700', header: 'split', footer: 'simple', match: /jewel|gift|watch|perfume|cosmetic|luxury|silver|gold/i }),
  mul: T('mul', 'Mul', 'Home textiles and linen', 'Soft and airy, lots of space',
    'Named after mulmul cotton. Soft green, wide spaces and round buttons, so bedsheets and towels look like a calm room.',
    ['A large soft photo at the top', 'Arched photos for your categories', 'Plenty of space around every product', 'Your address and a button for the way'],
    { br: '#3f5d4c', brd: '#2f4739', ac: '#c77f5a', bg: '#fbfcfa', sf: '#e9efe8', ink: '#1f2d25', fh: 'Newsreader', fb: 'Figtree', hs: 1.12, hw: 400, hc: 'none', r: 10, rb: 99, ratio: '4/5', align: 'left',
      font: 'Newsreader:opsz,wght@6..72,400;6..72,500&family=Figtree:wght@400;500;600;700', header: 'centre', footer: 'simple', match: /textile|bed|linen|towel|home|furnish|curtain|cotton|handloom|decor|blanket/i }),
  sprint: T('sprint', 'Sprint', 'Shoes, sports and youth', 'Huge letters, hard edges',
    'Your line in letters as big as the screen, a moving strip of facts, and product cards with hard black borders.',
    ['Your line in huge letters', 'A moving strip with your delivery facts', 'Your best seller on black', 'Your shop name large at the end'],
    { br: '#ff4a1c', brd: '#dd3408', ac: '#111111', bg: '#ffffff', sf: '#f1f1ef', ink: '#111111', fh: 'Anton', fb: 'Inter', hs: 1.3, hw: 400, hc: 'uppercase', r: 0, rb: 0, ratio: '4/5', align: 'left',
      font: 'Anton&family=Inter:wght@400;500;600;700', header: 'bold', footer: 'bigname', match: /shoe|foot|sport|sneaker|gym|fitness|street|youth|men|t-?shirt|chappal|sandal/i }),
  circuit: T('circuit', 'Circuit', 'Electronics and mobiles', 'Clean facts, clear prices',
    'White, blue and very clear: search at the top, your categories in one row, and the biggest saving shown with its real price.',
    ['Search and categories at the top', 'Your delivery and payment facts with icons', 'Photo tiles for your categories', 'The product with the biggest saving'],
    { br: '#2447ff', brd: '#1a35cc', ac: '#00b39b', bg: '#ffffff', sf: '#edf1ff', ink: '#0d1b3e', fh: 'Sora', fb: 'DM Sans', hs: 0.95, hw: 800, hc: 'none', r: 22, rb: 99, ratio: '1/1', align: 'left',
      font: 'Sora:wght@600;700;800&family=DM+Sans:wght@400;500;600;700', header: 'tworow', footer: 'columns', match: /electr|mobile|gadget|computer|appliance|headphone|laptop|camera|hardware|tool/i }),
  bazaar: T('bazaar', 'Bazaar', 'Kirana and daily needs', 'Big search, quick add',
    'For shops with many things: a big search, coloured tiles for your categories, and a + on every photo.',
    ['A big search at the top', 'Coloured tiles for your categories', 'Shop by budget', 'Your five best sellers in a list'],
    { br: '#0a7d3b', brd: '#07612d', ac: '#ffd21f', bg: '#ffffff', sf: '#eaf6ee', ink: '#10241a', fh: 'Baloo 2', fb: 'Mukta', hs: 0.98, hw: 800, hc: 'none', r: 16, rb: 10, ratio: '1/1', align: 'left', unit: true,
      font: 'Baloo+2:wght@600;700;800&family=Mukta:wght@400;500;600;700', header: 'search', footer: 'simple', match: /kirana|grocer|food|dairy|vegetable|fruit|masala|general store|daily|snack|sweet|medical|stationery/i }),
});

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

/* ── who can wear one, and what they wear ───────────────────────────────── */
/** Themes are for shops that sell products (the database says the same). */
export const canWear = (config) => !['service', 'restaurant'].includes(config?.businessType ?? 'product');

const clean = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/**
 * The theme a shop wears, ready to draw, or null for the ordinary look.
 * `tryId`: a theme being tried on in the App store, with what was chosen there.
 */
export function lookOf(config, tryLook = null) {
  if (!canWear(config)) return null;
  const worn = tryLook ?? config?.theme?.look;
  const def = worn && Object.hasOwn(LOOKS, worn.id) ? LOOKS[worn.id] : null;
  if (!def) return null;
  const look = { ...def, title: clean(worn.title, 80), photo: clean(worn.photo, 80), color: worn.color === 'shop' && !def.own ? 'shop' : 'theme' };
  const mine = config?.theme?.primary;
  if (look.color === 'shop' && rgb(mine)) {
    look.br = mine; look.brd = mix(mine, '#000000', 0.2); look.sf = mix(mine, def.bg, 0.91); look.ink = mix(mine, '#121212', 0.82);
  }
  look.on = onColor(look.br); look.onac = onColor(look.ac);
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
});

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

/** The themes in the order to show them to this shop: made for its kind of products first. */
export function forShop(config) {
  const said = [config?.category, config?.tagline, config?.businessName, ...(config?.categories || []).map((c) => c?.label)].filter(Boolean).join(' ');
  return Object.values(LOOKS).map((k, i) => ({ k, i, hit: (said.match(new RegExp(k.match.source, 'gi')) || []).length }))
    .sort((a, b) => b.hit - a.hit || a.i - b.i).map(({ k, hit }) => ({ ...k, fits: hit > 0 }));
}
