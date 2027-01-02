import { useLayoutEffect, useRef } from 'react';

/** Huge words that fit. A Studio theme may have wide letters: then they are made smaller until the longest line fits; `most` over 1: also larger, until it fills the width. */
export function useFit(fit, n, most = 1) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current; if (!fit || !el) return undefined; let has = 1;
    const measure = () => {
      const wide = Math.max(...[...el.children].map((x) => x.offsetWidth)) / has; const next = wide > 0 ? Math.min(most, el.clientWidth / wide) : 1;
      if (Math.abs(next - has) > 0.004) { has = next; el.style.setProperty('--fit', next); }
    };
    measure(); const ro = new ResizeObserver(measure); for (const x of [el, ...el.children]) ro.observe(x);
    return () => ro.disconnect();
  }, [fit, n, most]);
  return box;
}
