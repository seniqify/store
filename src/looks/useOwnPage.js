import { Fragment, useEffect, useMemo, useState } from 'react';
import { pageOn } from '../apps/pageOn.js';
import { loadParts, useFont } from './useLook.js';

if (typeof window !== 'undefined' && pageOn(window.__PL_CONFIG__?.config)) loadParts('product').catch(() => {});

/**
 * The page of a product that the shop bought on its own: { look, parts, Wrap }, or null.
 * It stands on the theme the shop wears, or on the plain look with the shop's own colour.
 * `waiting` while its file comes; if it does not come, products open on the ordinary page.
 */
export function useOwnPage(config, worn) {
  const id = pageOn(config); const [got, setGot] = useState({ id: '', parts: null });
  useEffect(() => {
    if (!id) return undefined;
    let alive = true; const done = (parts) => { if (alive) setGot({ id, parts }); };
    loadParts('product').then(done, () => done(null)); return () => { alive = false; };
  }, [id]);
  const page = useMemo(() => {
    if (!id) return null; if (got.id !== id) return { waiting: true }; if (!got.parts) return null;
    return { look: got.parts.withPage(worn || got.parts.plainLook(config), id, !worn), parts: got.parts, Wrap: worn ? Fragment : got.parts.Box };
  }, [id, got, worn, config]);
  useFont(worn ? null : page?.look || null);
  return page;
}
