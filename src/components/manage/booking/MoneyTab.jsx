// Payments of a shop that takes bookings: what came in today, what is still to come.
import { formatINR } from '../../../utils/currency';
import { HOW, advanceWaits, atIndia, bookWhen, bookingMoney, dayName, workText } from '../../../utils/booking';
import { isValidUpiVpa } from '../../../utils/upiLink';
import { Btn, Card, Face } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { useBook } from './ctx';
import { AdvanceBox, MessageBtn, StepBtn } from './pieces';

export default function MoneyTab() {
  const { board, today, config, book, run, show, worker, go } = useBook();
  const m = bookingMoney(board.bookings, today);
  const online = Boolean(config.payments?.razorpay);
  const adv = board.bookings.filter(advanceWaits);
  const got = async (c) => { await run(async () => { for (const id of c.ids) await book.set(id, 'cashgot', {}); }, 'Cash received.'); };
  const tiles = [['Received today', m.received, 'text-emerald-700'], ['To collect now', m.collect, m.collect ? 'text-red-700' : ''], ['Advance for later work', m.held, ''], ['Will come after the work', m.later, '']];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(([l, v, c]) => <Card key={l} className="p-4"><p className="text-[13.5px] text-gray-600">{l}</p><p className={cx('mt-1.5 text-[24px] font-extrabold leading-none tabular-nums', c)}>{formatINR(v)}</p></Card>)}
      </div>
      {online ? null : (
        <Card className="p-5 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[220px]"><p className="text-[15.5px] font-bold">{isValidUpiVpa(config.upi) ? 'Customers pay to your UPI ID' : 'Let customers pay on their phone'}</p>
            <p className="text-[14px] text-gray-700">{isValidUpiVpa(config.upi) ? 'They tap "I paid" and you check it. Connect Razorpay and it is marked paid by itself.' : 'Add your UPI ID, or connect Razorpay so a payment is marked by itself. You find both in Settings.'}</p></div>
          <Btn size="sm" kind="line" onClick={() => go('settings')}>Open Settings</Btn>
        </Card>
      )}
      <Card>
        <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">To collect</h2>
        {m.owe.length ? <ul className="divide-y divide-gray-100">{m.owe.map((b) => (
          <li key={b.id} className="px-5 py-3.5 flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => show(b.id)} className="flex-1 min-w-[170px] text-left"><b className="block text-[15.5px]">{b.name}, {formatINR(b.toPay)}</b><span className="text-[14px] text-gray-600">{workText(b)}, {dayName(atIndia(b.start).d, today).toLowerCase()}{b.said ? `. Says paid ${b.saidHow === 'upi' ? 'by UPI' : 'in cash'}` : ''}</span></button>
            <StepBtn b={b} size="sm" /><MessageBtn b={b} size="sm" />
          </li>))}</ul> : <p className="px-5 pb-5 text-[15px] text-gray-700">Nothing left to collect.</p>}
      </Card>
      {adv.length ? (
        <Card>
          <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">Advances to receive</h2>
          <ul className="divide-y divide-gray-100">{adv.map((b) => (
            <li key={b.id} className="px-5 py-3.5">
              <button type="button" onClick={() => show(b.id)} className="w-full text-left"><b className="block text-[15.5px]">{b.name}, {formatINR(b.advDue)}</b><span className="text-[14px] text-gray-600">{workText(b)}, {bookWhen(b, today)}</span></button>
              <AdvanceBox b={b} />
            </li>))}</ul>
        </Card>
      ) : null}
      {m.cash.size ? (
        <Card>
          <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">Cash with your team</h2>
          <ul className="divide-y divide-gray-100">{[...m.cash].map(([id, c]) => { const n = worker(id)?.name || 'Somebody who left'; return <li key={id} className="px-5 py-3 flex items-center gap-3"><Face name={n} size={36} /><p className="flex-1 text-[15px]"><b>{formatINR(c.amount)}</b> with {n}</p><Btn size="sm" kind="line" onClick={() => got(c)}>Got it</Btn></li>; })}</ul>
        </Card>
      ) : null}
      {m.refund.length ? (
        <Card>
          <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">Advances of cancelled bookings</h2>
          <ul className="divide-y divide-gray-100">{m.refund.map((b) => <li key={b.id} className="px-5 py-3 flex items-center gap-3"><p className="flex-1 text-[15px]"><b>{formatINR(b.advPaid)}</b> from {b.name}</p><Btn size="sm" kind="line" onClick={() => show(b.id)}>Open</Btn></li>)}</ul>
        </Card>
      ) : null}
      <Card>
        <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">Received today</h2>
        {m.today.length ? <ul className="divide-y divide-gray-100">{m.today.map(({ b, amount, how, adv: part }) => <li key={`${b.id}${part ? 'a' : ''}`} className="px-5 py-3 flex items-center gap-3 text-[15px]"><span className="flex-1"><b>{b.name}</b><span className="block text-[14px] text-gray-600">{part ? 'Advance, ' : ''}{workText(b)}, {HOW[how]}</span></span><b className="tabular-nums text-emerald-700">{formatINR(amount)}</b></li>)}</ul> : <p className="px-5 pb-5 text-[15px] text-gray-700">No money received yet today.</p>}
      </Card>
    </div>
  );
}
