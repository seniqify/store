// The front desk today: the numbers, what waits, who comes, who leaves, what to clean.
import { BedDouble, IndianRupee, LogIn, LogOut, Plus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { PAID_BY, addDays, allRooms, comingTo, dayText, firstName, freeTonight, inRoom, isSite, SOURCES, many, moneyToday, needsYou, people, roomsText, todayLists, typeOf } from '../../../utils/stay';
import { Btn, Card } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { useDesk } from './ctx';
import { Empty, H, Line } from './pieces';

/** The buttons of one waiting thing. */
function NeedBtns({ n }) {
  const { act, openSheet, show, go } = useDesk();
  const { b } = n;
  const open = <Btn size="sm" kind="line" onClick={() => show(b.id)}>Open</Btn>;
  if (n.kind === 'food') return <Btn size="sm" onClick={() => go('tables')}>Open the kitchen</Btn>;
  if (n.kind === 'ask') return <Btn size="sm" onClick={() => act(b.id, 'askdone', { k: n.ask.k }, 'Done. The guest sees it on their page.')}>Done</Btn>;
  if (n.kind === 'said') return <><Btn size="sm" onClick={() => act(b.id, 'got', {}, 'Written on the bill.')}>It came</Btn><Btn size="sm" kind="line" onClick={() => act(b.id, 'notgot', {}, 'The guest sees that it is still to pay.')}>Not yet</Btn></>;
  if (n.kind === 'leave' || n.kind === 'late') return <Btn size="sm" onClick={() => openSheet({ k: 'out', id: b.id })}>Make the bill</Btn>;
  if (n.kind === 'back') return <Btn size="sm" onClick={() => openSheet({ k: 'money', id: b.id, back: true })}>Given back</Btn>;
  if (n.kind === 'later') return <Btn size="sm" onClick={() => openSheet({ k: 'money', id: b.id })}>Money came</Btn>;
  if (n.kind === 'noshow') return <><Btn size="sm" kind="line" onClick={() => openSheet({ k: 'dates', id: b.id })}>New dates</Btn><Btn size="sm" kind="line" onClick={() => openSheet({ k: 'cancel', id: b.id })}>Cancel it</Btn></>;
  return <>{open}<Btn size="sm" onClick={() => act(b.id, 'seen', {})}>OK</Btn></>;
}

export default function DeskTab() {
  const { board, rules, today, waiting, openSheet, show, go, setOnly, stay, run } = useDesk();
  const lists = todayLists(board); const needs = needsYou(board, waiting);
  const all = allRooms(rules); const full = all.filter((r) => inRoom(board, r)).length;
  const dirty = board.rooms.filter((x) => x.st === 'dirty'); const cash = moneyToday(board);
  const due = lists.leaving.reduce((a, b) => a + b.bill.due, 0);
  const paid = Object.entries(cash.by).filter(([, v]) => v).map(([k, v]) => `${PAID_BY[k]} ${formatINR(v)}`).join(', ');
  const tiles = [
    ['Rooms with guests', <>{full} <small className="text-[15px] font-semibold opacity-80">of {all.length}</small></>, BedDouble, () => { setOnly(''); go('rooms'); }, many(freeTonight(board, rules).length, 'room') + ' free tonight'],
    ['Coming today', lists.arriving.length, LogIn, () => { setOnly('coming'); go('rooms'); }, `${lists.tomorrow.length} tomorrow`],
    ['Leaving today', lists.leaving.length, LogOut, () => { setOnly('leaving'); go('rooms'); }, due ? `${formatINR(due)} to collect` : 'Nothing to collect'],
    ['Money in today', formatINR(cash.sum), IndianRupee, () => go('payments'), paid || 'Nothing yet'],
  ];
  const clean = (r) => run(() => stay.room(r, 'clean'), `Room ${r} is ready.`);
  const left = (b) => (b.bill.due > 0 ? `${formatINR(b.bill.due)} to pay` : b.bill.back > 0 ? `Give back ${formatINR(b.bill.back)}` : 'All paid');
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2.5">
        <Btn icon={LogIn} className="flex-1 sm:flex-none" onClick={() => openSheet({ k: 'add', now: true })}>Guest at desk</Btn>
        <Btn icon={Plus} kind="line" className="flex-1 sm:flex-none" onClick={() => openSheet({ k: 'add' })}>New booking</Btn>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(([l, v, Icon, f, small], k) => (
          <button key={l} type="button" onClick={f} className={cx('text-left rounded-2xl p-4 shadow-sm', k === 0 ? 'text-white' : 'bg-white border border-gray-200/80')} style={k === 0 ? { background: 'linear-gradient(135deg,var(--bt),var(--deep))' } : undefined}>
            <span className={cx('flex items-center gap-2 text-[13.5px] font-semibold', k ? 'text-gray-600' : 'text-white/90')}><Icon size={16} aria-hidden="true" />{l}</span>
            <b className="block mt-2 text-[26px] leading-none tabular-nums">{v}</b>
            <span className={cx('block mt-1.5 text-[13px]', k ? 'text-gray-600' : 'text-white/90')}>{small}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-5 items-start lg:grid-cols-2">
        <div className="space-y-5">
          <Card>
            <H>Needs you</H>
            {needs.length ? <ul>{needs.slice(0, 20).map((n) => <Line key={n.key} rooms={n.b ? n.b.rooms : [n.room]} title={n.title} sub={n.sub} onOpen={n.b ? () => show(n.b.id) : undefined}><NeedBtns n={n} /></Line>)}</ul>
              : <Empty>Nothing is waiting. New bookings, food orders and requests from rooms come here.</Empty>}
          </Card>
          <Card>
            <H>Leaving today</H>
            {lists.leaving.length ? <ul>{lists.leaving.map((b) => <Line key={b.id} rooms={b.rooms} title={b.name} sub={`${b.to < today ? `Should have left ${dayText(b.to)}. ` : ''}${left(b)}`} onOpen={() => show(b.id)}><Btn size="sm" kind="line" onClick={() => openSheet({ k: 'out', id: b.id })}>Check out</Btn></Line>)}</ul>
              : <Empty>Nobody else leaves today.</Empty>}
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <H>Coming today</H>
            {lists.arriving.length ? <ul>{lists.arriving.map((b) => <Line key={b.id} rooms={b.rooms} title={b.name} sub={[b.rooms.length > 1 ? roomsText(b.rooms) : '', b.eta || 'Any time', people(b.guests), isSite(b.src) ? SOURCES[b.src] : '', left(b)].filter(Boolean).join(', ')} onOpen={() => show(b.id)}><Btn size="sm" onClick={() => openSheet({ k: 'in', id: b.id })}>Check in</Btn></Line>)}</ul>
              : <Empty>Nobody else comes today.</Empty>}
            {lists.tomorrow.length ? <details className="border-t border-gray-100"><summary className="px-5 min-h-[48px] flex items-center text-[14.5px] font-bold text-[var(--tx)] cursor-pointer">Tomorrow, {dayText(addDays(today, 1))}: {many(lists.tomorrow.length, 'booking')}</summary><ul>{lists.tomorrow.map((b) => <Line key={b.id} rooms={b.rooms} title={b.name} sub={`${b.eta || 'Any time'}, ${people(b.guests)}, ${left(b)}`} onOpen={() => show(b.id)} />)}</ul></details> : null}
          </Card>
          <Card>
            <H>Rooms to clean</H>
            {dirty.length ? <ul>{dirty.map(({ r }) => { const c = comingTo(board, r); return <Line key={r} rooms={[r]} title={c ? `${firstName(c.name)} comes today${c.eta ? `, ${c.eta.toLowerCase()}` : ''}` : 'Nobody is waiting for it'} sub={typeOf(rules, r)?.name}><Btn size="sm" kind={c ? 'main' : 'line'} onClick={() => clean(r)}>It is clean</Btn></Line>; })}</ul>
              : <Empty>All rooms are clean.</Empty>}
          </Card>
        </div>
      </div>
    </div>
  );
}
