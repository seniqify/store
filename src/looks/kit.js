import { createContext } from 'react';
import { Award, BadgePercent, Banknote, Check, Clock, CreditCard, Flame, Flower2, Gem, Gift, HandHeart, Heart, House, Leaf, MapPin, MessageCircle, Music, Package, Phone, RotateCcw, Scissors, ShieldCheck, Shirt, Smile, Sofa, Sparkles, Star, Store, Sun, Tag, Truck, UtensilsCrossed } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { whatsappLink } from '../utils/theme';
import { hasAnyOptions, resolveSelection } from '../utils/variants';
import { openOption } from '../utils/stockCount';
import { inStudio, tryingOn } from '../utils/tryOn.js';
import { categoryPhotos, contrast, onColor, photoChoices, photoOf, readable, withPhoto } from './looks.mjs';

/** What the parts of a theme share, without drawing anything. */

/** Every little picture a theme can use, by the word a design has for it (design.mjs, ICONS). */
export const ICON = { truck: Truck, cash: Banknote, card: CreditCard, chat: MessageCircle, shop: Store, tick: Check, gift: Gift, star: Star, heart: Heart, leaf: Leaf, shield: ShieldCheck, clock: Clock, phone: Phone, pin: MapPin, tag: Tag, spark: Sparkles, box: Package, back: RotateCcw, hand: HandHeart, home: House, flame: Flame, percent: BadgePercent, medal: Award, smile: Smile, gem: Gem, scissors: Scissors, shirt: Shirt, sun: Sun, flower: Flower2, food: UtensilsCrossed, sofa: Sofa, music: Music };

// Inside PocketLink Studio every part says which one it is, so a click on it finds
// its settings. On a shop's page this is empty and writes nothing.
export const Mark = createContext(undefined);
export const spot = (k) => (inStudio ? k : undefined);
/** A button that opens a product; Studio reads which one it is. */
export const opening = (s, p) => ({ onClick: () => s.open(p.id), 'data-item': spot(p.id) });
/** What the parts below need of the shop: { config, look, products, category, toProducts, waLink }. */
export const Here = createContext(null);

/** Studio and the App store show a part the shop has nothing for yet, and say so; a customer never sees it. */
export const showing = tryingOn;

/** How a section stands on the page, as Studio set it. */
export const at = (o) => ({ tone: o?.tone, edge: o?.edge, deco: o?.deco, b: o?.b });

export const qtyOf = (cart, id) => cart.reduce((n, i) => (i.id === id || String(i.id).startsWith(`${id}::`) ? n + i.qty : n), 0);
/** The price a card shows first: the first size that can be bought. */
export const shown = (p) => resolveSelection(p, openOption(p), []);
/** PocketLink Studio: two products of the shop, so that an empty cart has something to show. */
export const sampleCart = (products) => withPhoto(products).slice(0, 2).map((p) => { const now = shown(p); return { id: p.id, name: p.name, image: photoOf(p), price: Number(now.price) || 0, mrp: Number(now.mrp) || undefined, unit: p.unit, qty: 1 }; });
export const withOptions = hasAnyOptions;
/** The shop's own words for how long it takes: '2 to 4 days', but also 'Same day' or 'Within a week'. */
export const reaches = (days) => (/^\d/.test(days) ? `It reaches you in ${days}` : `Delivery: ${days}`);

/* ── photos ─────────────────────────────────────────────────────────────── */
/** Where the team's own photos are kept: in our storage, in a folder no shop has. */
export const TEAM_PHOTOS = '_studio';
const teamUrl = (file) => supabase.storage.from('product-images').getPublicUrl(`${TEAM_PHOTOS}/${file}`).data.publicUrl;
/**
 * The photo a design means, for this shop: { src, id?, name? }, or null. 'cover', 'p3'
 * for the third product with a photo (the last one when there are fewer), 'c2' for
 * the photo of the second category. A shop with services or rooms has other photos
 * too: of its work, of its rooms.
 */
export function photoAt(v, s) {
  if (!v || !s) return null;
  if (v.startsWith('f:')) return { src: teamUrl(v.slice(2)) };
  const cover = s.config?.coverImage; if (v === 'cover' && cover) return { src: cover };
  if (v.startsWith('c') && v !== 'cover') { const cats = categoryPhotos(s.config, s.products || s.config?.products).filter((c) => c.src); const c = cats[Math.min(cats.length, Number(v.slice(1))) - 1]; if (c) return { src: c.src, name: c.label }; }
  if (s.photos) { const own = photoChoices(s.config).filter((p) => p.id !== 'cover'); const x = own[Math.min(own.length, Number(v.slice(1)) || 1) - 1]; return x ? { src: x.src, name: x.label } : null; }
  const all = withPhoto(s.products || s.config?.products);
  const p = all[Math.min(all.length, v === 'cover' ? 1 : Number(v.slice(1))) - 1];
  return p ? { src: photoOf(p), id: p.id, name: p.name } : null;
}

/* ── space, size, place, background ─────────────────────────────────────── */
const px = (n) => `${n}px`;
/** The attributes and the style of a part's own box (design.mjs, cleanBox). */
export function boxOf(b, s) {
  if (!b) return { a: {}, style: undefined, pic: null };
  const look = s?.look; const pic = b.bg ? photoAt(b.bg, s) : null; const own = pic || b.col; const style = {};
  if (b.pt !== undefined) style['--pt'] = px(b.pt); if (b.pb !== undefined) style['--pb'] = px(b.pb); if (b.h) style['--h'] = px(b.h);
  if (b.fs && look) style['--lk-hs'] = String(Math.round(look.hs * b.fs * 1000) / 1000);
  if (own) Object.assign(style, colours(pic ? (b.light ? '#f6f6f4' : '#15191a') : b.col, look));
  if (pic) style['--dk'] = `${b.dk ?? 50}%`;
  const a = { 'data-b': '', 'data-pt': b.pt !== undefined ? '' : undefined, 'data-pb': b.pb !== undefined ? '' : undefined, 'data-h': b.h ? '' : undefined, 'data-w': b.w, 'data-ta': b.ta, 'data-va': b.va, 'data-on': b.on, 'data-pic': pic ? '' : undefined };
  return { a, style, pic, tone: own ? 'own' : undefined };
}
/** A colour of its own behind a part: the words, and the theme's main colour where it can be seen on it. */
export function colours(col, look) {
  const ink = onColor(col); const main = look && contrast(look.br, col) >= 3 ? look.br : ink;
  return { '--bg': col, '--ink': ink, '--bt': main, '--onbt': main === ink ? col : onColor(main), '--lk-brt': readable(main, col, ink) };
}

/* ── where a button goes ────────────────────────────────────────────────── */
export const mapLink = (c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.businessName, c.address].filter(Boolean).join(', '))}`;
/** { href, out? } for a link, { tap } for a button, or null when this shop has nothing there. `word`: what the button says by itself. */
export function wayTo(to, s) {
  const { config } = s;
  if (to === 'whatsapp') return config.whatsappNumber ? { href: whatsappLink(config.whatsappNumber, config.businessName, config.waMessage), out: true, word: 'Ask on WhatsApp' } : null;
  if (to === 'call') return config.phone ? { href: `tel:${config.phone}`, word: 'Call us' } : null;
  if (to === 'map') return config.address ? { href: mapLink(config), out: true, word: 'Show the way' } : null;
  if (to === 'top') return { tap: () => window.scrollTo({ top: 0, behavior: 'smooth' }), word: 'Back to the top' };
  if (to === 'offers') return { tap: () => { const el = document.querySelector('.lk-sale, [data-sale]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); else s.toProducts?.(); }, word: 'See the offers' };
  if (/^c\d$/.test(to || '')) { const cats = categoryPhotos(config, s.products || config.products); const c = cats[Number(to.slice(1)) - 1]; return c ? { tap: () => s.category?.(c.id), word: c.label } : null; }
  return { tap: () => s.toProducts?.(), word: s.toWord || 'Shop now' };
}

/** What the pieces of a header, a footer and a cart are given. */
export const gear = (props, place) => ({ ...props, in: place, home: props.onAll ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : undefined, chat: whatsappLink(props.config.whatsappNumber, props.config.businessName, props.config.waMessage) });
