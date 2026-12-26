import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { removePhoto, svcAdd, svcAddEvent, svcAlerts, svcBoard, svcBreakOff, svcListsSave, svcQuoteSet, svcSet, svcTeamSave } from '../utils/bookingService';
import { alertKey } from '../utils/booking';
import { alertNewOrder } from '../utils/notifySound';

const POLL_MS = 10000;
const NONE = [];

/**
 * A service shop's bookings on every screen of Manage.
 *
 * A small PIN-checked look every 10 seconds (svc_alerts) says what waits for the
 * owner; the whole board is read again only when that changed, after an action,
 * and every 40 seconds while a booking screen is open (`near`), so the team's
 * progress shows. `onFresh(alert)` fires, with the order chime, for something
 * that was not there on the last look.
 */
export function useBookings({ slug, pin, enabled = false, near = false, onFresh }) {
  const [board, setBoard] = useState(null);
  const [alerts, setAlerts] = useState(NONE);
  const [error, setError] = useState('');
  const seen = useRef(null);
  const refused = useRef(false);
  const fresh = useRef(onFresh);
  useEffect(() => { fresh.current = onFresh; });

  // A wrong PIN (changed on another device) stops every further look: each one
  // would count as a wrong try and lock the shop's address out.
  const load = useCallback(() => {
    if (refused.current) return Promise.resolve();
    return svcBoard(slug, pin).then((b) => { setBoard(b); setError(''); }, (e) => {
      if (e.code === '42501') refused.current = true;
      setError(e.message);
    });
  }, [slug, pin]);

  const look = useCallback(async (quiet = false) => {
    if (refused.current) return;
    let list;
    try { list = await svcAlerts(slug, pin); } catch (e) { if (e.code === '42501') refused.current = true; return; }
    if (!Array.isArray(list)) return;
    const before = seen.current;
    const news = before ? list.filter((a) => !before.has(alertKey(a))) : [];
    seen.current = new Set([...(before || []), ...list.map(alertKey)]);
    setAlerts(list);
    if (news.length) {
      load();
      if (!quiet) { alertNewOrder(); fresh.current?.(news[0]); }
    }
  }, [slug, pin, load]);

  useEffect(() => {
    if (!enabled || !slug || !pin) return undefined;
    refused.current = false;
    let alive = true;
    const tick = () => { if (alive) look(); };
    load(); tick();
    const id = setInterval(tick, POLL_MS);
    const onVisible = () => { if (!document.hidden) { tick(); if (alive) load(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [enabled, slug, pin, load, look]);
  useEffect(() => {
    if (!enabled || !near) return undefined;
    const id = setInterval(() => { if (!document.hidden) load(); }, 40000);
    return () => clearInterval(id);
  }, [enabled, near, load]);

  // Every action throws an Error whose message can be shown as it is.
  const actions = useMemo(() => {
    const whole = (b) => { setBoard(b); return b; };
    return {
      set: async (id, action, p) => {
        const b = await svcSet(slug, pin, id, action, p);
        setBoard((old) => (old ? { ...old, bookings: old.bookings.map((x) => (x.id === b.id ? b : x)) } : old));
        look(true);
        return b;
      },
      add: (kind, p) => svcAdd(slug, pin, kind, p).then(whole),
      breakOff: (id) => svcBreakOff(slug, pin, id).then(whole),
      team: (action, p) => svcTeamSave(slug, pin, action, p).then(whole),
      /** A price: resolves to the board with `opened` (its id) and `added` (the booking a yes made). */
      quote: (id, action, p) => svcQuoteSet(slug, pin, id, action, p).then((b) => { whole(b); look(true); return b; }),
      event: (p) => svcAddEvent(slug, pin, p).then(whole),
      lists: (p) => svcListsSave(slug, pin, p).then(whole),
      /** Who adds a photo to this booking, for PhotoAdd. */
      photoBy: (id) => ({ by: 'shop', key: slug, id, pin }),
      photoOff: (id, file) => removePhoto({ by: 'shop', key: slug, id, pin }, file).then(load),
    };
  }, [slug, pin, look, load]);

  return { board, alerts, error, reload: load, ...actions };
}
