// Not components: class names and a hook the booking screens share.
import { useEffect, useRef } from 'react';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const inputCls = 'w-full min-h-[46px] rounded-xl border border-gray-300 bg-white px-3.5 text-[16px] text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[var(--ac)]/40 focus:border-[var(--ac)]';

/** Keeps the chosen button of a sideways row in view. */
export function useInView(key) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; const on = el?.querySelector('[aria-pressed=true]');
    if (on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [key]);
  return ref;
}
