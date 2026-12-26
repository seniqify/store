// Five weeks at a time, starting with this week: the customer picks a date, the
// owner sees the events. `look(d)` says how a day looks:
//   { t: small words under the number, cls, off: cannot be chosen, body: more }
// `back`: how many pages of older weeks there are (the owner's calendar).
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayLong, dayNum, dayShort, fiveWeeks, monthShort, weeksPage } from '../../utils/booking';
import { cx } from './ui';

export default function Month({ today, value = null, onPick, look, tall = false, last = null, start = null, back = 0 }) {
  const [page, setPage] = useState(() => weeksPage(today, value || start));
  const { days, title } = fiveWeeks(today, page);
  const end = Boolean(last) && days[34] >= last;
  const arrow = 'w-11 h-11 grid place-items-center rounded-xl text-gray-800 hover:bg-gray-100 disabled:opacity-30';
  return (
    <div>
      <div className="flex items-center mb-2">
        <p className="flex-1 text-[16px] font-extrabold" aria-live="polite">{title}</p>
        <button type="button" aria-label="Earlier dates" disabled={page <= -back} onClick={() => setPage(page - 1)} className={arrow}><ChevronLeft size={20} /></button>
        <button type="button" aria-label="Later dates" disabled={end} onClick={() => setPage(page + 1)} className={arrow}><ChevronRight size={20} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[13px] text-gray-600 mb-1" aria-hidden="true">{days.slice(0, 7).map((d) => <span key={d}>{dayShort(d)}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d, i) => {
          const r = look(d) || {}; const on = value === d;
          const word = dayNum(d) === 1 || i === 0 ? `${dayNum(d)} ${monthShort(d)}` : dayNum(d);
          return (
            <button key={d} type="button" disabled={Boolean(r.off)} aria-pressed={on} aria-label={`${dayLong(d)}${r.say || r.t ? `, ${r.say || r.t}` : ''}`} onClick={() => onPick(d)}
              className={cx('rounded-xl flex flex-col min-w-0 disabled:cursor-default', tall ? 'min-h-[84px] p-1.5 items-stretch text-left border' : 'h-[52px] items-center justify-center', on ? 'bg-[var(--bt)] text-white' : r.cls || 'hover:bg-gray-100', d < today && 'opacity-50')}>
              <span className={cx('font-bold leading-none whitespace-nowrap', String(word).length > 2 && !tall ? 'text-[13px]' : 'text-[15px]', d === today && !on && 'text-[var(--tx)] underline underline-offset-4')}>{word}</span>
              {r.body || (r.t ? <span className="text-[12px] leading-none mt-1.5 font-semibold">{r.t}</span> : null)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
