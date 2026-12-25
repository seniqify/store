import { useCallback, useEffect, useRef, useState } from 'react';
import { waState } from '../utils/waService';

/**
 * Is a shop's own WhatsApp number open for this shop, and how is it doing?
 *
 *   const wa = useWaState({ slug, pin, enabled, near });   // wa.state is null until answered
 *
 * One question when Manage opens. It is asked again only for a shop that has
 * connected its number (every 20 s on the WhatsApp page, every minute on the
 * others, for the unread number in the menu), and never while the page is
 * hidden. When it cannot be asked, what was known stays.
 */
export function useWaState({ slug, pin, enabled = true, near = false }) {
  const [state, setState] = useState(null);
  const turn = useRef(0);
  const refresh = useCallback(async () => {
    turn.current += 1; const me = turn.current;
    const s = await waState(slug, pin);
    if (me === turn.current) setState((old) => (s.failed && old ? old : s));
    return s;
  }, [slug, pin]);

  useEffect(() => { if (enabled && slug && pin) refresh(); }, [enabled, slug, pin, refresh]);
  const again = Boolean(enabled && (state?.failed || (state?.available && (near || state.account?.connected))));
  useEffect(() => {
    if (!again) return undefined;
    const run = () => { if (!document.hidden) refresh(); };
    const id = setInterval(run, near ? 20000 : 60000);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', run); };
  }, [again, near, refresh]);
  return { state, refresh };
}
