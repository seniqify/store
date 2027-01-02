import { useEffect, useState } from 'react';
import { describeDiscount, describeSchedule, isBuyXGetY, isOfferLive, offerEndsAt } from '../utils/offers';
import { shopOffers } from '../../shared/plan-stage.mjs';
import { fetchReviews } from '../utils/reviewService';
import { bookingMode, bookingRules } from '../utils/booking';
import { indiaDay } from '../apps/apps.mjs';
import { keep, kept } from '../apps/saved.js';
import { inStudio, tryingOn } from '../utils/tryOn.js';
import { dayOn } from './clean.mjs';

/** What a theme's parts show that changes while the page is open: reviews, sales, what was looked at. */

const asked = {};
const ask = (slug) => { asked[slug] ||= fetchReviews(slug).then((r) => r || [], () => { delete asked[slug]; return []; }); return asked[slug]; };
/** The shop's reviews, asked for once and shared by every part that shows them; null until they are here. */
export function useReviews(slug) {
  const [all, setAll] = useState(null);
  useEffect(() => { if (!slug) return undefined; let alive = true; ask(slug).then((r) => { if (alive) setAll(r); }); return () => { alive = false; }; }, [slug]);
  return all;
}

/** The time, again every `ms`; it stands still when nothing needs it (ms 0). */
export function useNow(ms) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { if (!ms) return undefined; const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
/** When the shop is open. A shop with services says it in its booking settings, where its hours were asked for. */
export function hoursOf(config) {
  if (config.hours?.enabled || !Number.isInteger(config.booking?.open) || !['shop', 'visit'].includes(bookingMode(config))) return config.hours; const r = bookingRules(config);
  const t = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return { enabled: true, days: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { closed: r.off.includes(d), open: t(r.open), close: t(r.close) }])) };
}
/**
 * Does it show today? `o`: a section's box, a popup or a banner, with { from, to, yr }.
 * In Studio everything shows, so it can be worked on, until the team looks at the page
 * as it is on one day.
 */
export const isNow = (o) => { if (!o?.from && !o?.to) return true; const day = inStudio && window.parent.__plDay; return inStudio && !day ? true : dayOn(o, day || indiaDay()); };

/** The sales running now, the one that ends first at the front: [{ id, name, cut, when, end, category }]. */
export function salesNow(config, now = new Date()) {
  return shopOffers(config).filter((o) => isOfferLive(o, now)).map((o) => ({ id: o.id || o.name, name: o.name || 'Sale', cut: describeDiscount(o), when: o.schedule?.type === 'always' || !o.schedule?.type ? '' : describeSchedule(o), end: offerEndsAt(o, now), category: o.appliesTo === 'category' ? String(o.categoryId || '') : '', free: isBuyXGetY(o) }))
    .sort((a, b) => (a.end?.getTime() ?? Infinity) - (b.end?.getTime() ?? Infinity));
}
/** What is left until then: [['2', 'days'], ['05', 'hours'], ...]. Days only when there are some. */
export function left(end, now) {
  const s = Math.max(0, Math.floor((end - now) / 1000)); const two = (n) => String(n).padStart(2, '0'); const d = Math.floor(s / 86400);
  return [...(d ? [[String(d), d === 1 ? 'day' : 'days']] : []), [two(Math.floor(s / 3600) % 24), 'hours'], [two(Math.floor(s / 60) % 60), 'min'], [two(s % 60), 'sec']];
}

/** Remembers, on the customer's own phone, which products they opened. */
export function noteSeen(slug, id) {
  if (tryingOn || !slug || id === undefined || id === null) return;
  const x = String(id); const was = kept(slug, 'seen'); keep(slug, 'seen', [x, ...(Array.isArray(was) ? was : []).filter((y) => y !== x)].slice(0, 12));
}
