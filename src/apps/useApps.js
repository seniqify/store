import { useEffect, useMemo, useState } from 'react';
import { inStudio, STUDIO_APP, TRY_APP, tryingOn } from '../utils/tryOn.js';
import { isPage } from './pageOn.js';

// The widgets and connectors are files of their own. A shop that has none of them
// never loads anything of this.
const has = (config) => Boolean(config && ((TRY_APP && !isPage(TRY_APP.id)) || STUDIO_APP || Object.entries(config.apps || {}).some(([id, a]) => a?.on === true && !isPage(id))));
/** One that was made in PocketLink Studio: it is drawn with the parts of a theme, a file of its own. */
const hasOwn = (config) => Boolean(STUDIO_APP || TRY_APP?.id.startsWith('sw-') || Object.entries(config?.apps || {}).some(([id, a]) => id.startsWith('sw-') && a?.on === true));
const live = {};
const load = (own) => (live[own] ? Promise.resolve(live[own]) : Promise.all([import('./live.js'), own ? import('../looks/Widgets.jsx') : {}, own ? import('../looks/widget.mjs') : {}]).then(([a, b, c]) => { live[own] = { ...a, ...b, ...c }; return live[own]; }));
if (typeof window !== 'undefined' && has(window.__PL_CONFIG__?.config)) load(hasOwn(window.__PL_CONFIG__.config)).catch(() => {});

/** { set, parts, config, look } for the page, or null. Settings that are not complete, or not for today, are left out. */
export function useApps(config, look = null) {
  const wants = has(config); const own = hasOwn(config); const [, setLoaded] = useState(0); const parts = wants ? live[own] || null : null;
  useEffect(() => {
    if (!wants || parts) return undefined;
    let alive = true; load(own).then(() => { if (alive) setLoaded((n) => n + 1); }).catch(() => {});
    return () => { alive = false; };
  }, [wants, own, parts]);
  // In PocketLink Studio the widget changes while the page stays.
  const [made, setMade] = useState(STUDIO_APP);
  useEffect(() => { if (!inStudio) return undefined; const f = (e) => setMade(e.detail); window.addEventListener('pl-app', f); return () => window.removeEventListener('pl-app', f); }, []);
  const apps = useMemo(() => {
    if (!wants || !parts) return null;
    const set = parts.appsOf(config, { tried: made || (TRY_APP && { id: TRY_APP.id, set: TRY_APP.set() }), own: inStudio && parts.readyWidget ? (a, b, c) => parts.readyWidget(a, b, c, true) : parts.readyWidget });
    return Object.keys(set).length ? { set, parts, config, look } : null;
  }, [wants, parts, config, made, look]);
  // Google Analytics, Google Ads and Clarity: the shop's own accounts. Never while trying on.
  const tags = JSON.stringify(['google-analytics', 'google-ads', 'clarity'].map((k) => apps?.set[k] || null)); const demo = Boolean(config?.demo);
  useEffect(() => (parts && !tryingOn && !demo ? parts.startTags(JSON.parse(tags)) : undefined), [parts, tags, demo]);
  return apps;
}
