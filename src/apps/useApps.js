import { useEffect, useMemo, useState } from 'react';
import { TRY_APP, tryingOn } from '../utils/tryOn.js';

// The widgets and connectors are files of their own. A shop that has none of them
// never loads anything of this.
const has = (config) => Boolean(config && (TRY_APP || Object.values(config.apps || {}).some((a) => a?.on === true)));
let live = null;
const load = () => import('./live.js').then((m) => { live = m; return m; });
if (typeof window !== 'undefined' && has(window.__PL_CONFIG__?.config)) load().catch(() => {});

/** { set, parts, config } for the page, or null. Settings that are not complete, or not for today, are left out. */
export function useApps(config) {
  const wants = has(config); const [parts, setParts] = useState(live);
  useEffect(() => {
    if (!wants || parts) return undefined;
    let alive = true; load().then((m) => { if (alive) setParts(m); }).catch(() => {});
    return () => { alive = false; };
  }, [wants, parts]);
  const apps = useMemo(() => {
    if (!wants || !parts) return null;
    const set = parts.appsOf(config, { tried: TRY_APP && { id: TRY_APP.id, set: TRY_APP.set() } });
    return Object.keys(set).length ? { set, parts, config } : null;
  }, [wants, parts, config]);
  // Google Analytics, Google Ads and Clarity: the shop's own accounts. Never while trying on.
  const tags = JSON.stringify(['google-analytics', 'google-ads', 'clarity'].map((k) => apps?.set[k] || null)); const demo = Boolean(config?.demo);
  useEffect(() => (parts && !tryingOn && !demo ? parts.startTags(JSON.parse(tags)) : undefined), [parts, tags, demo]);
  return apps;
}
