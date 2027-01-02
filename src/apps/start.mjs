/**
 * For the owner's side of the widgets and connectors (Manage > App store): what the
 * form starts with, what is shown while trying one on, and how it is doing now.
 * Pure: no React, no network.
 */
import { shopCoupons } from '../../shared/plan-stage.mjs';
import { isCouponLive } from '../utils/offers.js';
import { APPS, SIZE_TABLES, appsOf, arrivalDay, dayWords, firstQuestions, indiaDay, nextFestivals, readyApp } from './apps.mjs';

const photoOf = (p) => (Array.isArray(p?.images) ? p.images.find(Boolean) : null) || p?.image || '';
const real = (src) => typeof src === 'string' && (/^https:\/\//.test(src) || /^\/[^/]/.test(src));
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** The coupons that work today, for the boxes where one is chosen. */
export const couponsNow = (config, now = new Date()) => shopCoupons(config, +now).filter((c) => c?.code && isCouponLive(c, now));
/** The shop's own photos that can be put in a widget. */
export const shopPhotos = (config) => [...new Set([...(config?.booking?.photos || []), ...(config?.stay?.types || []).flatMap((t) => t?.photos || []), config?.coverImage, ...(config?.products || []).map(photoOf)].filter(real))];

const DAY = [[420, 'Morning tea', 'With the birds, on the veranda'], [510, 'Breakfast', ''], [660, 'A walk around', 'We show you the place'], [780, 'Lunch', 'Hot from our kitchen'], [1020, 'Tea and snacks', ''], [1170, 'Evening fire', 'Stories and songs'], [1260, 'Dinner', '']];

/** What the form shows before the owner has written anything: made from the shop's own settings. */
export function startOf(id, config, now = new Date()) {
  const name = config?.businessName || 'our shop'; const coupons = couponsNow(config, now); const today = indiaDay(now);
  switch (id) {
    case 'offer-card': return { title: coupons.length ? 'A small gift for you' : `Welcome to ${name}`.slice(0, 60), text: coupons.length ? 'Use this code when you order today.' : 'See what is new with us this week.', code: coupons[0]?.code || '', button: '', wait: 6, again: 7 };
    case 'scratch': return { title: 'Scratch and win', codes: coupons.slice(0, 1).map((c) => c.code), again: 30 };
    case 'arrival': return { pin: String(config?.pincode || '').replace(/\D/g, '').slice(0, 6), city: 1, state: 3, rest: 6, cut: 16, off: [0] };
    case 'sizes': {
      // The ready tables for this shop's kind of goods: for shoes and clothes one for women, on its own
      // categories, and one for everything else.
      const cats = (config?.categories || []).filter((c) => c?.id !== 'all' && c?.label); const said = [config?.category, config?.tagline, name, ...cats.map((c) => c.label)].join(' ');
      const her = cats.filter((c) => /women|ladies|girl|kurti|saree|frock/i.test(c.label)).map((c) => String(c.id)); const rest = cats.map((c) => String(c.id)).filter((id) => !her.includes(id));
      const [men, women] = /shoe|footwear|sandal|chappal|slipper|flip.?flop/i.test(said) ? ['shoes-men', 'shoes-women'] : /shirt|kurt|dress|cloth|garment|fashion|boutique|wear/i.test(said) ? ['shirts-men', 'kurtis'] : [];
      const of = (key, on) => sizeTable(SIZE_TABLES.find((t) => t.key === key), on);
      if (men) return { tables: her.length && rest.length ? [of(men, rest), of(women, her)] : her.length || /women|ladies|boutique/i.test(said) ? [of(women, [])] : [of(men, [])] };
      const other = SIZE_TABLES.find((t) => ['bangles', 'beds'].includes(t.key) && t.match.test(said)) || SIZE_TABLES[0];
      return { tables: [sizeTable(other)] };
    }
    case 'festive': { const [, from, to, art, say] = nextFestivals(today)[0]; return { art, say, from: from && from > today ? from : today, to: to || plus(today, 7) }; }
    case 'videos': return { title: 'Watch us', list: [{ u: '', t: '' }] };
    case 'questions': return { list: firstQuestions(config) };
    case 'before-after': return { title: 'Before and after', list: [{ a: '', b: '', t: '' }] };
    case 'day-plan': return { title: 'A day with us', list: DAY.map(([m, t, d]) => ({ m, t, d })) };
    case 'story': return { title: 'Our story', text: '', photo: '', since: '', sign: '' };
    default: return {};
  }
}
export const sizeTable = (t, cats = []) => ({ title: t.title, note: t.note, cats, head: [...t.head], rows: t.rows.map((r) => [...r]) });

/**
 * What is shown on the owner's page while trying a widget on, or null when it needs
 * something of theirs first (`needs` says what). Dates are moved to today, and where
 * only photos or words are missing the shop's own stand in.
 */
export function tryOf(id, set, config, now = new Date()) {
  const today = indiaDay(now); const s = { ...set };
  if (id === 'festive') Object.assign(s, { from: today, to: today });
  if (id === 'before-after' && !readyApp(id, s, config)) { const [a, b] = shopPhotos(config); if (a && b) s.list = [{ a, b, t: 'Your own two photos come here' }]; }
  if (id === 'story' && !readyApp(id, s, config)) Object.assign(s, { text: `A few lines about you come here: who started ${config?.businessName || 'the shop'}, since when, and what you care about.`, photo: s.photo || shopPhotos(config)[0] || '' });
  if (id === 'arrival' && !readyApp(id, s, config)) s.pin = '411001';
  return readyApp(id, s, config) ? s : null;
}
export function needs(id) {
  return { scratch: 'The card hides one of your coupons, and you have none that works today. Make a coupon first.', 'offer-card': 'Choose a coupon that works today, or show the card without one.', videos: 'Paste one of your YouTube links to see it on your page.', 'before-after': 'Add two photos to see it on your page.' }[id] || 'Fill this in to see it on your page.';
}

/** The product that shows a design for its page best: in stock, with choices, and with more photos than the others. */
export function bestPhotos(config) {
  const all = (config?.products || []).filter((p) => p?.id != null && p.name && photoOf(p)); const worth = (p) => (p.inStock === false ? -50 : 0) + Math.min(6, (p.images || []).filter(Boolean).length) * 2 + (p.variants?.options?.length > 1 ? 3 : 0) + (p.description ? 2 : 0);
  return all.reduce((best, p) => (!best || worth(p) > worth(best) ? p : best), null);
}
/** The page on which the widget is seen: a product for the two that live there, else the shop. */
export function tryPath(id, slug, config, set) {
  if (APPS[id]?.page) { const p = bestPhotos(config); return p ? `/${slug}/p/${encodeURIComponent(p.id)}?tryapp=${id}` : `/${slug}?tryapp=${id}`; }
  const q = `?tryapp=${id}`; const open = (config?.products || []).filter((p) => p?.id != null && p.name && p.inStock !== false);
  if (id !== 'arrival' && id !== 'sizes') return `/${slug}${q}`;
  const p = (id === 'sizes' && open.find((x) => (set?.tables || []).some((t) => !t.cats?.length || t.cats.includes(String(x.category))))) || open.find(photoOf) || open[0];
  return p ? `/${slug}/p/${encodeURIComponent(p.id)}${q}` : `/${slug}${q}`;
}

/**
 * How a bought widget or connector is doing: { key, text }.
 *   off     not on the page      on      customers see it, or it is working
 *   later   its days come        over    its days are gone      fix    something is missing
 */
export function stateOf(id, set, config, now = new Date()) {
  if (set?.on !== true) return { key: 'off', text: 'Not in use' };
  const widget = APPS[id]?.kind === 'widget';
  if (appsOf({ ...config, apps: { [id]: set } }, { now })[id]) return { key: 'on', text: APPS[id]?.page ? 'On every product' : widget ? 'On your page' : 'Working' };
  const today = indiaDay(now);
  if (id === 'festive' && set.from > today) return { key: 'later', text: `Comes on ${dayWords(set.from)}` };
  if (id === 'festive' && set.to < today) return { key: 'over', text: 'This festival is over. Choose the next one.' };
  return { key: 'fix', text: id === 'scratch' || id === 'offer-card' ? 'Its coupon has ended. Choose another one.' : 'Something is missing. Open it and check.' };
}

/** The number in whatever the owner pastes: only the number, or the whole piece of code they were given. */
export function readId(id, pasted) {
  const t = String(pasted || '').trim();
  if (id === 'google-analytics') return (/\bG-[A-Z0-9]{6,14}\b/i.exec(t)?.[0] || t).toUpperCase().slice(0, 20);
  if (id === 'google-ads') return /\bAW-\d{8,13}\/[\w-]{6,40}/.exec(t)?.[0] || /\bAW-\d{8,13}\b/.exec(t)?.[0] || t.slice(0, 70);
  if (id === 'clarity') return (/["']script["']\s*,\s*["']([a-z0-9]{8,14})["']/i.exec(t)?.[1] || /clarity\.(?:ms\/tag|microsoft\.com\/projects\/view)\/([a-z0-9]{8,14})/i.exec(t)?.[1] || t).toLowerCase().slice(0, 20);
  if (id === 'google-search') return /content=["']([^"']+)["']/i.exec(t)?.[1] || t.slice(0, 120);
  return t;
}

/** "Reaches you by …" for the picture in the store. */
export const sampleDay = (now = new Date()) => dayWords(arrivalDay({ pin: '411001', city: 1, state: 3, rest: 5, cut: 16, off: [0] }, '560001', now).day);
