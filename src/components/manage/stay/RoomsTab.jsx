// The key board: every room with what is going on in it. A key means it is free.
import { Plus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { STATE, allRooms, comingTo, dayNear, dayText, firstName, inRoom, nightPrice, roomGroups, roomState, typeOf } from '../../../utils/stay';
import { Btn } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { RoomKey } from '../../stay/GuestParts';
import { useDesk } from './ctx';

const DOT = { free: '#ffffff', coming: 'var(--tint)', guest: 'var(--bt)', leaving: '#f0c65a', late: '#dc2626', dirty: '#b9bfc6', shut: '#e58f84' };
const LOOK = {
  free: 'bg-white border-gray-200', guest: 'bg-[var(--bt)] border-[var(--bt)] text-white', coming: 'bg-[var(--tint)] border-[var(--ac)] border-dashed',
  leaving: 'bg-amber-100 border-amber-300 text-amber-950', late: 'bg-red-600 border-red-700 text-white', shut: 'bg-red-50 border-red-200 text-red-900',
  dirty: 'border-gray-300 bg-[repeating-linear-gradient(135deg,#f3f4f6_0_10px,#e5e7eb_10px_20px)]',
};

function Room({ r }) {
  const { board, rules, today, only, openSheet, show, waiting } = useDesk();
  const st = roomState(board, r); const g = inRoom(board, r); const c = comingTo(board, r); const t = typeOf(rules, r);
  const wait = waiting.filter((x) => x.room === r).length + (g ? (g.asks || []).filter((a) => !a.done).length + (g.leaveAt ? 1 : 0) : 0);
  const till = (d) => { const s = dayNear(d, today); return s === 'Tomorrow' ? 'till tomorrow' : `till ${s}`; };
  const [a, b] = {
    free: ['Free', formatINR(nightPrice(rules, t, today))], coming: [firstName(c?.name), c?.eta || 'Coming today'], guest: [firstName(g?.name), g && till(g.to)],
    leaving: [firstName(g?.name), 'Leaves today'], late: [firstName(g?.name), 'Should have left'], dirty: ['To clean', c ? `${firstName(c.name)} comes today` : 'Then free'],
    shut: ['Closed', board.rooms.find((x) => x.r === r)?.why || ''],
  }[st];
  return (
    <li>
      <button type="button" onClick={() => (g || st === 'coming' ? show((g || c).id) : openSheet({ k: 'room', room: r }))}
        aria-label={`Room ${r}, ${STATE[st]}${g || c ? `, ${(g || c).name}` : ''}${wait ? `, ${wait} waiting` : ''}`}
        className={cx('relative w-full h-[116px] lg:h-[132px] rounded-2xl border p-3.5 text-left flex flex-col shadow-sm transition active:scale-[.98]', LOOK[st], only && only !== st && 'opacity-30')}>
        <b className={cx('leading-none tabular-nums', r.length > 4 ? 'text-[17px]' : 'text-[23px]')}>{r}</b>
        {st === 'free' ? <span className="absolute right-3 top-2 w-[30px] lg:w-[34px]"><RoomKey room="" /></span> : null}
        {wait ? <span className="absolute right-2.5 top-2.5 min-w-[22px] h-[22px] px-1 rounded-full bg-red-600 text-white ring-2 ring-white text-[12px] font-extrabold grid place-items-center">{wait}</span> : null}
        <span className="mt-auto text-[14.5px] font-bold leading-tight truncate">{a}</span>
        <span className="text-[13px] leading-tight mt-0.5 truncate">{b}</span>
      </button>
    </li>
  );
}

export default function RoomsTab() {
  const { board, rules, today, only, setOnly, openSheet } = useDesk();
  const count = {}; for (const r of allRooms(rules)) { const s = roomState(board, r); count[s] = (count[s] || 0) + 1; }
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="flex-1 flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0 lg:flex-wrap py-0.5">
          {Object.keys(DOT).filter((k) => count[k]).map((k) => (
            <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)} className={cx('shrink-0 min-h-[44px] px-3.5 rounded-full border-2 text-[14px] font-bold inline-flex items-center gap-2', only === k ? 'border-gray-900 bg-white' : 'border-gray-200 bg-white')}>
              <i aria-hidden="true" className="w-3 h-3 rounded-[4px] ring-1 ring-gray-400" style={{ background: DOT[k] }} />{STATE[k]} {count[k]}
            </button>
          ))}
        </div>
        <span className="hidden lg:block"><Btn icon={Plus} onClick={() => openSheet({ k: 'add' })}>New booking</Btn></span>
      </div>
      {roomGroups(rules).map((g) => (
        <section key={g.name} className="mt-5">
          <h2 className="text-[15.5px] font-extrabold mb-2.5">{g.name}</h2>
          <ul className="grid gap-2.5 grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">{g.rooms.map((r) => <Room key={r} r={r} />)}</ul>
        </section>
      ))}
      <p className="mt-5 text-[14px] text-gray-600">{dayText(today)}. Tap a room to check in, check out, mark it clean or close it.</p>
    </div>
  );
}
