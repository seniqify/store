import { useCallback, useSyncExternalStore } from 'react';

// Small things an app keeps on the customer's own phone. Private mode: kept while the page is open.
const memory = {}; const listeners = new Set();
const key = (slug, what) => `pl_app_${what}_${slug}`;
export function kept(slug, what) {
  const k = key(slug, what);
  if (!(k in memory)) { try { memory[k] = JSON.parse(localStorage.getItem(k)); } catch { memory[k] = null; } }
  return memory[k];
}
export function keep(slug, what, value) {
  const k = key(slug, what); memory[k] = value;
  try { localStorage.setItem(k, JSON.stringify(value)); } catch { /* private mode */ }
  listeners.forEach((f) => f());
}
const hear = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const useKept = (slug, what) => useSyncExternalStore(hear, () => kept(slug, what), () => null);

const NONE = [];
/** The products this customer likes: [ids], and a way to change them. */
export function useSaved(slug) {
  const ids = useKept(slug, 'saved'); const list = Array.isArray(ids) ? ids : NONE;
  const flip = useCallback((id) => { const now = Array.isArray(kept(slug, 'saved')) ? kept(slug, 'saved') : []; const x = String(id); keep(slug, 'saved', now.includes(x) ? now.filter((y) => y !== x) : [x, ...now].slice(0, 100)); }, [slug]);
  return [list, flip];
}

/** A coupon the customer won or took: it waits in the coupon box of the order page (CustomerDetailsForm). */
export const takeCode = (slug, code) => { try { sessionStorage.setItem(`pl_code_${slug}`, code); } catch { /* private mode */ } };
