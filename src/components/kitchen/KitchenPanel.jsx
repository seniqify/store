// The kitchen screen's own settings, on this device: paper slips, and the
// dishes that are sold out for today.
import { X, Printer } from 'lucide-react';

const ROLLS = [['', 'No paper'], ['80', '80 mm roll'], ['58', '58 mm roll']];

export default function KitchenPanel({ paper, onPaper, parts, part, onPart, onTest, off, onBack, busy, onClose }) {
  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Kitchen settings"
         onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-5">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-xl font-extrabold">Kitchen settings</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="w-12 h-12 rounded-xl bg-gray-100 grid place-items-center"><X size={20} /></button>
        </div>

        <section className="space-y-2.5">
          <h3 className="text-base font-extrabold flex items-center gap-2"><Printer size={18} /> Paper slips from this device</h3>
          <p className="text-sm text-gray-700 leading-relaxed">One slip prints for each dish when it reaches the kitchen. If a dish is changed or cancelled, a CHANGED or CANCEL slip prints.</p>
          <div className="grid grid-cols-3 gap-2">
            {ROLLS.map(([v, t]) => (
              <button key={v || 'off'} type="button" aria-pressed={paper === v} onClick={() => onPaper(v)}
                className={`h-12 rounded-xl border text-[14px] font-extrabold ${paper === v ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-900'}`}>{t}</button>
            ))}
          </div>
          {paper && (
            <>
              {parts.length > 0 && (
                <label className="block text-sm font-extrabold">Print the slips of
                  <select value={part} onChange={(e) => onPart(e.target.value)} className="mt-1.5 block w-full h-12 rounded-xl border border-gray-400 bg-white px-3 text-[16px] font-bold">
                    <option value="">Whole kitchen</option>
                    {parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              )}
              <button type="button" onClick={onTest} className="w-full h-12 rounded-xl border border-gray-400 bg-white text-[15px] font-extrabold">Print a test slip</button>
              <p className="text-[13px] text-gray-600 leading-relaxed">
                Switch this on for one device only, the one your printer is connected to. If a print window opens for every order, the computer still asks before printing: PocketLink can help you switch that question off.
              </p>
            </>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-base font-extrabold">Sold out for today</h3>
          {off.length === 0 && <p className="text-sm text-gray-700">Nothing. Tap “Can’t make it” on a dish to take it off the menu until tomorrow morning.</p>}
          {off.map((d) => (
            <div key={d.id} className="flex items-center gap-3">
              <span className="flex-1 min-w-0 text-[16px] font-bold break-words">{d.name}</span>
              <button type="button" disabled={busy === d.id} onClick={() => onBack(d.id)} className="h-11 px-4 rounded-xl border border-gray-400 bg-white text-[14px] font-extrabold disabled:opacity-50">Back on the menu</button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
