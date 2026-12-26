// One team member's work list: pocketlink.store/work/<key>. The secret link is
// the key (svc_work): only this person's jobs, no password, no shop money.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowLeft, Camera, ChevronRight, MapPin, MessageCircle, Phone, Plus } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { removePhoto, svcWork, svcWorkSet } from '../utils/bookingService';
import { allDay, atIndia, bookWhen, brandVars, dayName, dayNum, extraWaiting, firstName, isLive, mapLink, monthShort, nextStep, owes, timeText, untilText, waTo, workText } from '../utils/booking';
import { PhotoAdd, PhotoStrip } from '../components/booking/photos';
import { Btn, Pill, Problem, Spinner, StatusChip } from '../components/booking/parts';
import { cx, inputCls } from '../components/booking/ui';

const KEY = /^[0-9a-f]{32}$/;

export default function WorkPage() {
  const { key = '' } = useParams();
  const good = KEY.test(key);
  const [w, setW] = useState(good ? undefined : null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [extra, setExtra] = useState(null);           // { name, price } while adding

  const load = useCallback(() => svcWork(key).then((x) => { setW(x || null); setOffline(false); }, () => setOffline(true)), [key]);
  useEffect(() => {
    if (!good) return undefined;
    const look = () => { if (!document.hidden) load(); };
    look();
    const id = setInterval(look, 30000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [good, load]);
  useEffect(() => { if (w?.name) document.title = `${firstName(w.name)}'s work, ${w.shop.name}`; return () => { document.title = 'PocketLink'; }; }, [w]);
  useEffect(() => { window.scrollTo(0, 0); }, [open]);

  const vars = useMemo(() => brandVars(w?.shop?.color, w?.shop?.dark), [w?.shop?.color, w?.shop?.dark]);
  async function act(b, action, p = {}) {
    setBusy(action); setError('');
    try { setW(await svcWorkSet(key, b.id, action, p)); setExtra(null); } catch (e) { setError(e.message); load(); }
    setBusy('');
  }

  if (w === undefined) return <div className="min-h-screen grid place-items-center bg-white">{offline ? <p className="p-6 text-center text-[16px] text-gray-800">No internet. <button type="button" className="font-bold underline" onClick={load}>Try again</button></p> : <Spinner />}</div>;
  if (w === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-white p-6 text-center">
        <div><p className="text-[20px] font-extrabold text-gray-900">This work link is not right any more</p><p className="mt-1 text-[15px] text-gray-700">Please ask the shop for a new one.</p></div>
      </div>
    );
  }

  const today = atIndia(w.now).d; const event = Boolean(w.shop.rules?.event);
  const sorted = [...w.jobs].sort((a, b) => Number(a.st === 'done' && !a.toPay) - Number(b.st === 'done' && !b.toPay) || Date.parse(a.start) - Date.parse(b.start));
  const b = w.jobs.find((x) => x.id === open);
  const todays = w.jobs.filter((x) => atIndia(x.start).d === today);

  if (b) {
    const step = nextStep(b, event); const waiting = extraWaiting(b);
    const canPhoto = isLive(b) || b.st === 'done'; const who = { by: 'work', key, id: b.id };
    const photoBtn = 'flex-1 min-h-[48px] rounded-2xl bg-gray-100 font-bold text-[14.5px] inline-flex items-center justify-center gap-2';
    const link = 'min-h-[66px] rounded-2xl bg-gray-100 font-bold text-[14px] flex flex-col items-center justify-center gap-1';
    return (
      <div className="min-h-screen bg-white text-gray-900" style={vars}><div className="mx-auto max-w-[560px] pb-36">
        <header className="h-[58px] flex items-center gap-1 px-2 border-b border-gray-100 sticky top-0 bg-white z-10">
          <button type="button" aria-label="Back" onClick={() => { setOpen(null); setError(''); setExtra(null); }} className="w-11 h-11 grid place-items-center rounded-xl hover:bg-gray-100"><ArrowLeft size={21} /></button>
          <h1 className="flex-1 text-[17px] font-extrabold truncate">{b.name}</h1><span className="pr-3"><StatusChip st={b.st} event={event} /></span>
        </header>
        <div className="px-5 py-5">
          <Problem>{error}</Problem>
          <p className={cx('text-[22px] font-extrabold leading-tight', error && 'mt-4')}>{workText(b)}</p>
          <p className="mt-1 text-[16px] text-gray-700">{bookWhen(b, today)}{allDay(b) ? '' : ` to ${untilText(b.start, b.mins)}`}</p>
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {b.phone ? <a href={`tel:+91${b.phone}`} className={link}><Phone size={20} />Call</a> : null}
            {b.phone ? <a href={waTo(b.phone, `Hi ${firstName(b.name)}, this is ${firstName(w.name)} from ${w.shop.name}. `)} target="_blank" rel="noopener noreferrer" className={link}><MessageCircle size={20} />WhatsApp</a> : null}
            {b.addr ? <a href={mapLink(b.addr)} target="_blank" rel="noopener noreferrer" className={link}><MapPin size={20} />Map</a> : null}
          </div>
          {b.addr ? <p className="mt-5 text-[16px] flex gap-2.5"><MapPin size={20} className="shrink-0 mt-0.5" />{b.addr}</p> : null}
          {b.note ? <p className="mt-3 rounded-2xl bg-amber-50 text-amber-900 p-4 text-[15.5px]">{b.note}</p> : null}
          {b.photos?.length ? <div className="mt-4"><PhotoStrip photos={b.photos} names vars={vars} canRemove={(p) => p.by === 'worker'} onRemove={async (p) => { try { await removePhoto(who, p.u); } catch (e) { setError(e.message); } await load(); }} /></div> : null}
          {canPhoto ? (
            <div className="mt-3 flex gap-2.5">
              {b.st !== 'done' ? <PhotoAdd who={who} kind="before" onDone={load} onError={setError} className={photoBtn}><Camera size={18} />Photo before</PhotoAdd> : null}
              {['working', 'done'].includes(b.st) ? <PhotoAdd who={who} kind="after" onDone={load} onError={setError} className={photoBtn}><Camera size={18} />Photo after</PhotoAdd> : null}
            </div>
          ) : null}

          <div className="mt-5 space-y-2.5 text-[15.5px]">
            {b.lines.map((l, i) => <div key={`l${i}`} className="flex gap-3"><span className="flex-1">{l.name}</span><b>{formatINR(l.price)}</b></div>)}
            {b.extras.map((x) => (
              <div key={x.k} className="flex gap-3 items-start">
                <span className="flex-1">{x.name}<span className={cx('block text-[13.5px]', x.ok === null ? 'text-amber-800 font-semibold' : 'text-gray-600')}>{x.ok === null ? 'Waiting for the customer’s yes' : x.ok ? 'Customer said yes' : 'Customer said no'}</span></span>
                <b className={x.ok === false ? 'line-through text-gray-500' : ''}>{formatINR(x.price)}</b>
                {x.ok !== true && isLive(b) ? <button type="button" disabled={!!busy} onClick={() => act(b, 'drop', { k: x.k })} className="text-[14px] font-bold text-red-700 min-h-[32px]">Remove</button> : null}
              </div>
            ))}
            {b.disc > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Discount</span><b>−{formatINR(b.disc)}</b></div> : null}
            <div className="flex border-t border-gray-200 pt-2.5"><span className="flex-1 font-extrabold">Total</span><b>{formatINR(b.total)}</b></div>
            {b.advPaid > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Advance paid</span><b>{formatINR(b.advPaid)}</b></div> : null}
            {b.st === 'done' ? (b.toPay > 0 ? <div className="flex font-extrabold"><span className="flex-1">To collect</span><b>{formatINR(b.toPay)}</b></div> : <p className="text-emerald-800 font-bold">Paid</p>) : null}
            {b.said && b.toPay > 0 ? <p className="text-[14.5px] text-gray-700">The customer says it is paid {b.saidHow === 'upi' ? 'by UPI' : 'in cash'}.</p> : null}
          </div>

          {waiting ? <p className="mt-4 rounded-2xl bg-amber-50 text-amber-900 p-4 text-[15px]">Ask {firstName(b.name)} to open the booking link and say yes to: <b>{waiting.name}</b>. Or ask the shop to call.</p> : null}
          {['confirmed', 'going', 'working'].includes(b.st) ? (extra ? (
            <div className="mt-5 rounded-2xl border border-gray-200 p-4">
              <p className="text-[16px] font-extrabold">Extra work</p>
              <p className="text-[14px] text-gray-700 mt-0.5">The customer gets the price and must say yes first.</p>
              {w.extras?.length ? <div className="mt-3 flex flex-wrap gap-2">{w.extras.map((x) => <Pill key={x.name} on={extra.name === x.name} onClick={() => setExtra({ name: x.name, price: String(x.price) })}>{x.name}, {formatINR(x.price)}</Pill>)}</div> : null}
              <label htmlFor="w-x" className="block mt-3 text-[13.5px] font-bold">What is needed?</label>
              <input id="w-x" className={cx(inputCls, 'mt-1')} maxLength={60} value={extra.name} onChange={(e) => setExtra({ ...extra, name: e.target.value })} />
              <label htmlFor="w-p" className="block mt-3 text-[13.5px] font-bold">Price in ₹</label>
              <input id="w-p" className={cx(inputCls, 'mt-1')} inputMode="numeric" value={extra.price} onChange={(e) => setExtra({ ...extra, price: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
              <div className="mt-3 flex gap-2.5"><Btn kind="line" onClick={() => setExtra(null)}>Close</Btn><Btn className="flex-1" busy={busy === 'extra'} disabled={extra.name.trim().length < 2 || !Number(extra.price)} onClick={() => act(b, 'extra', { name: extra.name, price: Number(extra.price) })}>Ask the customer</Btn></div>
            </div>
          ) : <Btn kind="line" icon={Plus} className="w-full mt-5" onClick={() => setExtra({ name: '', price: '' })}>Add extra work</Btn>) : null}
        </div>
        {step ? (
          <div className="fixed inset-x-0 bottom-0 bg-white border-t border-gray-200 p-4" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>
            <div className="mx-auto max-w-[560px] flex gap-2.5">
              {step.action === 'paid' ? <Btn kind="line" size="lg" disabled={!!busy} onClick={() => act(b, 'paid', { how: 'upi' })}>Paid by UPI</Btn> : null}
              <Btn size="lg" className="flex-1" busy={busy === step.action} disabled={!!busy || (step.action === 'finish' && !!waiting)} onClick={() => act(b, step.action, step.p)}>{step.label}</Btn>
            </div>
          </div>
        ) : null}
      </div></div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 text-gray-900" style={vars}>
      <header className="px-5 pt-6 pb-5 text-white" style={{ background: 'var(--deep)' }}><div className="mx-auto max-w-[560px]">
        <p className="text-[14.5px] text-white/85">{w.shop.name}</p>
        <h1 className="text-[26px] font-extrabold leading-tight">Hello {firstName(w.name)}</h1>
        <p className="mt-1 text-[15px] text-white/90">{todays.length === 0 ? 'No jobs today' : todays.length === 1 ? '1 job today' : `${todays.length} jobs today`}{w.cash > 0 ? `. Cash with you: ${formatINR(w.cash)}` : ''}</p>
        {offline ? <p className="mt-2 text-[14px] font-bold">No internet. This list may be old.</p> : null}
      </div></header>
      <ul className="mx-auto max-w-[560px] p-4 space-y-3">
        {sorted.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => setOpen(x.id)} className={cx('w-full text-left bg-white rounded-2xl p-4 flex gap-3 items-start', x.st === 'done' && !owes(x) && 'opacity-60')}>
              <span className="w-[78px] shrink-0">{allDay(x)
                ? <><b className="block text-[16px] leading-tight">{dayNum(atIndia(x.start).d)} {monthShort(atIndia(x.start).d)}</b><span className="block text-[13.5px] text-gray-600">{dayName(atIndia(x.start).d, today).split(/[ ,]/)[0]}</span></>
                : <><b className="block text-[16px] leading-tight">{timeText(atIndia(x.start).m)}</b><span className="block text-[13.5px] text-gray-600">{dayName(atIndia(x.start).d, today)}</span></>}</span>
              <span className="flex-1 min-w-0"><b className="block text-[15.5px] leading-snug">{workText(x)}</b><span className="block text-[14px] text-gray-600">{x.name}{x.addr ? `, ${x.addr}` : ''}</span><span className="mt-2 flex gap-2"><StatusChip st={x.st} event={event} />{owes(x) ? <span className="text-[13.5px] font-bold text-amber-800 self-center">Collect {formatINR(x.toPay)}</span> : null}</span></span>
              <ChevronRight size={18} className="text-gray-500 mt-1" />
            </button>
          </li>
        ))}
        {sorted.length ? null : <li className="text-center text-[15px] text-gray-700 pt-10">No jobs yet. New ones come here by themselves.</li>}
      </ul>
    </div>
  );
}
