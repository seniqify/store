// Parts of one booking, used on Home, Bookings, Calendar and Payments.
import { useState } from 'react';
import { Banknote, Check, MessageCircle, Play, Plus, Truck } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { customerMessage, extraWaiting, isLive, nextStep, waTo } from '../../../utils/booking';
import { Btn, Chip } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';

const ICON = { confirm: Check, going: Truck, start: Play, finish: Check, paid: Banknote };
const DONE = { confirm: 'Confirmed. Send the WhatsApp message so they know.', going: 'On the way.', start: 'Work started.', finish: 'Work finished. Collect the money.', paid: 'Money received.' };

/** The next thing to press on this booking. */
export function StepBtn({ b, size = 'md', className }) {
  const { act } = useBook();
  const [busy, setBusy] = useState(false);
  const step = nextStep(b);
  if (!step) return null;
  const stuck = step.action === 'finish' && Boolean(extraWaiting(b));
  const go = async () => { setBusy(true); await act(b, step.action, step.p, DONE[step.action]); setBusy(false); };
  return <Btn size={size} className={className} icon={ICON[step.action]} busy={busy} disabled={stuck} onClick={go}>{step.label}</Btn>;
}

/** Opens WhatsApp with the right words for where the booking is. */
export function MessageBtn({ b, size = 'md', className, label }) {
  const { shopName, today } = useBook();
  if (!b.phone) return null;
  const words = label || (b.st === 'done' && b.toPay > 0 ? 'Send bill' : b.st === 'done' ? 'Ask a review' : 'WhatsApp');
  return <Btn kind="line" size={size} className={className} icon={MessageCircle} href={waTo(b.phone, customerMessage(b, shopName, today))}>{words}</Btn>;
}

export function Lines({ b }) {
  const { act } = useBook();
  return (
    <div className="space-y-2.5 text-[15px]">
      {b.lines.map((l, i) => <div key={`l${i}`} className="flex gap-3"><span className="flex-1">{l.name}</span><b className="tabular-nums">{formatINR(l.price)}</b></div>)}
      {b.extras.map((x) => (
        <div key={x.k}>
          <div className="flex gap-3 items-center"><span className="flex-1">{x.name} <Chip tone={x.ok === null ? 'amber' : x.ok ? 'green' : 'red'}>{x.ok === null ? 'Waiting for a yes' : x.ok ? 'Extra, said yes' : 'Said no'}</Chip></span><b className={cx('tabular-nums', x.ok === false && 'line-through text-gray-500', x.ok === null && 'text-gray-500')}>{formatINR(x.price)}</b></div>
          {isLive(b) && x.ok !== false ? (
            <div className="flex flex-wrap gap-x-4">
              {x.ok === null ? <button type="button" className="min-h-[36px] text-[14px] font-bold text-[var(--tx)]" onClick={() => act(b, 'agree', { k: x.k }, 'Added to the bill.')}>Said yes on the phone</button> : null}
              <button type="button" className="min-h-[36px] text-[14px] font-bold text-red-700" onClick={() => act(b, 'drop', { k: x.k }, 'Taken off.')}>Take off</button>
            </div>
          ) : null}
        </div>
      ))}
      <div className="flex border-t border-gray-200 pt-2.5"><b className="flex-1">Total</b><b className="tabular-nums">{formatINR(b.total)}</b></div>
    </div>
  );
}

export function ExtraBox({ b }) {
  const { act } = useBook();
  const [on, setOn] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  if (!['confirmed', 'going', 'working'].includes(b.st)) return null;
  if (!on) return <Btn kind="soft" icon={Plus} className="mt-4 w-full" onClick={() => setOn(true)}>Add extra work</Btn>;
  const send = async () => { setBusy(true); if (await act(b, 'extra', { name, price: Number(price) }, 'Now send it on WhatsApp. It is added when they say yes.')) { setOn(false); setName(''); setPrice(''); } setBusy(false); };
  return (
    <div className="mt-4 rounded-2xl border border-gray-200 p-4">
      <p className="text-[15px] font-extrabold">What is needed?</p>
      <div className="mt-3 flex gap-2">
        <input aria-label="Extra work" placeholder="For example: gas filling" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        <span className="relative w-[112px] shrink-0"><span className="absolute left-3 top-3 text-gray-600">₹</span><input aria-label="Price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 6))} className={cx(inputCls, 'pl-7')} /></span>
      </div>
      <div className="mt-3 flex gap-2"><Btn className="flex-1" busy={busy} disabled={name.trim().length < 2 || !Number(price)} onClick={send}>Ask the customer</Btn><Btn kind="plain" onClick={() => setOn(false)}>Close</Btn></div>
    </div>
  );
}
export const Empty = ({ children }) => <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-[15px] text-gray-700">{children}</p>;
export const Heading = ({ title, sub, children }) => (
  <div className="flex flex-wrap items-center gap-3">
    <div className="flex-1 min-w-[200px]"><h2 className="text-[18px] font-extrabold leading-tight">{title}</h2>{sub ? <p className="text-[14px] text-gray-700 mt-0.5">{sub}</p> : null}</div>
    {children}
  </div>
);
