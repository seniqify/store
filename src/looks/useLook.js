import { useEffect, useMemo, useState } from 'react';
import { dressed, fontUrl, lookOf, lookVars } from './looks.mjs';

/**
 * Trying a theme on before it is bought: Manage > App store shows the shop's own
 * page in a frame, /{slug}?try=<theme>. Only inside a frame of our own site: the
 * same link opened on its own, or in someone else's page, is the ordinary shop.
 */
const TRY = (() => {
  try {
    if (window.self === window.top || window.parent.location.origin !== window.location.origin) return null;
    const q = new URLSearchParams(window.location.search);
    return q.get('try') ? { id: q.get('try'), title: q.get('title') || '', photo: q.get('photo') || '', color: q.get('color') || '' } : null;
  } catch { return null; }
})();
export const tryingOn = Boolean(TRY);

// The parts are a file of their own, loaded only for a shop that wears a theme.
let parts = null;
const load = () => import('./LookParts.jsx').then((m) => { parts = m; return m; });
if (typeof window !== 'undefined' && (TRY || window.__PL_CONFIG__?.config?.theme?.look)) load().catch(() => {});

export function useFont(look) {
  const href = look ? fontUrl(look) : null; const id = look ? `pl-look-font-${look.id}` : null;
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
  const look = useMemo(() => lookOf(config, TRY), [config]);
  const [loaded, setLoaded] = useState(parts);
  const [failed, setFailed] = useState(false);
  const wants = Boolean(look);
  useEffect(() => {
    if (!wants || loaded || failed) return undefined;
    let alive = true;
    load().then((m) => { if (alive) setLoaded(m); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [wants, loaded, failed]);

  const on = wants && loaded ? look : null;
  useFont(on);
  const key = on ? JSON.stringify([on.id, on.on, lookVars(on)]) : '';
  useEffect(() => {
    if (!key) return undefined;
    const [id, ink, all] = JSON.parse(key); const el = document.documentElement;
    const vars = Object.entries(all).filter(([k]) => k.startsWith('--lk-'));   // the brand colours are ThemeApplier's
    el.setAttribute('data-look', id); el.setAttribute('data-on', ink === '#ffffff' ? 'light' : 'dark');
    vars.forEach(([k, v]) => el.style.setProperty(k, v));
    return () => { el.removeAttribute('data-look'); el.removeAttribute('data-on'); vars.forEach(([k]) => el.style.removeProperty(k)); };
  }, [key]);

  const out = useMemo(() => {
    const c = on ? dressed(config, on) : config;
    // While trying on, an order is only played: nothing is saved, sent or counted.
    return c && tryingOn ? { ...c, demo: true, metaPixelId: '', meta: null } : c;
  }, [config, on]);
  return { look: on, parts: loaded, waiting: wants && !loaded && !failed, config: out };
}
