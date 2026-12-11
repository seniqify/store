// Dine-in state for a restaurant's / hotel's main page (2026-12-11): the shop's
// tables and rooms, the one the guest picked, and an order waiting for the staff.
// The screens are in src/components/store/DineInPick.jsx.
import { useCallback, useEffect, useState } from 'react';
import { dinePlaces, dinePickStatus } from '../utils/dineService';
import { tableKey } from '../utils/dine';
import { read, write, pendKey, placeKey } from '../utils/dinePickStore';

/** Dine-in state for the main page: the shop's places, the picked one, an order waiting for the staff. */
export function useDineIn({ slug, active, navigate }) {
  const [places, setPlaces] = useState(null);
  const [placeId, setPlaceId] = useState(() => read(sessionStorage, placeKey(slug)));
  const [pending, setPending] = useState(() => {
    const p = read(localStorage, pendKey(slug));
    return p && Date.now() - p.at < 6 * 3600000 ? p : null;
  });
  const [status, setStatus] = useState('waiting');
  const [sendOpen, setSendOpen] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (!active || places !== null) return undefined;
    let alive = true;
    dinePlaces(slug).then((r) => { if (alive) setPlaces(Array.isArray(r) ? r : []); }).catch(() => { if (alive) setPlaces([]); });
    return () => { alive = false; };
  }, [active, places, slug]);

  // Waiting for the staff: ask every few seconds; on the OK, open the place's page.
  useEffect(() => {
    if (!pending) return undefined;
    let alive = true;
    const ask = async () => {
      try {
        const r = await dinePickStatus(slug, pending.token);
        if (!alive || !r) return;
        if (r.status === 'ok' && r.code) {
          write(localStorage, pendKey(slug), null);
          navigate(`/${slug}/t/${tableKey(r.label, r.code)}`);
        } else setStatus(r.status);
      } catch { /* try again on the next tick */ }
    };
    ask();
    const t = setInterval(ask, 4000);
    return () => { alive = false; clearInterval(t); };
  }, [pending, slug, navigate]);

  const place = (places || []).find((p) => p.id === placeId) || null;
  const pick = useCallback((id) => { setPlaceId(id); setHint(false); write(sessionStorage, placeKey(slug), id); }, [slug]);
  const start = useCallback((r) => {
    const p = { token: r.token, label: r.label, kind: r.kind, at: Date.now() };
    write(localStorage, pendKey(slug), p);
    setStatus('waiting');
    setPending(p);
  }, [slug]);
  const dismiss = useCallback(() => { write(localStorage, pendKey(slug), null); setPending(null); setStatus('waiting'); }, [slug]);

  return {
    places, place, pick, pending, status, start, dismiss, hint,
    sendOpen, openSend: () => setSendOpen(true), closeSend: () => setSendOpen(false),
    needPlace: () => setHint(true),
    ready: !!place && !pending,
  };
}

