// Home of a shop that takes bookings: today's numbers, what needs the owner, today.
import { Banknote, CalendarDays, Check, IndianRupee, RotateCcw, Sparkles } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { atIndia, bookingMoney, durText, firstName, isLive, priceKind, timeText, whenText, workText } from '../../../utils/booking';
import { Btn, Card, StatusChip } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { useBook } from './ctx';
import { MessageBtn, StepBtn } from './pieces';

const BAR = { new: '#f59e0b', done: '#10b981' };

/** The three things a shop needs before the first booking. */
function StartCard() {
  const { services, board, go, pageUrl } = useBook();
  const steps = [
    ['A service with a price', services.some((s) => s.name && priceKind(s) !== 'q'), 'Add a service', () => go('products')],
    ['The people who do the work', board.team.length > 0, 'Add a person', () => go('team')],
  ];
  if (steps.every((s) => s[1])) return null;
  return (
    <Card className="p-5">
      <h2 className="text-[17px] font-extrabold">Two things, then customers can book</h2>
      <ul className="mt-3 space-y-3">
        {steps.map(([t, ok, label, f]) => (
          <li key={t} className="flex items-center gap-3">
            <span className={cx('w-7 h-7 rounded-full grid place-items-center shrink-0', ok ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500')}><Check size={15} strokeWidth={3} /></span>
            <span className="flex-1 text-[15px] font-semibold">{t}</span>{ok ? null : <Btn size="sm" onClick={f}>{label}</Btn>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[14px] text-gray-700">Your page: <a href={pageUrl} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">{pageUrl.replace(/^https?:\/\/(www\.)?/, '')}</a></p>
    </Card>
  );
}

/** One booking of today, or (`day`) of a later day. */
function Row({ b, day }) {
  const { show, today } = useBook();
  return (
    <li>
      <button type="button" onClick={() => show(b.id)} className={cx('w-full text-left flex gap-3.5 px-5 py-3 hover:bg-gray-50 border-t border-gray-100', b.st === 'done' && !b.toPay && 'opacity-60')}>
        <span className="w-[76px] shrink-0"><b className="block text-[15px] leading-tight">{day ? whenText(b.start, today).split(',')[0] : timeText(atIndia(b.start).m)}</b><span className="text-[13px] text-gray-600">{day ? timeText(atIndia(b.start).m) : durText(b.mins)}</span></span>
        <span className="w-1 rounded-full shrink-0" style={{ background: BAR[b.st] || 'var(--ac)' }} />
        <span className="flex-1 min-w-0"><b className="block text-[15px] leading-snug">{workText(b)}</b><span className="block text-[13.5px] text-gray-600 truncate">{b.name}{b.addr ? `, ${b.addr}` : ''}</span></span>
        <span className="text-right shrink-0"><StatusChip st={b.st} /><span className="block mt-1 text-[13px] text-gray-600">{b.worker ? firstName(b.worker.name) : 'Nobody yet'}</span></span>
      </button>
    </li>
  );
}

export default function BookingHome() {
  const { board, today, show, go, setFilter } = useBook();
  const live = board.bookings.filter((b) => !['cancelled', 'expired', 'unpaid'].includes(b.st));
  const todays = live.filter((b) => atIndia(b.start).d === today).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const fresh = live.filter((b) => b.st === 'new');
  const money = bookingMoney(board.bookings, today);
  const next = live.filter((b) => isLive(b) && atIndia(b.start).d > today).slice(0, 5);
  const list = (f) => () => { setFilter(f); go('bookings'); };
  const tiles = [
    ['Bookings today', todays.length, CalendarDays, list('today')],
    ['Received today', formatINR(money.received), IndianRupee, () => go('payments')],
    ['To collect', formatINR(money.collect), Banknote, () => go('payments')],
    ['New bookings', fresh.length, Sparkles, list('new')],
  ];
  const news = board.bookings.filter((b) => b.news && b.st !== 'new');
  const needs = [
    ...fresh.map((b) => [Sparkles, b, `${b.name} wants ${workText(b)}`, whenText(b.start, today), <StepBtn key="s" b={b} size="sm" />]),
    ...news.filter((b) => !(b.st === 'done' && b.toPay > 0)).map((b) => [RotateCcw, b, b.news, `${workText(b)}, ${whenText(b.start, today)}`, null]),
    ...money.owe.map((b) => [Banknote, b, `${b.name} has to pay ${formatINR(b.toPay)}`, b.said ? `Says it is paid ${b.saidHow === 'upi' ? 'by UPI' : 'in cash'}` : workText(b), <MessageBtn key="m" b={b} size="sm" />]),
    ...money.refund.map((b) => [RotateCcw, b, `Give back ${formatINR(b.advPaid)} to ${b.name}?`, 'Advance of a cancelled booking', null]),
  ];
  return (
    <div className="space-y-5">
      <StartCard />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(([l, v, Icon, f], k) => (
          <button key={l} type="button" onClick={f} className={cx('text-left rounded-2xl p-4 shadow-sm', k === 0 ? 'text-white' : 'bg-white border border-gray-200/80')} style={k === 0 ? { background: 'linear-gradient(135deg,var(--bt),var(--deep))' } : undefined}>
            <span className={cx('flex items-center gap-2 text-[13.5px] font-semibold', k ? 'text-gray-600' : 'text-white/90')}><Icon size={16} />{l}</span>
            <b className="block mt-2 text-[26px] leading-none tabular-nums">{v}</b>
          </button>
        ))}
      </div>
      <div className={cx('grid gap-5 items-start', needs.length > 0 && 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,.85fr)]')}>
        {needs.length ? (
          <Card className="lg:order-2">
            <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">Needs you</h2>
            <ul className="divide-y divide-gray-100">
              {needs.slice(0, 12).map(([Icon, b, t, d, btn], i) => (
                <li key={`${b.id}${i}`} className="px-5 py-3.5 flex gap-3">
                  <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-800 grid place-items-center shrink-0"><Icon size={17} /></span>
                  <div className="flex-1 min-w-0"><p className="text-[15px] font-bold leading-snug">{t}</p><p className="text-[13.5px] text-gray-600 mt-0.5">{d}</p>
                    <div className="mt-2.5 flex flex-wrap gap-2"><Btn size="sm" kind="line" onClick={() => show(b.id)}>Open</Btn>{btn}</div></div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card className="overflow-hidden">
          <div className="flex items-center px-5 pt-4 pb-2"><h2 className="flex-1 text-[16.5px] font-extrabold">Today</h2><button type="button" onClick={() => go('calendar')} className="min-h-[40px] text-[14px] font-bold text-[var(--tx)]">Open calendar</button></div>
          {todays.length ? <ul>{todays.map((b) => <Row key={b.id} b={b} />)}</ul> : <p className="px-5 pb-5 text-[15px] text-gray-700">Nothing booked today.</p>}
          {next.length ? <><h2 className="px-5 pt-4 pb-2 text-[16.5px] font-extrabold border-t border-gray-100">Coming</h2><ul>{next.map((b) => <Row key={b.id} b={b} day />)}</ul></> : null}
        </Card>
      </div>
    </div>
  );
}
