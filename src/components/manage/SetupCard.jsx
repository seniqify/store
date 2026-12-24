// Home: "Finish setting up" until the shop finishes the one-time setup
// (SetupTab). Each step shows done or not; "Continue setup" opens it at the
// first open step. "Hide for now" hides it on this device for a few days.
import { useEffect, useState } from 'react';
import { Check, ListChecks } from 'lucide-react';
import { getStoreBilling } from '../../utils/billingService';
import { setupProgress, showSetupCard, readHiddenAt, hideSetupCard } from '../../utils/shopSetup';

export default function SetupCard({ slug, pin, config, themeColor, isService = false, isRestaurant = false, onOpen }) {
  const [billing, setBilling] = useState(null);
  const [hiddenAt, setHiddenAt] = useState(() => readHiddenAt(slug));

  useEffect(() => {
    let alive = true;
    getStoreBilling(slug, pin).then((d) => alive && setBilling(d || {})).catch(() => {});
    return () => { alive = false; };
  }, [slug, pin]);

  if (!showSetupCard(billing, hiddenAt)) return null;
  const prog = setupProgress(config, billing, { isService, isRestaurant });
  const left = prog.total - prog.done;

  return (
    <section aria-labelledby="setup-card-h" className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden mb-5">
      <div className="px-4 pt-4 pb-3 flex items-center gap-3 flex-wrap" style={{ background: `linear-gradient(135deg, ${themeColor}14, transparent)` }}>
        <div className="w-9 h-9 rounded-xl grid place-items-center flex-shrink-0" style={{ background: `${themeColor}1f`, color: themeColor }}>
          <ListChecks size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest" style={{ color: themeColor }}>Finish setting up</p>
          <h2 id="setup-card-h" className="m-0 text-base font-extrabold text-gray-900">
            {prog.done} of {prog.total} done{left ? `. ${left} ${left === 1 ? 'step' : 'steps'} left.` : '.'}
          </h2>
        </div>
        <button type="button" onClick={onOpen} className="h-10 px-4 rounded-xl text-sm font-bold text-white" style={{ backgroundColor: themeColor }}>
          Continue setup
        </button>
      </div>
      <ul className="list-none m-0 p-0 divide-y divide-gray-100">
        {prog.steps.map((s, i) => (
          <li key={s.key} className={`flex items-center gap-3 px-4 py-2.5 ${!s.done && i === prog.next ? 'bg-amber-50/60' : ''}`}>
            <span className={`w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold flex-shrink-0 ${s.done ? 'bg-emerald-500 text-white' : 'border-2 border-gray-300 text-gray-500'}`}>
              {s.done ? <Check size={13} strokeWidth={3} /> : i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-gray-900">{s.title}</span>
              <span className="block text-xs text-gray-500">{s.sub}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="px-4 py-2.5 border-t border-gray-100 flex justify-end">
        <button type="button" onClick={() => { hideSetupCard(slug); setHiddenAt(Date.now()); }} className="text-xs font-semibold text-gray-500">Hide for now</button>
      </div>
    </section>
  );
}
