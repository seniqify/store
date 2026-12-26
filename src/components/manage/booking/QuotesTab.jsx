// Prices the shop makes: the list, and one request in full. Written here, sent
// on WhatsApp, answered by the customer on /quote/<token>. A yes locks the date
// and becomes a booking (svc_quote_set).
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, Copy, MessageCircle, Phone, Plus, Search, Send, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { atIndia, dayLong, dayName, durText, firstName, freeTeams, isShown, quoteMessage, quoteProblem, quoteState, quoteTotal, quoteUrl, sortQuotes, suggestAdvance, timeText, waTo, whenText } from '../../../utils/booking';
import { PhotoStrip } from '../../booking/photos';
import { Btn, Card, Chip, Face, Field, Pill, Problem, Sheet } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';
import { FreeDays } from './EventSheets';
import { Empty, Heading } from './pieces';

const PAGE = 40;
const digits = (v, n = 7) => String(v).replace(/\D/g, '').slice(0, n);
const LOST = ['Too costly', 'Took somebody else', 'No answer', 'Date not free'];

export default function QuotesTab() {
  const { board, book, openQ, setOpenQ, wide, run, seed } = useBook();
  const [q, setQ] = useState('');
  const [n, setN] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(null);
  if (seed?.q && seed !== seen) { setSeen(seed); setQ(seed.q); }
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return sortQuotes(board.quotes.filter((x) => !t || `${x.name} ${x.phone} ${x.service} ${x.area} ${x.no}`.toLowerCase().includes(t)));
  }, [board.quotes, q]);
  const one = board.quotes.find((x) => x.id === openQ) || (wide ? list[0] : null);
  const open = board.quotes.filter((x) => x.st === 'ask').length; const won = board.quotes.filter((x) => x.st === 'yes').length;
  useEffect(() => { if (!wide && openQ) window.scrollTo({ top: 0 }); }, [wide, openQ]);

  // Opened: what the customer did is seen, and the number on Quotes goes down.
  const unread = one?.news && one.id === openQ ? one.id : null;
  useEffect(() => { if (unread) run(() => book.quote(unread, 'seen')); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps -- once per price

  async function add() {
    setBusy(true);
    const x = await run(() => book.quote(null, 'new'));
    setBusy(false);
    if (x?.opened) setOpenQ(x.opened);
  }
  if (!wide && one) {
    return <div><button type="button" onClick={() => setOpenQ(null)} className="min-h-[44px] mb-2 inline-flex items-center gap-1 text-[15px] font-bold text-gray-800"><ChevronLeft size={19} />All quotes</button><Quote key={`${one.id}${one.st}`} q={one} /></div>;
  }
  return (
    <div>
      <Heading title={board.quotes.length === 1 ? '1 quote' : `${board.quotes.length} quotes`} sub={open ? `${open} waiting for your price. Answer these first.` : won ? `${won} accepted` : 'Every request for a price comes here.'}>
        <Btn icon={Plus} busy={busy} onClick={add}>New quote</Btn>
      </Heading>
      {board.quotes.length > 6 ? <div className="mt-4 relative"><Search size={18} className="absolute left-3.5 top-3.5 text-gray-500" /><input aria-label="Find a quote" placeholder="Name, phone or work" value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE); }} className={cx(inputCls, 'pl-11')} /></div> : null}
      <div className="mt-4 grid gap-4 items-start lg:grid-cols-[minmax(0,.75fr)_minmax(0,1.25fr)]">
        <div>
          <ul className="space-y-2.5">
            {list.slice(0, n).map((x) => {
              const s = quoteState(x);
              return (
                <li key={x.id}>
                  <button type="button" aria-pressed={one?.id === x.id} onClick={() => setOpenQ(x.id)} className={cx('w-full text-left bg-white rounded-2xl p-3.5 border', wide && one?.id === x.id ? 'border-[var(--ac)] ring-1 ring-[var(--ac)]' : 'border-gray-200/80')}>
                    <span className="flex items-start gap-2"><b className="flex-1 text-[15px] leading-snug">{x.name}</b><Chip tone={s.tone}>{s.label}</Chip></span>
                    <span className="block mt-1 text-[14px] text-gray-800">{x.service}</span>
                    <span className="flex mt-1.5 text-[13.5px] text-gray-600"><span className="flex-1">{x.d ? `For ${dayLong(x.d)}` : 'No date yet'}</span>{x.items?.length ? <b className="text-gray-900">{formatINR(x.total)}</b> : null}</span>
                    {x.news && x.st !== 'ask' ? <span className="block mt-1.5 text-[13.5px] font-bold text-amber-800">{x.news}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length > n ? <Btn kind="line" className="w-full mt-3" onClick={() => setN(n + PAGE)}>Show more ({list.length - n})</Btn> : null}
          {list.length ? null : <Empty>{q ? 'Nothing found.' : 'No requests yet. They come from "Get price" on your page. For a phone call, tap New quote.'}</Empty>}
        </div>
        {wide && one ? <Quote key={`${one.id}${one.st}`} q={one} /> : null}
      </div>
    </div>
  );
}

const start = (q) => ({ name: q.src === 'owner' && q.name === 'New customer' ? '' : q.name, phone: q.phone || '', area: q.area || '', service: q.src === 'owner' && q.service === 'Work' ? '' : q.service, serviceId: q.serviceId || '', d: q.d, m: q.m, mins: q.mins, guests: q.guests || '', items: q.items || [], disc: q.disc || 0, adv: q.adv || 0, advSet: q.adv > 0 });

function Quote({ q }) {
  const { board, book, say, show, vars, today, services, shopName, quoting, event, go, config } = useBook();
  const [v, setV] = useState(() => start(q));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [who, setWho] = useState(q.src === 'owner' && q.st === 'ask' && (!q.phone || !q.d));   // the customer's details, open for changes
  const [days, setDays] = useState(false);
  const [lost, setLost] = useState(null);
  const edit = q.st === 'ask';
  const state = quoteState(q);
  const set = (p) => setV((x) => {
    const n = { ...x, ...(typeof p === 'function' ? p(x) : p) };
    if (!n.advSet) n.adv = suggestAdvance(quoteTotal(n));
    return n;
  });
  const total = edit ? quoteTotal(v) : q.total;
  const body = () => ({ name: v.name, phone: v.phone, area: v.area, service: v.service, serviceId: v.serviceId, d: v.d || '', guests: Number(v.guests) || null, items: v.items.map((i) => ({ name: i.name, price: Number(i.price) || 0 })), disc: Number(v.disc) || 0, adv: Number(v.adv) || 0, ...(quoting ? {} : { m: v.m, mins: v.mins }) });
  const dirty = edit && JSON.stringify(v) !== JSON.stringify(start(q));
  const problem = edit ? (v.service.trim().length < 2 ? 'What is the work?' : v.phone && !/^[6-9]\d{9}$/.test(v.phone) ? 'The mobile number needs 10 digits.' : quoteProblem({ ...v, service: v.service })) : '';
  const free = quoting && (v.d || q.d) >= today ? freeTeams(board, edit ? v.d : q.d) : null;
  async function act(action, p, text) {
    setBusy(action); setError('');
    try { const x = await book.quote(q.id, action, p); if (text) say(text); return x; } catch (e) { setError(e.message); return null; } finally { setBusy(''); }
  }
  const link = (again) => waTo(q.phone, quoteMessage(q, shopName, again));
  const copy = async () => { try { await navigator.clipboard.writeText(quoteUrl(q.token)); say('Link copied.'); } catch { say('Could not copy the link.', true); } };
  const num = (k) => ({ value: v[k] || '', inputMode: 'numeric', onChange: (e) => { const x = Number(digits(e.target.value)) || 0; set({ [k]: x, ...(k === 'adv' ? { advSet: true } : {}) }); } });
  const item = (k, p) => set((x) => ({ items: x.items.map((i, j) => (j === k ? { ...i, ...p } : i)) }));
  const has = (name) => v.items.some((i) => i.name === name);
  const own = services.find((s) => String(s.id) === v.serviceId);
  const picks = [...(own && Number(own.price) > 0 ? [{ name: own.name, price: Number(own.price) }] : []), ...board.picks].filter((p) => !has(p.name));
  const auto = Boolean(config.booking?.msg?.price);

  return (
    <Card className="overflow-hidden">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <Face name={v.name || 'New'} size={46} />
          <div className="flex-1 min-w-0"><h2 className="text-[19px] font-extrabold leading-tight">{(edit ? v.name : q.name) || 'New customer'}</h2>
            <p className="text-[14.5px] text-gray-700 mt-0.5">{[(edit ? v.service : q.service) || 'Work', (edit ? v.d : q.d) ? dayLong(edit ? v.d : q.d) : 'no date yet', !quoting && q.m != null ? timeText(edit ? v.m : q.m) : '', v.guests ? `${v.guests} guests` : ''].filter(Boolean).join(', ')}</p>
            <p className="text-[13.5px] text-gray-600 mt-0.5">#{q.no}, {q.src === 'page' ? 'asked on your page' : 'added by you'}, {dayName(atIndia(q.at).d, today).toLowerCase()}</p></div>
          <Chip tone={state.tone}>{state.label}</Chip>
        </div>
        {q.change ? <div className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[15px]"><b>{firstName(q.name)} wants a change:</b> {q.change}</div> : null}
        {q.st === 'late' ? <p className="mt-4 rounded-xl bg-gray-100 px-4 py-3 text-[15px]">This price was good until {dayName(atIndia(q.validUntil).d, today).toLowerCase()}. A reminder gives 3 more days.</p> : null}
        {q.st === 'paying' ? <p className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[15px]">Said yes, and is paying the advance of {formatINR(q.adv)} now.</p> : null}
        {q.wants?.length || q.budget || q.note || q.area || q.photos?.length ? (
          <div className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-[15px] space-y-1.5">
            {q.wants?.length ? <p><b>Wants:</b> {q.wants.join(', ')}</p> : null}
            {q.budget ? <p><b>Budget:</b> {q.budget}</p> : null}
            {q.area && !who ? <p><b>Place:</b> {edit ? v.area : q.area}</p> : null}
            {q.note ? <p className="whitespace-pre-line">{q.note}</p> : null}
            {q.photos?.length ? <div className="pt-1"><PhotoStrip photos={q.photos} vars={vars} /></div> : null}
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2.5">
          {q.phone ? <><Btn size="sm" kind="line" icon={Phone} href={`tel:+91${q.phone}`}>Call</Btn><Btn size="sm" kind="line" icon={MessageCircle} href={waTo(q.phone, `Hi ${firstName(q.name)}, this is ${shopName}, about your request: ${q.service}. `)}>WhatsApp</Btn></> : null}
          {edit && !who ? <Btn size="sm" kind="line" onClick={() => setWho(true)}>Change the details</Btn> : null}
        </div>
        {edit && who ? (
          <div className="mt-4 space-y-4 rounded-2xl border border-gray-200 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="q-n" label="Customer name" maxLength={60} value={v.name} onChange={(e) => set({ name: e.target.value })} />
              <Field id="q-ph" label="WhatsApp number" inputMode="numeric" placeholder="10 digits" value={v.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(-10) })} />
            </div>
            <div><Field id="q-s" label="Work" maxLength={80} value={v.service} onChange={(e) => set({ service: e.target.value, serviceId: '' })} />
              <div className="mt-2 flex flex-wrap gap-2">{services.filter((s) => s.name && isShown(s)).slice(0, 8).map((s) => <Pill key={s.id} on={v.serviceId === String(s.id)} onClick={() => set({ service: s.name, serviceId: String(s.id) })}>{s.name}</Pill>)}</div></div>
            <div>
              <div className="flex items-center gap-3"><p className="flex-1 text-[15px]">Date: <b>{v.d ? dayLong(v.d) : 'not chosen'}</b></p><button type="button" onClick={() => setDays(!days)} className="min-h-[40px] text-[14.5px] font-bold text-[var(--tx)]">{days ? 'Close' : v.d ? 'Change' : 'Choose'}</button></div>
              {days ? (quoting ? <FreeDays value={v.d} onPick={(d) => { set({ d }); setDays(false); }} /> : <input type="date" aria-label="Date" min={today} value={v.d || ''} onChange={(e) => set({ d: e.target.value || null })} className={inputCls} />) : null}
              {quoting ? null : (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div><label htmlFor="q-t" className="block text-[13.5px] font-bold mb-1.5">Time</label><input id="q-t" type="time" value={`${String(Math.floor((v.m ?? 600) / 60)).padStart(2, '0')}:${String((v.m ?? 600) % 60).padStart(2, '0')}`} onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); if (Number.isFinite(h)) set({ m: h * 60 + (m || 0) }); }} className={inputCls} /></div>
                  <div><label htmlFor="q-l" className="block text-[13.5px] font-bold mb-1.5">Takes</label><select id="q-l" value={v.mins || 120} onChange={(e) => set({ mins: Number(e.target.value) })} className={inputCls}>{[...new Set([30, 60, 90, 120, 180, 240, 360, 480, v.mins || 120])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{durText(m)}</option>)}</select></div>
                </div>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="q-a" label={event ? 'Hall or home' : 'Place'} maxLength={200} value={v.area} onChange={(e) => set({ area: e.target.value })} />
              {event ? <Field id="q-g" label="Guests (optional)" inputMode="numeric" value={v.guests} onChange={(e) => set({ guests: digits(e.target.value, 5) })} /> : null}
            </div>
          </div>
        ) : null}
        {free !== null && ['ask', 'sent', 'late'].includes(q.st) ? <p className={cx('mt-3 text-[14.5px]', free ? 'text-gray-700' : 'font-bold text-red-700')}>{free === 0 ? 'No team is free on this date.' : free === 1 ? '1 team is free on this date.' : `${free} teams are free on this date.`}</p> : null}
      </div>

      <div className="border-t border-gray-100 p-5">
        <p className="text-[15.5px] font-extrabold">What is included</p>
        <ul className="mt-3 space-y-2">
          {(edit ? v.items : q.items || []).map((i, k) => (edit ? (
            <li key={k} className="flex gap-2 items-center">
              <input aria-label={`Item ${k + 1}`} placeholder="For example: stage with flowers" maxLength={80} value={i.name} onChange={(e) => item(k, { name: e.target.value })} className={inputCls} />
              <span className="relative w-[112px] shrink-0"><span className="absolute left-3 top-3 text-gray-600">₹</span><input aria-label={`Price of item ${k + 1}`} inputMode="numeric" value={i.price || ''} onChange={(e) => item(k, { price: Number(digits(e.target.value)) || 0 })} className={cx(inputCls, 'pl-7 font-bold')} /></span>
              <button type="button" aria-label={`Remove ${i.name || `item ${k + 1}`}`} onClick={() => set((x) => ({ items: x.items.filter((_, j) => j !== k) }))} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>
            </li>
          ) : <li key={k} className="flex gap-3 text-[15.5px]"><span className="flex-1">{i.name}</span><b>{formatINR(i.price)}</b></li>))}
        </ul>
        {edit ? (
          <>
            <p className="mt-4 text-[14px] text-gray-700">{picks.length ? 'Tap to add from your list' : board.picks.length ? 'Everything on your list is added.' : <>Keep a list of what you offer, and add it here with one tap. <button type="button" onClick={() => go('rules')} className="font-bold text-[var(--tx)] underline underline-offset-2">Make the list</button></>}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {picks.map((p) => <button key={p.name} type="button" onClick={() => set((x) => ({ items: [...x.items.filter((i) => i.name || i.price), { name: p.name, price: p.price }] }))} className={cx('min-h-[42px] px-3.5 rounded-full border text-[14px] font-bold inline-flex items-center gap-1.5 text-left', q.wants?.includes(p.name) ? 'border-[var(--ac)] text-[var(--tx)] bg-[var(--tint)]' : 'border-gray-300 hover:bg-gray-50')}><Plus size={14} strokeWidth={2.6} className="shrink-0" />{p.name} {formatINR(p.price)}</button>)}
              <button type="button" onClick={() => set((x) => ({ items: [...x.items, { name: '', price: 0 }] }))} className="min-h-[42px] px-3.5 rounded-full border border-dashed border-gray-400 text-[14px] font-bold">Write my own</button>
            </div>
            <div className="mt-5 border-t border-gray-200 pt-4 grid grid-cols-2 gap-3">
              <Field id="q-disc" label="Discount in ₹" placeholder="0" {...num('disc')} />
              <Field id="q-adv" label={quoting ? 'Advance, locks the date' : 'Advance'} placeholder="0" {...num('adv')} />
            </div>
          </>
        ) : (
          <div className="mt-4 border-t border-gray-200 pt-4 space-y-2 text-[15.5px]">
            {q.disc > 0 ? <div className="flex"><span className="flex-1">Discount</span><b>−{formatINR(q.disc)}</b></div> : null}
            {q.adv > 0 ? <div className="flex"><span className="flex-1">{quoting ? 'Advance to lock the date' : 'Advance'}</span><b>{formatINR(q.adv)}</b></div> : null}
          </div>
        )}
        <div className="mt-4 flex items-baseline rounded-xl bg-[var(--tint)] px-4 py-3"><b className="flex-1 text-[15.5px]">Total</b><b className="text-[24px] leading-none">{formatINR(total)}</b></div>
        {error ? <div className="mt-4"><Problem>{error}</Problem></div> : null}

        {edit ? (
          <div className="mt-4">
            <div className="flex flex-wrap gap-2.5">
              <Btn icon={Send} className="basis-full whitespace-nowrap sm:flex-1 sm:basis-auto" busy={busy === 'send'} disabled={Boolean(problem) || !!busy} onClick={() => act('send', body(), auto ? 'The price is on its way on WhatsApp.' : q.phone || v.phone ? 'Saved. Now send it on WhatsApp.' : 'Saved. Now share the link.')}>{q.phone || v.phone ? 'Send the price' : 'Finish the price'}</Btn>
              {dirty ? <Btn kind="line" busy={busy === 'save'} disabled={!!busy || v.name.trim().length < 2 || v.service.trim().length < 2} onClick={() => act('save', body(), 'Saved. Not sent yet.')}>Save, send later</Btn> : null}
              <Btn kind="plain" disabled={!!busy} onClick={() => setLost('')}>Lost</Btn>
            </div>
            {problem ? <p className="mt-2 text-[14px] text-gray-700">{problem}</p> : null}
          </div>
        ) : null}

        {['sent', 'late', 'paying'].includes(q.st) ? (
          <div className="mt-4 space-y-2.5">
            {q.waAt ? <p className="text-[14.5px] text-emerald-800 font-semibold">Sent on WhatsApp by PocketLink, {whenText(q.waAt, today).toLowerCase()}.</p> : null}
            {!q.waAt && !q.seenAt && !q.nudgedAt && q.st === 'sent' && !auto ? <p className="text-[14.5px] font-semibold">The price is on their page. Send them the link now.</p> : null}
            <div className="flex flex-wrap gap-2.5">
              {q.phone ? (!q.waAt && !q.seenAt && !q.nudgedAt && q.st === 'sent'
                ? <Btn icon={MessageCircle} className="flex-1 min-w-[200px]" href={link(false)}>Send it on WhatsApp</Btn>
                : <Btn icon={MessageCircle} href={link(true)} onClick={() => act('nudge', {}, `Reminder opened for ${firstName(q.name)}. The price is good for 3 more days at least.`)}>{q.nudgedAt ? 'Remind again' : 'Send a reminder'}</Btn>) : null}
              <Btn kind="line" icon={Copy} onClick={copy}>Copy the link</Btn>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Btn kind="line" busy={busy === 'open'} disabled={!!busy} onClick={() => act('open', {})}>Change the price</Btn>
              <Btn kind="line" busy={busy === 'yes'} disabled={!!busy} onClick={async () => { const x = await act('yes', {}, `${quoting ? 'The date is locked' : 'It is booked'} for ${firstName(q.name)}.`); if (x?.added) show(x.added); }}>Customer said yes</Btn>
              <Btn kind="plain" disabled={!!busy} onClick={() => setLost('')}>Lost</Btn>
            </div>
            {q.seenAt ? <p className="text-[14px] text-gray-700">{firstName(q.name)} opened it {whenText(q.seenAt, today).toLowerCase()}.</p> : null}
          </div>
        ) : null}
        {['yes', 'off'].includes(q.st) && q.bookingId ? <Btn icon={CalendarDays} className="mt-4" onClick={() => show(q.bookingId)}>Open the booking</Btn> : null}
        {q.st === 'no' ? <div className="mt-4 flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[160px] text-[15px] text-gray-700">{q.why ? `Lost: ${q.why}` : 'Marked as lost.'}</p><Btn kind="line" busy={busy === 'open'} onClick={() => act('open', {}, 'Open again.')}>Open it again</Btn></div> : null}
      </div>
      {lost !== null ? (
        <Sheet title="Why was it lost?" vars={vars} onClose={() => setLost(null)}
          foot={<><Btn kind="line" onClick={() => setLost(null)}>Close</Btn><Btn className="flex-1" busy={busy === 'no'} onClick={async () => { if (await act('no', { why: lost }, 'Marked as lost.')) setLost(null); }}>Mark as lost</Btn></>}>
          <div className="flex flex-wrap gap-2">{LOST.map((t) => <Pill key={t} on={lost === t} onClick={() => setLost(lost === t ? '' : t)}>{t}</Pill>)}</div>
          <p className="mt-3 text-[14px] text-gray-700">Only you see this. The customer is not told.</p>
        </Sheet>
      ) : null}
    </Card>
  );
}
