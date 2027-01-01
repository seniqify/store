import { formatINR } from '../../../utils/currency';

// The App store's buttons, cards and words, in one place.
export const mainBtn = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl text-[14px] font-bold text-white transition active:scale-[0.98] disabled:opacity-60';
export const lineBtn = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl text-[14px] font-bold text-gray-900 bg-white border border-gray-200 hover:bg-gray-50 transition active:scale-[0.98] disabled:opacity-60';
export const card = 'rounded-2xl bg-white border border-gray-200';
export const box = 'w-full min-h-12 px-3.5 rounded-xl border border-gray-200 bg-white text-[15px] text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-gray-100 focus:border-gray-400';
export const TONE = {
  ok:   'bg-emerald-50 text-emerald-700 border-emerald-100',
  wait: 'bg-amber-50 text-amber-700 border-amber-100',
  err:  'bg-rose-50 text-rose-700 border-rose-100',
};
export const rupees = (paise) => formatINR((Number(paise) || 0) / 100);
export const dayOf = (iso) => { const t = new Date(iso); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); };
export const none = () => {};
/** The edge of a chosen box, in the shop's colour. */
export const chosen = (on, color) => (on ? { borderColor: color, boxShadow: `0 0 0 1px ${color}` } : undefined);
