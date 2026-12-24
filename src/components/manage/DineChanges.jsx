// Manage › Tables › Changes: every dish somebody removed, changed or gave away
// after a guest ordered it, with the name and the reason (dine_log, 30 days).
import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { clock, inr } from '../../utils/dine';
import { dineLogList } from '../../utils/dineService';

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export default function DineChanges({ slug, pin, onBack }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    dineLogList(slug, pin).then((d) => { if (alive) setList(Array.isArray(d) ? d : []); }).catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [slug, pin]);

  const days = [];
  for (const x of list || []) {
    const d = day(x.at);
    if (days.at(-1)?.d !== d) days.push({ d, rows: [] });
    days.at(-1).rows.push(x);
  }
  return (
    <div className="space-y-4 pb-6">
      <button type="button" onClick={onBack} className="h-11 -ml-1 pr-3 flex items-center gap-1 text-sm font-bold text-gray-700"><ChevronLeft size={18} /> Tables</button>
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Changes</h2>
        <p className="text-sm text-gray-600">Who removed or changed a dish after the guest ordered it, in the last 30 days.</p>
      </div>
      {err && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">{err}</p>}
      {!list && !err && <div className="h-40 rounded-2xl bg-white border border-gray-100 animate-pulse" />}
      {list?.length === 0 && <p className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center text-sm text-gray-700">No changes yet. Every removed or changed dish is written here with the name and the reason.</p>}
      {days.map(({ d, rows }) => (
        <section key={d} aria-label={d} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <h3 className="px-4 pt-3 text-[13px] font-extrabold text-gray-600">{d}</h3>
          <ul className="list-none m-0 p-0 divide-y divide-gray-100">
            {rows.map((x) => (
              <li key={x.id} className="px-4 py-3 flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[14.5px] font-bold text-gray-900">{x.what}</p>
                  <p className="text-[13px] text-gray-600">{[clock(x.at), x.place, x.who, x.why].filter(Boolean).join(' · ')}</p>
                </div>
                {Number(x.money) > 0 && <b className="text-[14.5px] text-gray-900 flex-shrink-0">{inr(x.money)}</b>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
