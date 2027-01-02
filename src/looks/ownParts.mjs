/**
 * What a shop's owner fills in for the sections of a theme that show the shop's own
 * videos, questions, photos or codes (Manage > App store > My theme). It is kept with
 * the theme the shop wears, config.theme.look.own = { videos, questions, ... }, and
 * checked here before it is drawn. A widget of the same kind that the shop has on
 * fills the section too, and is then not shown a second time.
 *
 * Pure: no React, no network.
 */
import { cleanApp, photo, text } from '../apps/apps.mjs';
import { GOES, SECTIONS } from './design.mjs';
import { isCouponLive } from '../utils/offers.js';
import { shopCoupons } from '../../shared/plan-stage.mjs';

const arr = (v) => (Array.isArray(v) ? v : []);
const CLEAN = {
  slider: (o) => { const all = arr(o.list).slice(0, 8).map((x) => ({ src: photo(x?.src), t: text(x?.t, 60), s: text(x?.s, 120), to: GOES.includes(x?.to) ? x.to : '' })).filter((x) => x.src); return all.length > 1 ? { list: all } : null; },
  gallery: (o) => { const all = [...new Set(arr(o.list).map(photo).filter(Boolean))].slice(0, 12); return all.length > 2 ? { list: all } : null; },
  coupon: (o, c, now) => { const codes = arr(o.codes).map((x) => text(x, 24).toUpperCase()); const all = shopCoupons(c, +now).filter((x) => x?.code && codes.includes(String(x.code).toUpperCase()) && isCouponLive(x, now)).slice(0, 4); return all.length ? { list: all } : null; },
};
for (const id of ['videos', 'questions', 'before-after', 'story']) CLEAN[id] = (o, c, now) => cleanApp(id, o, c, now);

/** Everything an owner can fill in, by the name it has in `own`. */
export const OWN_PARTS = Object.freeze(Object.keys(CLEAN));
/** What this theme asks of the owner: the names, in the order they are on the page. */
export const asks = (look) => [...new Set([...(look?.top || []), ...(look?.after || []), ...(look?.un || [])].map((o) => SECTIONS[o?.t ?? o]?.own).filter(Boolean))];
/** What was filled in for one of them, ready to draw, or null. `title`: only when the owner wrote one. */
export function ownPart(id, look, config, now = new Date()) {
  const mine = look?.mine?.[id]; const app = config?.apps?.[id];
  for (const o of [mine, app?.on === true ? app : null]) {
    const ok = o && typeof o === 'object' ? CLEAN[id](o, config, now) : null;
    if (ok) return { ...ok, title: text(o.title, 60) };
  }
  return null;
}
/** The widgets a theme's own sections already show, on every screen. */
export const shownByTheme = (look, config) => [...(look?.top || []), ...(look?.after || [])].filter((o) => o?.t && !o.b?.on).map((o) => SECTIONS[o.t]?.own).filter((id) => id && config?.apps?.[id]?.on && ownPart(id, look, config));
/** What goes into the shop's settings: everything that was typed, for the theme that is worn and for others, or null when there is nothing. */
export function keepOwn(own) {
  const out = {};
  for (const id of OWN_PARTS) if (own?.[id] && typeof own[id] === 'object' && Object.values(own[id]).some((v) => (Array.isArray(v) ? v.length : v))) out[id] = own[id];
  // The words and photos a theme asks for by itself (design.mjs, asked): { a1: '…' }.
  const said = Object.entries(own?.asks && typeof own.asks === 'object' ? own.asks : {}).filter(([k, v]) => /^a\d{1,2}$/.test(k) && typeof v === 'string' && v.trim()); if (said.length) out.asks = Object.fromEntries(said);
  return Object.keys(out).length ? out : null;
}
