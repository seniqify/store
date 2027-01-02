/**
 * A widget made in PocketLink Studio, on a shop: { on, v, name, d, own, from, to, where }
 * in config.apps['sw-…']. The database writes v, name and d (the design that was for
 * sale when the owner saved); own, the days and the place are the owner's. All of it
 * is checked here before it is drawn.
 *
 * Pure: no React, no network.
 */
import { BLOCKS } from './blocks.mjs';
import { cleanDays, dayOn, isDay, lines, obj, photoUrl, video, words } from './clean.mjs';
import { asked, cleanWidget } from './design.mjs';

/** What the owner wrote for one block or banner, checked; '' when it is nothing. */
export function answer(a, v) {
  if (a.ask && a.p === 'bar') return lines(v, 360);
  const may = BLOCKS[a.p]; if (!may) return '';
  if (a.p === 'photo') return photoUrl(v); if (a.p === 'product') return ['string', 'number'].includes(typeof v) ? String(v).slice(0, 80) : ''; if (a.p === 'video') return video(v) ? v : ''; if (a.p === 'clock') return isDay(v) ? v : '';
  return may.x ? lines(v, may.x) : words(v, may.t);
}
const INTO = { photo: 'url', product: 'pid', video: 'v', clock: 'un', text: 'x', list: 'x', bar: 'x' };
/** The design with the owner's own words and pictures in it. Where they gave none, the team's stay. */
export function filled(d, own) {
  const mine = obj(own); const copy = structuredClone(d);
  for (const a of asked(copy)) { const v = answer(a, mine[a.id]); if (v) a.x[INTO[a.p] || 't'] = v; }
  return copy;
}
/** What goes into the shop's settings: only what was really given. */
export function keepWidget(d, given) {
  const s = obj(given); const own = {}; for (const a of asked(d)) { const v = answer(a, obj(s.own)[a.id]); if (v) own[a.id] = v; }
  return { on: s.on === true, ...(Object.keys(own).length ? { own } : {}), ...(d.days ? cleanDays(s) : {}), ...(s.where === 'top' && d.wid === 'page' ? { where: 'top' } : {}) };
}
/** May it be on a shop of this kind (shopSort)? */
export const widgetFits = (d, sort) => d.fits.includes(sort) || (sort === 'service-plain' && d.fits.includes('service'));
const full = (d) => Boolean(d.top ? d.top.length : d.po ? d.po[0].bl.length : d.ba[0].x);
/** { d, where } ready to draw, or null: not complete, not for this shop, or not today. `making`: in Studio, where it may still be empty. */
export function readyWidget(set, sort, today, making = false) {
  const d = cleanWidget(obj(set).d); if (!d || !widgetFits(d, sort) || (d.days && !dayOn(cleanDays(set), today))) return null;
  const mine = filled(d, set.own); return making || full(mine) ? { d: mine, where: set.where === 'top' ? 'top' : '' } : null;
}
