// Parts of one booking, used on Home, Bookings, Calendar and Payments.
import { useState } from 'react';
import { Banknote, Check, MessageCircle, Play, Plus, Truck } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { advanceWaits, customerMessage, extraWaiting, firstName, isLive, nextStep, waTo } from '../../../utils/booking';
import { Btn, Chip } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';

const ICON = { confirm: Check, going: Truck, start: Play, finish: Check, paid: Banknote };
const DONE = { confirm: 'Confirmed. Send the WhatsApp message so they know.', going: 'On the way.', start: 'Work started.', finish: 'Work finished. Collect the money.', paid: 'Money received.' };

/** The next thing to press on this booking. */
export function StepBtn({ b, size = 'md', className }) {
  const { act, event } = useBook();
  const [busy, setBusy] = useState(false);
  const step = nextStep(b, event && b.mode === 'quote');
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
      {b.disc > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Discount</span><b className="tabular-nums">−{formatINR(b.disc)}</b></div> : null}
      <div className="flex border-t border-gray-200 pt-2.5"><b className="flex-1">Total</b><b className="tabular-nums">{formatINR(b.total)}</b></div>
    </div>
  );
}

/** Money off the whole job, until it is paid. */
export function Discount({ b }) {
  const { act } = useBook();
  const [on, setOn] = useState(false);
  const [off, setOff] = useState('');
  const [busy, setBusy] = useState(false);
  if (!isLive(b) && !(b.st === 'done' && b.toPay > 0)) return null;
  if (!on) return <button type="button" onClick={() => { setOff(b.disc > 0 ? String(b.disc) : ''); setOn(true); }} className="mt-1 min-h-[44px] text-[14.5px] font-bold text-[var(--tx)]">{b.disc > 0 ? 'Change the discount' : 'Give a discount'}</button>;
  const save = async () => { setBusy(true); if (await act(b, 'disc', { disc: Number(off) || 0 }, Number(off) ? 'Discount given. It shows on their page.' : 'Discount taken off.')) setOn(false); setBusy(false); };
  return (
    <div className="mt-3 flex gap-2">
      <span className="relative flex-1"><span className="absolute left-3 top-3 text-gray-600">₹</span><input aria-label="Discount" inputMode="numeric" placeholder="Discount" value={off} onChange={(e) => setOff(e.target.value.replace(/\D/g, '').slice(0, 7))} className={cx(inputCls, 'pl-7')} /></span>
      <Btn busy={busy} onClick={save}>Save</Btn><Btn kind="plain" onClick={() => setOn(false)}>Close</Btn>
    </div>
  );
}

/** An advance the shop still waits for: how it came, in one tap. */
export function AdvanceBox({ b }) {
  const { act } = useBook();
  if (!advanceWaits(b)) return null;
  const got = (how, text) => act(b, 'advgot', { how }, `Advance received ${text}.`);
  return (
    <div className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[14.5px]">
      <p>{b.advSaid ? <><b>{firstName(b.name)} says the advance of {formatINR(b.advDue)} is paid.</b> Check, then tap how it came.</> : <>Advance of <b>{formatINR(b.advDue)}</b> not received yet.</>}</p>
      <div className="mt-2.5 flex gap-2"><Btn size="sm" kind="line" onClick={() => got('upi', 'by UPI')}>Got it by UPI</Btn><Btn size="sm" kind="line" onClick={() => got('cash', 'in cash')}>Got it in cash</Btn></div>
    </div>
  );
}

export function ExtraBox({ b }) {
  const { act, board } = useBook();
  const [on, setOn] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  if (!['confirmed', 'going', 'working'].includes(b.st)) return null;
  if (!on) return <Btn kind="soft" icon={Plus} className="mt-4 w-full" onClick={() => setOn(true)}>Add extra work</Btn>;
  const send = async () => { setBusy(true); if (await act(b, 'extra', { name, price: Number(price) }, 'Now send it on WhatsApp. It is added when they say yes.')) { setOn(false); setName(''); setPrice(''); } setBusy(false); };
  return (
    <div className="mt-4 rounded-2xl border border-gray-200 p-4">
      <p className="text-[15px] font-extrabold">What did you find?</p>
      {board.extras?.length ? <div className="mt-3 flex flex-wrap gap-2">{board.extras.map((x) => <button key={x.name} type="button" aria-pressed={name === x.name} disabled={busy} onClick={() => { setName(x.name); setPrice(String(x.price)); }} className={cx('min-h-[42px] px-3.5 rounded-full border text-[14px] font-bold disabled:opacity-50', name === x.name ? 'border-[var(--ac)] bg-[var(--tint)] text-[var(--tx)]' : 'border-gray-300 hover:bg-gray-50')}>{x.name}, {formatINR(x.price)}</button>)}</div> : null}
      <div className="mt-3 flex gap-2">
        <input aria-label="Extra work" placeholder={board.extras?.length ? 'Something else' : 'For example: gas filling'} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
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
