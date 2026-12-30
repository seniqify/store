import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { stayTeam, stayTeamDo } from '../utils/stayService';

/**
 * Housekeeping, spa and activities of a lodge or resort (stay_team), as much as
 * this PIN may see. Read every 12 seconds while a screen that shows it is open
 * (`near`), else once a minute for the numbers in the menu. An action's answer is
 * the whole picture again. A refused PIN stops every further look: each one
 * would count as a wrong try.
 */
export function useTeam({ slug, pin, enabled = false, near = false, every = 12000, onRefused }) {
  const [team, setTeam] = useState(null);
  const [error, setError] = useState('');
  const refused = useRef(false);
  const turn = useRef(0);
  const told = useRef(onRefused);
  useEffect(() => { told.current = onRefused; });

  const load = useCallback(() => {
    if (refused.current) return Promise.resolve();
    const mine = turn.current;
    return stayTeam(slug, pin).then((t) => { if (mine === turn.current) setTeam(t); setError(''); }, (e) => {
      if (e.code === '42501') { refused.current = true; told.current?.(); }
      setError(e.message);
    });
  }, [slug, pin]);

  useEffect(() => {
    if (!enabled || !slug || !pin) return undefined;
    refused.current = false;
    load();
    const look = () => { if (!document.hidden) load(); };
    const id = setInterval(look, near ? every : 60000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [enabled, near, every, slug, pin, load]);

  const act = useCallback((action, p) => {
    turn.current += 1;
    return stayTeamDo(slug, pin, action, p).then((t) => { turn.current += 1; setTeam(t); return t; }, (e) => { load(); throw e; });
  }, [slug, pin, load]);

  return useMemo(() => ({ team, error, reload: load, act }), [team, error, load, act]);
}
