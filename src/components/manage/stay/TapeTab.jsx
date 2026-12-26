// The calendar: every room, every night. An empty box is a night to sell.
import { Fragment, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { allRooms, addDays, dayText, firstName, freeRooms, isFree, isSite, monthText, stayBars, takenOf, weekday } from '../../../utils/stay';
import { Btn, Card } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { useDesk } from './ctx';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BAR = { booked: 'bg-[var(--tint)] border-[var(--ac)] text-[var(--tx)]', in: 'bg-[var(--bt)] border-[var(--bt)] text-white', out: 'bg-gray-100 border-gray-200 text-gray-600', unpaid: 'bg-amber-50 border-amber-300 text-amber-900' };

export default function TapeTab() {
  const { board, rules, today, wide, openSheet, show } = useDesk();
  const [from, setFrom] = useState(addDays(today, -1));
  const N = wide ? 21 : 14; const w = wide ? 58 : 56; const first = 74;
  const days = Array.from({ length: N }, (_, i) => addDays(from, i));
  const taken = takenOf(board); const all = allRooms(rules);
  const shut = new Map(board.rooms.filter((x) => x.st === 'shut').map((x) => [x.r, x]));
  const end = (d) => weekday(d) === 5 || weekday(d) === 6;
  const move = (n) => setFrom((f) => addDays(f, n));
  const head = 'sticky top-0 z-20 bg-white border-b border-gray-200 text-center py-2 text-[12px] text-gray-600';
  // The rows of the grid: under the head, a line for each kind of room and one for each room.
  const groups = rules.types.filter((t) => t.rooms.length);
  const lineOf = groups.map((t, i) => 2 + groups.slice(0, i).reduce((a, x) => a + x.rooms.length + 1, 0));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Btn size="sm" kind="line" icon={ChevronLeft} aria-label="Earlier" onClick={() => move(-7)}>Earlier</Btn>
        <Btn size="sm" kind="line" onClick={() => setFrom(addDays(today, -1))}>Today</Btn>
        <Btn size="sm" kind="line" aria-label="Later" onClick={() => move(7)}>Later<ChevronRight size={15} aria-hidden="true" /></Btn>
        <input type="date" aria-label="Go to a day" value={from} onChange={(e) => { if (e.target.value) setFrom(e.target.value); }} className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-[14px]" />
        <Btn icon={Plus} className="ml-auto max-lg:hidden" onClick={() => openSheet({ k: 'add' })}>New booking</Btn>
      </div>
      <Card className="mt-3 overflow-hidden">
        <div className="overflow-auto max-h-[calc(100dvh-250px)] lg:max-h-[calc(100dvh-190px)]" tabIndex={0} role="region" aria-label="Rooms and nights">
          <div className="grid relative" style={{ gridTemplateColumns: `${first}px repeat(${N}, minmax(${w}px, 1fr))`, width: `max(100%, ${first + N * w}px)` }}>
            <div className={cx(head, 'left-0 !z-30 text-left pl-3 border-r')} style={{ gridRow: 1, gridColumn: 1 }}><b className="block text-[13px] text-gray-900">{monthText(from).slice(0, 3)}</b>Room</div>
            {days.map((d, i) => (
              <div key={d} className={cx(head, d === today && '!bg-gray-900 !text-white', d !== today && end(d) && '!bg-gray-100')} style={{ gridRow: 1, gridColumn: i + 2 }}>
                {WD[weekday(d)]}<b className={cx('block text-[16px] leading-tight', d !== today && 'text-gray-900')}>{Number(d.slice(8))}</b>{d < today ? '' : `${freeRooms(taken, all, d, addDays(d, 1)).length} free`}
              </div>
            ))}
            {groups.map((t, k) => {
              const h = lineOf[k];
              return (
                <Fragment key={t.id}>
                  <div className="bg-gray-50 border-b border-gray-100 h-8 flex items-center" style={{ gridRow: h, gridColumn: '1 / -1' }}><span className="sticky left-0 pl-3 text-[13px] font-extrabold text-gray-700">{t.name}</span></div>
                  {t.rooms.map((r, j) => {
                    const g = h + 1 + j; const s = shut.get(r);
                    const closed = (d) => Boolean(s) && d >= today && (!s.till || d < s.till);
                    return (
                      <Fragment key={r}>
                        <div className="sticky left-0 z-10 bg-white border-r border-b border-gray-200 h-11 pl-3 flex items-center text-[14.5px] font-extrabold tabular-nums truncate" style={{ gridRow: g, gridColumn: 1 }}>{r}</div>
                        {days.map((d, i) => {
                          const open = d >= today && isFree(taken, r, d, addDays(d, 1));
                          const cls = cx('border-b border-r border-gray-100 h-11', end(d) && 'bg-gray-50', closed(d) && 'bg-[repeating-linear-gradient(135deg,#fee2e2_0_8px,#fff_8px_16px)]');
                          return open
                            ? <button key={d} type="button" aria-label={`Room ${r}, ${dayText(d)}, free. Add a booking`} onClick={() => openSheet({ k: 'add', rooms: [r], from: d })} className={cx(cls, 'hover:bg-[var(--tint)] focus-visible:bg-[var(--tint)]')} style={{ gridRow: g, gridColumn: i + 2 }} />
                            : <div key={d} className={cls} style={{ gridRow: g, gridColumn: i + 2 }} title={closed(d) ? s.why || 'Closed' : undefined} />;
                        })}
                        {stayBars(board, r, from, N).map((x) => (
                          <button key={`${x.b.id}${x.a}`} type="button" onClick={() => show(x.b.id)} title={`${x.b.name}, ${dayText(x.b.from)} to ${dayText(x.b.to)}`}
                            className={cx('m-1 rounded-lg border px-1.5 text-left text-[13px] font-bold truncate z-[5]', isSite(x.b.src) && x.b.st === 'booked' ? 'bg-violet-100 border-violet-300 text-violet-900' : BAR[x.b.st], x.cut && 'rounded-l-none border-l-0')}
                            style={{ gridRow: g, gridColumn: `${x.a + 2} / span ${x.n}` }}>{x.n > 1 ? x.b.name : firstName(x.b.name)}</button>
                        ))}
                      </Fragment>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </div>
      </Card>
      <p className="mt-3 text-[14px] text-gray-600">Tap an empty box to add a booking. Dark: guest inside. Light: booked. Purple: booked on a travel site.</p>
    </div>
  );
}
