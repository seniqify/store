import { useEffect, useMemo, useRef, useState } from 'react';
import { dressed, fontUrl, lookAttrs, lookOf, lookVars } from './looks.mjs';
import { inStudio, TRY_LOOK as TRY, tryingOn } from '../utils/tryOn.js';

export { tryingOn };

// The parts are files of their own, one for each kind of page, loaded only for a
// shop that wears a theme.
const FILES = { product: () => import('./product.js'), service: () => import('./ServiceLook.jsx'), hotel: () => import('./hotel.js'), page: () => import('./PageParts.jsx') };
const parts = {};
/** Has the team added sections, popups or banners to a page for services or rooms? */
const added = (look) => look.made && look.fits[0] !== 'product' && Boolean(look.top?.length || look.after?.length || look.po || look.ba);
export const lookFile = (look) => (added(look) ? `${look.fits[0]}+page` : look.fits[0]);
const load = (file) => (file.includes('+') ? Promise.all(file.split('+').map((f) => FILES[f]())).then((all) => Object.assign({}, ...all)) : FILES[file]());
export const loadParts = (file) => (parts[file] ? Promise.resolve(parts[file]) : load(file).then((m) => { parts[file] = m; return m; }));
if (typeof window !== 'undefined') {
  const first = lookOf(window.__PL_CONFIG__?.config, TRY);
  if (first) loadParts(lookFile(first)).catch(() => {});
}

export function useFont(look) {
  const href = look ? fontUrl(look) : null; const id = look ? `pl-look-font-${look.made ? look.font : look.id}` : null;
  useEffect(() => {
    if (!href || document.getElementById(id)) return;
    document.head.appendChild(Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href }));
  }, [href, id]);
}

/**
 * { look, parts, waiting, config } for a shop page. Without a theme: look null and
 * the settings as they came. If the parts cannot be loaded (an old tab after an
 * update), the shop shows its ordinary page: it can always be bought from.
 */
export function useLook(config) {
  // In PocketLink Studio the theme changes while the page stays.
  const [tried, setTried] = useState(TRY); const shop = useRef(config); useEffect(() => { shop.current = config; });
  useEffect(() => {
    if (!inStudio) return undefined;
    let off = null; let alive = true;
    import('./studioFrame.js').then((m) => { if (alive) off = m.listen(setTried, () => shop.current); }, () => {});
    return () => { alive = false; off?.(); };
  }, []);
  const look = useMemo(() => lookOf(config, tried), [config, tried]);
  const file = look ? lookFile(look) : '';
  const [, setLoaded] = useState(0);
  const [failed, setFailed] = useState(false);
  const wants = Boolean(look); const loaded = parts[file] || null;
  useEffect(() => {
    if (!wants || loaded || failed) return undefined;
    let alive = true;
    loadParts(file).then(() => { if (alive) setLoaded((n) => n + 1); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [wants, loaded, failed, file]);

  const on = wants && loaded ? look : null;
  useFont(on);
  const key = on ? JSON.stringify([lookAttrs(on), on.on, lookVars(on)]) : '';
  useEffect(() => {
    if (!key) return undefined;
    const [said, ink, all] = JSON.parse(key); const el = document.documentElement;
    const vars = Object.entries(all).filter(([k]) => k.startsWith('--lk-'));   // the brand colours are ThemeApplier's
    const attrs = Object.entries({ ...said, 'data-on': ink === '#ffffff' ? 'light' : 'dark' });
    attrs.forEach(([k, v]) => el.setAttribute(k, v));
    vars.forEach(([k, v]) => el.style.setProperty(k, v));
    return () => { attrs.forEach(([k]) => el.removeAttribute(k)); vars.forEach(([k]) => el.style.removeProperty(k)); };
  }, [key]);

  const out = useMemo(() => {
    const c = on ? dressed(config, on) : config;
    // While trying on, an order is only played: nothing is saved, sent or counted.
    return c && tryingOn ? { ...c, demo: true, metaPixelId: '', meta: null } : c;
  }, [config, on]);
  return { look: on, parts: loaded, waiting: wants && !loaded && !failed, config: out };
}
