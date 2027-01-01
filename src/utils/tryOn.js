/**
 * Trying something on before it is bought: Manage > App store shows the shop's own
 * page in a frame, /{slug}?try=<theme> or /{slug}?tryapp=<widget>. Only inside a
 * frame of our own site: the same link opened on its own, or in someone else's
 * page, is the ordinary shop. While trying on nothing is saved, sent or counted.
 */
const ask = (() => {
  try {
    if (window.self === window.top || window.parent.location.origin !== window.location.origin) return null;
    return new URLSearchParams(window.location.search);
  } catch { return null; }
})();
const get = (k) => ask?.get(k) || '';

/** The theme being tried, with what was chosen there, or null. */
export const TRY_LOOK = get('try') ? { id: get('try'), title: get('title'), photo: get('photo'), color: get('color') } : null;
/** The widget being tried. Its settings are long, so the frame asks the page around it for them. */
export const TRY_APP = get('tryapp') ? { id: get('tryapp'), set: () => { try { return JSON.parse(JSON.stringify(window.parent.__plTryApp || {})); } catch { return {}; } } } : null;
export const tryingOn = Boolean(TRY_LOOK || TRY_APP);
/** For what a visitor would really send: a booking, a room, a request. */
export function onlyTrying() {
  if (tryingOn) throw Object.assign(new Error('You are only trying this on. Nothing is booked or sent.'), { why: 'trying' });
}
