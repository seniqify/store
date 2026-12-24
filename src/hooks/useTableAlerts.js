import { useCallback, useEffect, useRef, useState } from 'react';
import { dineAlerts } from '../utils/dineService';
import { EMPTY, alertKeys, cleanAlerts, freshAlerts, ringAgain } from '../utils/tableAlerts';
import { ringTables } from '../utils/notifySound';

const POLL_MS = 10000;

/**
 * The restaurant's live alerts, on every screen of Manage (until 24 December
 * 2026 a waiter call showed only on the open Tables screen, without a sound).
 *
 *   const { waiting, kitchen, unsettled, refresh } = useTableAlerts({ slug, pin, enabled, onFresh });
 *
 * `onFresh(alerts)` fires for alerts that were not there on the last look. The
 * sound plays for them, and again every 30 seconds while somebody waits.
 * A screen left open in the background keeps polling: the tablet at the
 * counter must ring even when another window is on top.
 */
export function useTableAlerts({ slug, pin, enabled = true, onFresh }) {
  const [state, setState] = useState(EMPTY);
  const seen = useRef(null);
  const lastRing = useRef(0);
  const refused = useRef(false);
  const onFreshRef = useRef(onFresh);
  useEffect(() => { onFreshRef.current = onFresh; });

  const look = useCallback(async (quiet = false) => {
    if (refused.current) return;
    let d;
    try { d = cleanAlerts(await dineAlerts(slug, pin)); } catch (e) {
      // The PIN was changed on another device: stop. Each try counts as a wrong
      // PIN, and ten of them would lock the shop's address out for 15 minutes.
      if (e.code === '42501') refused.current = true;
      return;   // no internet: try again in 10 s
    }
    const fresh = freshAlerts(seen.current, d);
    seen.current = new Set([...(seen.current || []), ...alertKeys(d)]);
    setState(d);
    if (quiet) return;
    if (fresh.length) onFreshRef.current?.(fresh);
    if (fresh.length || ringAgain(d.waiting, lastRing.current)) { lastRing.current = Date.now(); ringTables(); }
  }, [slug, pin]);

  useEffect(() => {
    if (!enabled || !slug || !pin) return undefined;
    refused.current = false;
    let alive = true;
    const tick = () => { if (alive) look(); };
    tick();
    const id = setInterval(tick, POLL_MS);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [slug, pin, enabled, look]);

  /** After the owner answered something here: update without ringing. */
  const refresh = useCallback(() => look(true), [look]);
  return { ...state, refresh };
}
