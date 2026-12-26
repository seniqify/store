// The plan ladder in the dashboard (shared/plan-stage.mjs, approved mockup
// Kvqoukw2tSsNZ2khNRNkSJ): the strip across the top, the once-a-day renew
// pop-up, the "closed" screen of a paused shop and the "locked" screen of a
// limited one. Renewing goes to the existing checkout with the shop's number.
import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { PACKAGES, packagePerMonth } from '../../utils/planLimits';
import { bannerFor, dayLabel, rememberPhone } from '../../utils/planLadder';
import { planStage } from '../../../shared/plan-stage.mjs';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const TONE = {
  amber:  'bg-amber-500 text-white',
  red:    'bg-red-600 text-white',
  orange: 'bg-orange-600 text-white',
  dark:   'bg-red-900 text-white',
};

export function PlanBanner({ config }) {
  const b = bannerFor(config);
  if (!b) return null;
  return (
    <div role="status" className={`${TONE[b.tone]} text-center text-xs font-semibold px-4 py-2`}>
      {b.text}{' '}
      <a href="/plans" onClick={() => rememberPhone(config)} className="underline underline-offset-2 whitespace-nowrap">{b.cta} →</a>
    </div>
  );
}

/** The three packages as choices, and the pay button. */
function Packages({ config, themeColor }) {
  const [pick, setPick] = useState('halfyearly');
  const chosen = PACKAGES.find((p) => p.key === pick) || PACKAGES[1];
  return (
    <div className="space-y-2.5">
      {PACKAGES.map((p) => {
        const on = p.key === pick;
        return (
          <button key={p.key} type="button" onClick={() => setPick(p.key)} aria-pressed={on}
            className={['w-full flex items-center gap-3 text-left rounded-2xl border-2 px-4 py-3 transition', on ? 'bg-emerald-50/60' : 'bg-white border-gray-200'].join(' ')}
            style={on ? { borderColor: themeColor } : undefined}>
            <span className="w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0" style={{ borderColor: on ? themeColor : '#d1d5db' }}>
              {on && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: themeColor }} />}
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-extrabold text-gray-900">{p.label}
                {p.tag && <span className="ml-2 text-[10.5px] font-extrabold uppercase tracking-wide text-emerald-700">{p.tag}</span>}</span>
              <span className="block text-xs text-gray-500">{inr(packagePerMonth(p))} a month</span>
            </span>
            <span className="text-lg font-extrabold text-gray-900">{inr(p.price)}</span>
          </button>
        );
      })}
      <a href={`/checkout/premium?period=${chosen.key}`} onClick={() => rememberPhone(config)}
         className="mt-1 w-full inline-flex items-center justify-center h-12 rounded-xl text-white text-[15px] font-extrabold active:scale-[0.98] transition"
         style={{ backgroundColor: themeColor }}>
        Pay {inr(chosen.price)} by UPI or card
      </a>
      <p className="text-center text-[11.5px] text-gray-500">Renews by auto-pay · GST included · stop any time</p>
    </div>
  );
}

/** Once a day while grace or limited. `numbers`: { orders, value } of the last 30 days, or null. */
export function RenewPopup({ config, themeColor, numbers, onClose }) {
  const s = planStage(config);
  const title = s.stage === 'limited' ? 'Your shop is limited' : 'Your plan has ended';
  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Renew your plan">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="px-5 pt-5 pb-4 text-white relative" style={{ background: `linear-gradient(135deg, ${themeColor}, ${themeColor}cc)` }}>
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 w-9 h-9 rounded-full bg-white/15 flex items-center justify-center"><X size={18} /></button>
          <p className="text-[11px] font-bold uppercase tracking-widest text-white/80">{title}</p>
          <h2 className="text-xl font-extrabold mt-1 pr-8">Keep {config.businessName || 'your shop'} growing</h2>
          {numbers && numbers.orders > 0 && (
            <p className="text-sm text-white/90 mt-1.5">In the last 30 days PocketLink brought you <b className="text-white">{numbers.orders} {numbers.orders === 1 ? 'order' : 'orders'} worth {inr(numbers.value)}</b>.</p>
          )}
          {s.stage === 'grace' && <p className="text-xs text-white/85 mt-1.5">Everything works until {dayLabel(s.limitedFrom - 1)}.</p>}
          {s.stage === 'limited' && <p className="text-xs text-white/85 mt-1.5">Orders still come in. On {dayLabel(s.pausedFrom)} your shop stops taking orders.</p>}
        </div>
        <div className="p-5 space-y-3">
          <Packages config={config} themeColor={themeColor} />
          <button type="button" onClick={onClose} className="w-full text-sm font-bold text-gray-600 py-2">Remind me tomorrow</button>
        </div>
      </div>
    </div>
  );
}

/** The dashboard of a paused shop: closed for customers, renew, or look at old orders. */
export function PausedScreen({ config, themeColor, onOrders, what = 'orders' }) {
  const s = planStage(config);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4">
        <p className="text-base font-extrabold text-red-900">Your shop is closed for customers</p>
        <p className="text-sm text-red-800/90 mt-1">Since {dayLabel(s.pausedFrom)}. Renew and it opens again at once, with all your products, customers and settings.</p>
      </div>
      <div className="rounded-2xl border border-gray-100 bg-white shadow-sm p-4">
        <p className="text-base font-extrabold text-gray-900 mb-3">Choose a package</p>
        <Packages config={config} themeColor={themeColor} />
      </div>
      <button type="button" onClick={onOrders} className="w-full h-11 rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-800">
        See your old {what}
      </button>
    </div>
  );
}

/** A section a limited shop cannot use until it renews. */
export function LockedScreen({ config, what }) {
  return (
    <div className="rounded-2xl border border-orange-200 bg-orange-50 px-5 py-6 text-center">
      <span className="mx-auto w-12 h-12 rounded-full bg-white border border-orange-200 flex items-center justify-center"><Lock size={20} className="text-orange-700" /></span>
      <p className="text-base font-extrabold text-gray-900 mt-3">{what} is locked until you renew</p>
      <p className="text-sm text-gray-600 mt-1">Your orders still come in and you can ship them. Renew and everything comes back at once.</p>
      <a href="/plans" onClick={() => rememberPhone(config)} className="mt-4 inline-flex items-center justify-center h-11 px-5 rounded-xl bg-orange-600 text-white text-sm font-extrabold">Renew from {inr(Math.min(...PACKAGES.map((p) => p.price)))}</a>
    </div>
  );
}
