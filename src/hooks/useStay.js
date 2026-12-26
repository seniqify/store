import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stayAdd, stayAlerts, stayBoard, stayCards, stayRegister, stayRoom, staySet } from '../utils/stayService';
import { alertNewOrder } from '../utils/notifySound';

const POLL_MS = 10000;
const NONE = [];
/** A guest who writes twice is new twice. */
export const stayAlertKey = (a) => `${a.id}|${a.kind}|${a.at}`;

/**
 * A hotel's rooms on every screen of Manage (useBookings, for rooms).
 *
 * A small PIN-checked look every 10 seconds (stay_alerts) says what is new; the
 * whole board is read again only when that changed, after an action, and every 40
 * seconds while a hotel screen is open (`near`). `onFresh(alert)` fires, with the
 * order chime, for something that was not there on the last look.
 */
export function useStay({ slug, pin, enabled = false, near = false, onFresh }) {
  const [board, setBoard] = useState(null);
  const [alerts, setAlerts] = useState(NONE);
  const [error, setError] = useState('');
  const seen = useRef(null);
  const refused = useRef(false);
  const fresh = useRef(onFresh);
  // An action's answer is newer than a read that started before it.
  const turn = useRef(0);
  useEffect(() => { fresh.current = onFresh; });

  // A wrong PIN (changed on another device) stops every further look: each one
  // would count as a wrong try and lock the shop's address out.
  const load = useCallback(() => {
    if (refused.current) return Promise.resolve();
    const mine = turn.current;
    return stayBoard(slug, pin).then((b) => { if (mine === turn.current) setBoard(b); setError(''); }, (e) => {
      if (e.code === '42501') refused.current = true;
      setError(e.message);
    });
  }, [slug, pin]);

  const look = useCallback(async (quiet = false) => {
    if (refused.current) return;
    let list;
    try { list = await stayAlerts(slug, pin); } catch (e) { if (e.code === '42501') refused.current = true; return; }
    if (!Array.isArray(list)) return;
    const before = seen.current;
    const news = before ? list.filter((a) => !before.has(stayAlertKey(a))) : [];
    seen.current = new Set([...(before || []), ...list.map(stayAlertKey)]);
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
    const whole = (b) => { turn.current += 1; setBoard(b); look(true); return b; };
    return {
      set: (id, action, p) => staySet(slug, pin, id, action, p).then(whole),
      add: (p) => stayAdd(slug, pin, p).then(whole),
      room: (room, action, p) => stayRoom(slug, pin, room, action, p).then(whole),
      register: (from, to) => stayRegister(slug, pin, from, to),
      cards: () => stayCards(slug, pin),
    };
  }, [slug, pin, look]);

  return { board, alerts, error, reload: load, ...actions };
}
