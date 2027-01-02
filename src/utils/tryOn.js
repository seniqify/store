/**
 * Trying something on before it is bought: Manage > App store shows the shop's own
 * page in a frame, /{slug}?try=<theme> or /{slug}?tryapp=<widget>. Only inside a
 * frame of our own site: the same link opened on its own, or in someone else's
 * page, is the ordinary shop. While trying on nothing is saved, sent or counted.
 *
 * PocketLink Studio shows one of our own shops the same way, /{slug}?studio=1, and
 * sends the theme it is making as it changes (src/looks/studioFrame.js).
 */
const ask = (() => {
  try {
    if (window.self === window.top || window.parent.location.origin !== window.location.origin) return null;
    return new URLSearchParams(window.location.search);
  } catch { return null; }
})();
const get = (k) => ask?.get(k) || '';
/** What the page around the frame keeps for it, as a copy; null when there is nothing. */
const given = (k) => { try { return JSON.parse(JSON.stringify(window.parent[k] ?? null)); } catch { return null; } };

export const inStudio = get('studio') === '1';
/** The theme being tried, with what was chosen there, or null. A theme made in Studio brings its design. */
export const TRY_LOOK = inStudio ? given('__plStudio') : get('try') ? { id: get('try'), title: get('title'), photo: get('photo'), color: get('color'), ...(given('__plTryLook') || {}) } : null;
/** A widget that is being made in Studio: { id, set }, or null. Everything Studio can choose is then the widget's. */
export const STUDIO_APP = inStudio ? given('__plStudioApp') : null;
/** The widget being tried. Its settings are long, so the frame asks the page around it for them. */
export const TRY_APP = get('tryapp') ? { id: get('tryapp'), set: () => given('__plTryApp') || {} } : null;
export const tryingOn = Boolean(inStudio || TRY_LOOK || TRY_APP);
/** For what a visitor would really send: a booking, a room, a request. */
export function onlyTrying() {
  if (tryingOn) throw Object.assign(new Error('You are only trying this on. Nothing is booked or sent.'), { why: 'trying' });
}
