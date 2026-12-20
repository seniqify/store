import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  advanceSettings, advanceAmount, canAskAdvance, ADVANCE_MIN, ADVANCE_MAX, REMIND_LANGS,
} from '../../../shared/advance.mjs';

/**
 * Settings › Advance payment (founder-approved mockup, 20 December 2026).
 * The customer pays a part now, through the shop's own Razorpay, and the rest
 * on delivery. Saved in config.payments.advance; the database reads it
 * (public.advance_rule) to decide each order. Its own Save, like the COD
 * switch above it, because the page's Save button is far below.
 */
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const SAMPLE = 2000;   // the preview order

export default function AdvanceSettings({ config, themeColor = '#0d9488', onSave, saveStatus }) {
  const saved = advanceSettings(config);
  const [d, setD] = useState(saved);
  const live = canAskAdvance(config?.payments);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const now = advanceAmount(d, SAMPLE, config?.cart);

  const card = 'rounded-2xl border border-gray-100 bg-white p-4 space-y-3';
  const h = 'text-[13.5px] font-extrabold text-gray-900';
  const radio = (on) => `w-full text-left rounded-xl border px-3.5 py-3 flex gap-3 items-start min-h-11 ${on ? 'bg-gray-50' : 'bg-white border-gray-200'}`;
  const dot = (on) => (
    <span className="mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0" style={{ borderColor: on ? themeColor : '#9ca3af' }}>
      {on && <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: themeColor }} />}
    </span>
  );
  const chip = (on) => `min-h-11 px-3.5 rounded-xl border text-[13px] font-bold ${on ? 'bg-gray-50' : 'bg-white border-gray-200 text-gray-700'}`;
  const chipStyle = (on) => (on ? { borderColor: themeColor, color: themeColor, borderWidth: 2 } : undefined);
  const numInput = 'w-24 h-11 rounded-xl border border-gray-200 bg-white px-3 text-[15px] font-semibold focus:outline-none focus:ring-2 focus:ring-gray-200';
  const toInt = (v) => Number(String(v).replace(/\D/g, '').slice(0, 6)) || 0;

  const CHECKS = [
    ['firstBig', <>First order from this number, above <input aria-label="First order above, rupees" inputMode="numeric" className={`${numInput} ml-1`} value={d.firstBigAbove}
      onChange={(e) => set({ firstBigAbove: toInt(e.target.value) })} /></>],
    ['address', 'Address has no house or flat number'],
    ['refused', 'Refused or returned a parcel before'],
    ['big', <>Any order above <input aria-label="Any order above, rupees" inputMode="numeric" className={`${numInput} ml-1`} value={d.bigAbove}
      onChange={(e) => set({ bigAbove: toInt(e.target.value) })} /></>],
    ['pincode', 'Pincode where 2 or more of your parcels came back'],
  ];

  return (
    <div className="space-y-3" id="advance-payment">
      <div className={card}>
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-gray-50">
            <ShieldCheck size={20} style={{ color: themeColor }} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-extrabold text-gray-900">Advance payment</p>
            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
              Customers pay a part now and the rest at the door. Fewer fake and refused cash-on-delivery orders.
            </p>
          </div>
          <button type="button" role="switch" aria-checked={d.on} aria-label="Ask for an advance" disabled={!live}
            onClick={() => set({ on: !d.on })}
            className="relative w-12 h-7 rounded-full flex-shrink-0 disabled:opacity-40 mt-1"
            style={{ backgroundColor: d.on ? themeColor : '#d1d5db' }}>
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${d.on ? 'right-1' : 'left-1'}`} />
          </button>
        </div>
        {!live && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            Needs online payments (Razorpay) switched on in live mode, above. Advances go straight to your own Razorpay account.
          </p>
        )}
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
          On PocketLink, <b>27%</b> of cash-on-delivery parcels came back. Prepaid: <b>3%</b>.
        </p>
      </div>

      {d.on && live && (
        <>
          <div className={card}>
            <p className={h}>Who pays an advance?</p>
            {[
              ['smart', 'Smart (recommended)', 'Only orders that look risky. Good customers never pay it.'],
              ['all', 'Every cash-on-delivery order', 'Everyone pays a part now.'],
              ['above', `Orders from ${inr(d.above)}`, 'Small orders stay plain cash on delivery.'],
            ].map(([k, t, sub]) => (
              <button key={k} type="button" onClick={() => set({ mode: k })} aria-pressed={d.mode === k}
                className={radio(d.mode === k)} style={d.mode === k ? { borderColor: themeColor } : undefined}>
                {dot(d.mode === k)}
                <span><span className="block text-[13.5px] font-bold text-gray-900">{t}</span><span className="block text-xs text-gray-500 mt-0.5">{sub}</span></span>
              </button>
            ))}
            {d.mode === 'above' && (
              <label className="flex items-center gap-2 text-[13px] text-gray-700">Orders from ₹
                <input inputMode="numeric" className={numInput} value={d.above} onChange={(e) => set({ above: toInt(e.target.value) })} />
              </label>
            )}
            {d.mode === 'smart' && (
              <div className="rounded-xl border border-gray-100 bg-gray-50/60 px-3.5 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 pt-1 pb-1">Ask when an order has any of these</p>
                {CHECKS.map(([k, label]) => (
                  <label key={k} className="flex items-center gap-3 py-2 border-t border-gray-100 first-of-type:border-t-0 min-h-11">
                    <input type="checkbox" className="w-5 h-5 flex-shrink-0" checked={d.checks[k]} style={{ accentColor: themeColor }}
                      onChange={(e) => set({ checks: { ...d.checks, [k]: e.target.checked } })} />
                    <span className="text-[13px] text-gray-800 leading-snug flex flex-wrap items-center">{label}</span>
                  </label>
                ))}
                <p className="text-xs font-semibold text-emerald-700 pt-2 pb-1">Never asked: customers with 2 or more delivered orders and none returned.</p>
              </div>
            )}
          </div>

          <div className={card}>
            <p className={h}>How much?</p>
            <div className="grid grid-cols-3 gap-1.5 bg-gray-100 rounded-xl p-1">
              {[['fixed', 'Fixed ₹'], ['pct', '% of order'], ['ship', 'Delivery + COD fee']].map(([k, t]) => (
                <button key={k} type="button" onClick={() => set({ amountType: k })} aria-pressed={d.amountType === k}
                  className={`min-h-11 rounded-lg text-[12.5px] font-bold px-1 ${d.amountType === k ? 'bg-white shadow-sm' : 'text-gray-600'}`}
                  style={d.amountType === k ? { color: themeColor } : undefined}>{t}</button>
              ))}
            </div>
            {d.amountType === 'fixed' && (
              <label className="flex items-center justify-between gap-2 text-[13px] text-gray-700">Advance amount (₹)
                <input inputMode="numeric" className={numInput} value={d.fixed} onChange={(e) => set({ fixed: toInt(e.target.value) })} />
              </label>
            )}
            {d.amountType === 'pct' && (
              <label className="flex items-center justify-between gap-2 text-[13px] text-gray-700">Part of the order (%)
                <input inputMode="numeric" className={numInput} value={d.pct} onChange={(e) => set({ pct: Math.min(50, toInt(e.target.value)) })} />
              </label>
            )}
            {d.amountType === 'ship' && (
              <p className="text-[13px] text-gray-700">Your delivery charge plus COD fee: what a return costs you.</p>
            )}
            <p className="text-xs text-gray-500">Smallest advance {inr(ADVANCE_MIN)}, largest {inr(ADVANCE_MAX)}.</p>
            <p className="text-[13px] rounded-xl px-3 py-2.5 bg-gray-50 text-gray-800">
              On a {inr(SAMPLE)} order: <b>{inr(now)} now</b>, {inr(SAMPLE - now)} at the door.
            </p>
          </div>

          <div className={card}>
            <p className={h}>Cash on delivery for these orders</p>
            {[['hide', 'Don’t offer it. Advance or pay in full.'], ['allow', 'Offer it too (with your COD fee, if you set one)']].map(([k, t]) => (
              <button key={k} type="button" onClick={() => set({ riskyCod: k })} aria-pressed={d.riskyCod === k}
                className={radio(d.riskyCod === k)} style={d.riskyCod === k ? { borderColor: themeColor } : undefined}>
                {dot(d.riskyCod === k)} <span className="text-[13.5px] font-semibold text-gray-900">{t}</span>
              </button>
            ))}
          </div>

          <div className={card}>
            <label className="flex items-center gap-3 min-h-11">
              <span className={`${h} flex-1`}>Reward for paying in full now</span>
              <input type="checkbox" className="w-5 h-5" checked={d.reward.on} style={{ accentColor: themeColor }}
                onChange={(e) => set({ reward: { ...d.reward, on: e.target.checked } })} />
            </label>
            {d.reward.on && (
              <div className="flex gap-2 flex-wrap">
                {[['flat', 50, '₹50 off'], ['flat', 100, '₹100 off'], ['pct', 2, '2% off']].map(([type, value, t]) => {
                  const on = d.reward.type === type && d.reward.value === value;
                  return <button key={t} type="button" aria-pressed={on} onClick={() => set({ reward: { on: true, type, value } })} className={chip(on)} style={chipStyle(on)}>{t}</button>;
                })}
              </div>
            )}
            <p className="text-xs text-gray-500">Shown at checkout on “Pay in full now”, for every order paid online.</p>
          </div>

          <div className={card}>
            <p className={h}>If the advance isn’t paid</p>
            <label className="flex items-center gap-3 min-h-11">
              <span className="flex-1 text-[13px] text-gray-800">Remind them on WhatsApp after 30 minutes <span className="text-gray-500">(free, once)</span></span>
              <input type="checkbox" className="w-5 h-5" checked={d.remind} style={{ accentColor: themeColor }}
                onChange={(e) => set({ remind: e.target.checked })} />
            </label>
            {d.remind && (
              <div>
                <p className="text-xs text-gray-500 mb-1.5">Reminder language</p>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Reminder language">
                  {REMIND_LANGS.map(({ key, label }) => (
                    <button key={key} type="button" aria-pressed={d.remindLang === key} onClick={() => set({ remindLang: key })}
                      className={chip(d.remindLang === key)} style={chipStyle(d.remindLang === key)}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            <label className="flex items-center justify-between gap-2 text-[13px] text-gray-700">After (hours)
              <select className={`${numInput} w-28`} value={d.unpaid.hours} onChange={(e) => set({ unpaid: { ...d.unpaid, hours: Number(e.target.value) } })}>
                {[2, 6, 12, 24].map((n) => <option key={n} value={n}>{n} hours</option>)}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[['cancel', 'Cancel the order'], ['cod', 'Keep it as COD']].map(([k, t]) => (
                <button key={k} type="button" aria-pressed={d.unpaid.after === k} onClick={() => set({ unpaid: { ...d.unpaid, after: k } })}
                  className={chip(d.unpaid.after === k)} style={chipStyle(d.unpaid.after === k)}>{t}</button>
              ))}
            </div>
          </div>

          <div className={card}>
            <p className={h}>Refunds</p>
            <p className="text-[13px] text-gray-700">You cancel: the full advance goes back, always.</p>
            <p className="text-xs text-gray-500">Customer cancels before it ships:</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={d.refund.customerCancel === 'all'} onClick={() => set({ refund: { ...d.refund, customerCancel: 'all' } })}
                className={chip(d.refund.customerCancel === 'all')} style={chipStyle(d.refund.customerCancel === 'all')}>Give it all back</button>
              <button type="button" aria-pressed={d.refund.customerCancel === 'keep'} onClick={() => set({ refund: { ...d.refund, customerCancel: 'keep' } })}
                className={chip(d.refund.customerCancel === 'keep')} style={chipStyle(d.refund.customerCancel === 'keep')}>Keep {inr(d.refund.keep)}</button>
            </div>
            {d.refund.customerCancel === 'keep' && (
              <label className="flex items-center justify-between gap-2 text-[13px] text-gray-700">You keep (₹)
                <input inputMode="numeric" className={numInput} value={d.refund.keep} onChange={(e) => set({ refund: { ...d.refund, keep: toInt(e.target.value) } })} />
              </label>
            )}
            <p className="text-xs text-gray-500">Customers see this rule after they pay. Refund from the cancelled order in Orders: it goes back through your Razorpay.</p>
          </div>
        </>
      )}

      {live && (
        <div className="flex items-center gap-3">
          <button type="button" disabled={!dirty || saveStatus === 'saving'} onClick={() => onSave?.(d)}
            className="h-11 px-5 rounded-xl text-white text-[14px] font-bold disabled:opacity-40" style={{ backgroundColor: themeColor }}>
            {saveStatus === 'saving' ? 'Saving…' : 'Save advance payment'}
          </button>
          {!dirty && saveStatus === 'saved' && <span className="text-xs font-semibold text-emerald-700">Saved</span>}
        </div>
      )}
    </div>
  );
}
