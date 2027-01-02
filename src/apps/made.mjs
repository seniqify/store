/**
 * A widget the team made in PocketLink Studio, for the owner's side (Manage > App
 * store): in the words of the ready ones, what its form starts with, how it is tried
 * on and how it is doing. Its design comes with the item from the store.
 * Pure: no React, no network.
 */
import { shopSort } from '../utils/shopSort.js';
import { cleanDays, dayOn, isDay, obj, words } from '../looks/clean.mjs';
import { asked, cleanWidget, isWidgetId } from '../looks/design.mjs';
import { answer, keepWidget, readyWidget, widgetFits } from '../looks/widget.mjs';
import { dayWords, indiaDay, readyApp } from './apps.mjs';
import { needs, startOf, stateOf, tryOf, tryPath } from './start.mjs';

const WHERE = { page: 'A part of your page', product: 'On the page of every product', pop: 'Opens over your page', bar: 'A line on your page' };

/** What the store says about it, in the same shape as APPS, with `d` (its design) and `v`; or null. */
export function madeApp(item) {
  const m = obj(item?.made); const d = isWidgetId(item?.id) ? cleanWidget(m.d) : null; if (!d) return null;
  const gives = (Array.isArray(m.gives) ? m.gives : []).map((g) => words(g, 80)).filter(Boolean).slice(0, 6); const n = asked(d).length;
  return { id: item.id, kind: 'widget', name: words(m.name || item.name, 60), line: words(m.line, 120) || words(m.suits, 120) || WHERE[d.wid], about: words(m.about, 400) || `${WHERE[d.wid]}, in the colours of your shop.`, fits: d.fits, d, v: Number(m.v) || 1,
    gives: gives.length ? gives : ['In the colours and letters of your shop', ...(n ? [n === 1 ? 'You fill in one thing yourself' : `You fill in ${n} things yourself`] : []), ...(d.days ? ['You choose the days'] : []), 'Phone and computer, both'] };
}
export const madeFits = (app, config) => widgetFits(app.d, shopSort(config));

/** What the team wrote where the owner may write: shown in the form until they do. A photo has none: it is one of the shop's. */
export const given = (a) => (a.p === 'photo' ? '' : a.p === 'bar' || ['text', 'list'].includes(a.p) ? a.x.x : a.p === 'product' ? '' : a.p === 'video' ? a.x.v : a.p === 'clock' ? a.x.un : a.x.t) || '';
/** Only what is really the owner's: words that are still the team's stay the team's, so a newer version can bring better ones. */
export function keepMade(app, draft) {
  const s = obj(draft); const own = Object.fromEntries(asked(app.d).map((a) => [a.id, answer(a, obj(s.own)[a.id]), answer(a, given(a))]).filter(([, v, team]) => v && v !== team).map(([id, v]) => [id, v]));
  const { on: _, ...rest } = keepWidget(app.d, { ...s, own }); return rest;
}
const wrongDays = (app, s) => app.d.days && isDay(s?.from) && isDay(s?.to) && s.to < s.from;
/** The day it comes back, or comes for the first time; '' when that is never. */
function comes(s, today) {
  if (!s.from) return ''; if (!s.yr) return s.from > today ? s.from : '';
  const day = (y) => `${y}${s.from.slice(4)}`; const y = Number(today.slice(0, 4)); return [day(y), day(y + 1), day(y + 4)].find((x) => isDay(x) && x > today) || '';
}
export function stateMade(app, set, config, now = new Date()) {
  if (set?.on !== true) return { key: 'off', text: 'Not in use' };
  const today = indiaDay(now); const s = { ...set, d: set.d || app.d };
  if (readyWidget(s, shopSort(config), today)) return { key: 'on', text: 'On your page' };
  const days = cleanDays(s); if (s.d?.days && !dayOn(days, today)) { const next = comes(days, today); return next ? { key: 'later', text: `Comes on ${dayWords(next)}` } : { key: 'over', text: 'Its days are over. Choose new ones.' }; }
  return { key: 'fix', text: 'Something is missing. Open it and check.' };
}

/** The same questions for a ready one and for one made in Studio. */
export const helpOf = (app) => (app.d ? {
  start: () => ({}),
  tryOn: (set) => { const { from: _f, to: _t, yr: _y, ...rest } = keepMade(app, set); return { ...rest, d: app.d }; },
  ready: (set) => !wrongDays(app, set), state: (set, config, now) => stateMade(app, set, config, now), needs: () => '',
  path: (slug, config) => tryPath(app.d.wid === 'product' ? 'arrival' : app.id, slug, config, {}).replace('tryapp=arrival', `tryapp=${app.id}`),
} : {
  start: (config, now) => startOf(app.id, config, now), tryOn: (set, config, now) => tryOf(app.id, set, config, now),
  ready: (set, config) => readyApp(app.id, set, config), state: (set, config, now) => stateOf(app.id, set, config, now), needs: () => needs(app.id),
  path: (slug, config, set) => tryPath(app.id, slug, config, set),
});
