import { ChevronRight } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import OrderKindTag from './OrderKindTag';

/**
 * Orders → "At the tables now" (restaurants): guests who ordered from a table
 * or a room and have not paid yet. Their food becomes an order in the list only
 * when the bill is paid; until then it is here. Tapping one opens Tables.
 */
function since(iso, now) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t) || !now) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`;
}

export default function TablesNow({ tables, now, onOpen }) {
  if (!tables.length) return null;
  const total = tables.reduce((s, t) => s + t.total, 0);
  return (
    <section className="rounded-2xl border border-orange-200 bg-white shadow-sm overflow-hidden" aria-label="At the tables now">
      <div className="px-4 py-2 bg-orange-50 border-b border-orange-100 flex justify-between gap-3">
        <span className="text-[11px] font-bold uppercase tracking-widest text-orange-900">At the tables now</span>
        <span className="text-[12px] font-semibold text-orange-900">{tables.length} · {formatINR(total)} not paid yet</span>
      </div>
      {tables.map((t) => (
        <button key={t.id} type="button" onClick={onOpen}
          className="w-full text-left flex items-center gap-3 px-4 py-3 border-b border-gray-100 last:border-b-0 hover:bg-gray-50">
          <OrderKindTag kind={t} big />
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-bold text-gray-900 truncate">{t.guest || 'Guest'}</span>
            <span className="block text-[12px] text-gray-500 truncate">{[`${t.dishes} ${t.dishes === 1 ? 'dish' : 'dishes'}`, since(t.openedAt, now)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="text-right flex-shrink-0">
            <span className="block font-extrabold tabular-nums text-gray-900">{formatINR(t.total)}</span>
            <span className={`block text-[11px] font-bold ${t.billAsked ? 'text-red-700' : 'text-amber-700'}`}>{t.billAsked ? 'Wants the bill' : 'Eating now'}</span>
          </span>
          <ChevronRight size={16} className="text-gray-400 flex-shrink-0" />
        </button>
      ))}
    </section>
  );
}
