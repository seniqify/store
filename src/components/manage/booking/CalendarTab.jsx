// One day, one column for each person: jobs, breaks, days off, and now. An empty
// hour adds a phone booking or a break.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { addDays, atIndia, dayName, dayNum, dayShort, firstName, isLive, timeText, weekday, workText } from '../../../utils/booking';
import { Btn, Card, Face } from '../../booking/parts';
import { cx, useInView } from '../../booking/ui';
import { useBook } from './ctx';
import { StepBtn } from './pieces';

const PX = 62;                                         // one hour
const LOOK = {
  new:       { background: '#fffbeb', borderColor: '#fcd34d', color: '#111827' },
  done:      { background: '#ecfdf5', borderColor: '#a7f3d0', color: '#111827' },
  going:     { background: 'var(--bt)', borderColor: 'var(--bt)', color: '#fff' },
  working:   { background: 'var(--bt)', borderColor: 'var(--bt)', color: '#fff' },
  confirmed: { background: 'var(--tint)', borderColor: 'color-mix(in srgb, var(--ac) 45%, #fff)', color: '#111827' },
};
LOOK.unpaid = LOOK.new;

export default function CalendarTab() {
  const { board, rules, today, now, day, setDay, setSheet, show, book, run, wide, go } = useBook();
  const [one, setOne] = useState(null);
  const [brk, setBrk] = useState(null);                // a break that was tapped
  const strip = useInView(day);
  const shown = board.bookings.filter((b) => !['cancelled', 'expired'].includes(b.st)).map((b) => ({ ...b, ...atIndia(b.start) }));
  const days = Array.from({ length: 38 }, (_, i) => addDays(today, i - 7));
  const here = shown.filter((b) => b.d === day);
  const breaks = board.breaks.map((k) => ({ ...k, ...atIndia(k.start) })).filter((k) => k.d === day);
  const wait = here.filter((b) => !b.worker);
  const all = [...here, ...breaks];
  const from = Math.floor(Math.min(rules.open, ...all.map((x) => x.m)) / 60);
  const to = Math.min(24, Math.ceil(Math.max(rules.close, ...all.map((x) => x.m + x.mins)) / 60));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const team = wide ? board.team : board.team.filter((w) => w.id === (board.team.some((x) => x.id === one) ? one : board.team[0]?.id));
  const y = (m) => ((m - from * 60) / 60) * PX;
  const clock = atIndia(now).m;
  const cols = { gridTemplateColumns: `58px repeat(${team.length},minmax(${wide ? 150 : 0}px,1fr))` };
  const shut = rules.off.includes(weekday(day));

  if (!board.team.length) return <Card className="p-6 text-center"><p className="text-[15.5px]">Add the people who do the work first. Each one gets a column here.</p><Btn className="mt-3" onClick={() => go('team')}>Add a person</Btn></Card>;
  return (
    <div className="space-y-4">
      <div ref={strip} className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0 relative">
        {days.map((d) => {
          const n = shown.filter((b) => b.d === d).length; const on = d === day;
          return (
            <button key={d} type="button" aria-pressed={on} onClick={() => { setDay(d); setBrk(null); }} className={cx('w-[66px] shrink-0 rounded-2xl py-2 text-center border', on ? 'bg-[var(--bt)] border-[var(--bt)] text-white' : 'bg-white border-gray-200', !on && d < today && 'text-gray-600')}>
              <span className="block text-[13px]">{d === today ? 'Today' : dayShort(d)}</span><b className="block text-[18px] leading-tight">{dayNum(d)}</b>
              <span className="block text-[12.5px]">{n ? `${n} ${n === 1 ? 'job' : 'jobs'}` : rules.off.includes(weekday(d)) ? 'Closed' : d < today ? 'None' : 'Free'}</span>
            </button>
          );
        })}
      </div>
      {wait.map((b) => <div key={b.id} className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[180px] text-[15px]"><b>{b.name}</b>, {workText(b)} at {timeText(b.m)}. Nobody has it yet.</p><Btn size="sm" kind="line" onClick={() => show(b.id)}>Open</Btn><StepBtn b={b} size="sm" /></div>)}
      {!wide && board.team.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4">
          {board.team.map((w) => <button key={w.id} type="button" aria-pressed={team[0].id === w.id} onClick={() => setOne(w.id)} className={cx('h-10 px-4 rounded-full text-[14px] font-bold shrink-0', team[0].id === w.id ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200')}>{firstName(w.name)} <span className="opacity-75">{here.filter((b) => b.worker?.id === w.id).length || ''}</span></button>)}
        </div>
      ) : null}
      <Card className="overflow-x-auto">
        <div style={{ minWidth: wide ? 58 + team.length * 150 : undefined }}>
          <div className="grid border-b border-gray-200" style={cols}>
            <span />
            {team.map((w) => <div key={w.id} className="px-3 py-3 flex items-center gap-2.5 border-l border-gray-100"><Face name={w.name} size={34} /><p className="text-[14.5px] font-bold leading-tight">{firstName(w.name)}<span className="block text-[13px] font-normal text-gray-600">{(w.off || []).includes(day) ? 'Day off' : w.job || dayName(day, today)}</span></p></div>)}
          </div>
          <div className="grid relative" style={{ ...cols, height: hours.length * PX + 10 }}>
            <div className="relative">{hours.map((h, i) => <span key={h} className="absolute right-2 text-[13px] text-gray-600 tabular-nums" style={{ top: i * PX + (i ? -9 : 3) }}>{(h + 11) % 12 + 1} {h < 12 ? 'am' : 'pm'}</span>)}</div>
            {team.map((w) => {
              const off = (w.off || []).includes(day) || shut;
              return (
                <div key={w.id} className="relative border-l border-gray-100" style={off ? { background: 'repeating-linear-gradient(135deg,#f3f4f6 0 8px,#fff 8px 16px)' } : undefined}>
                  {hours.map((h, i) => (
                    <button key={h} type="button" disabled={(w.off || []).includes(day) || day < today} aria-label={`Add for ${firstName(w.name)} at ${timeText(h * 60)}`} onClick={() => setSheet({ k: 'add', worker: w.id, d: day, m: h * 60 })}
                      className="group absolute inset-x-0 border-t border-gray-100 enabled:hover:bg-gray-50 text-gray-500 grid place-items-center" style={{ top: i * PX, height: PX }}><Plus size={18} className="opacity-0 group-enabled:group-hover:opacity-100 group-focus-visible:opacity-100" /></button>
                  ))}
                  {breaks.filter((k) => k.worker === w.id).map((k) => (
                    <button key={k.id} type="button" onClick={() => setBrk(brk === k.id ? null : k.id)} className="absolute inset-x-1.5 rounded-lg bg-gray-200 text-left text-[13px] font-semibold text-gray-700 px-2.5 py-1 overflow-hidden flex items-start" style={{ top: y(k.m), height: Math.max(24, (k.mins / 60) * PX - 2) }}>
                      {k.note}{brk === k.id ? <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); setBrk(null); run(() => book.breakOff(k.id), 'Break taken off.'); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); setBrk(null); run(() => book.breakOff(k.id), 'Break taken off.'); } }} className="ml-2 inline-flex items-center gap-0.5 text-red-700 underline"><X size={13} />Take off</span> : null}
                    </button>
                  ))}
                  {here.filter((b) => b.worker?.id === w.id).map((b) => {
                    const h = Math.max(26, (Math.min(b.mins, to * 60 - b.m) / 60) * PX - 3);
                    return (
                      <button key={b.id} type="button" onClick={() => show(b.id)} aria-label={`${b.name}, ${workText(b)}, ${timeText(b.m)}`} className={cx('absolute inset-x-1.5 rounded-xl text-left px-2.5 overflow-hidden border flex flex-col items-stretch justify-start', h < 40 ? 'py-0.5' : 'py-1.5')} style={{ top: y(b.m) + 1, height: h, ...LOOK[b.st] }}>
                        <b className="block text-[13.5px] leading-tight truncate">{b.name}</b>{h > 38 ? <span className="block text-[13px] leading-tight truncate">{workText(b)}</span> : null}{h > 58 && !isLive(b) && b.toPay > 0 ? <span className="block text-[13px] font-bold">To collect</span> : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {day === today && clock > from * 60 && clock < to * 60 ? <div className="absolute inset-x-0 pointer-events-none flex items-center" style={{ top: y(clock) - 9 }}><span className="w-[56px] text-right pr-1"><span className="bg-red-600 text-white rounded-md px-1 text-[12px] font-bold">{timeText(clock).replace(/ .m/, '')}</span></span><span className="flex-1 h-[2px] bg-red-600" /></div> : null}
          </div>
        </div>
      </Card>
      <p className="text-[14px] text-gray-700">Tap an empty hour to add a phone booking or a break. Customers see only the free times.</p>
    </div>
  );
}
