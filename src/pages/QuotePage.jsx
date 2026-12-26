// A price a customer asked for: pocketlink.store/quote/<token>. The link is the
// key (svc_quote / svc_quote_answer): wait for the price, read what is included,
// say yes and lock the date, or ask for a change. A yes becomes a booking.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Phone } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { payBooking, removePhoto, svcQuote, svcQuoteAnswer } from '../utils/bookingService';
import { atIndia, brandVars, clockText, dayLong, dayNum, firstName, monthShort, timeText, waTo } from '../utils/booking';
import { PhotoAdd, PhotoStrip } from '../components/booking/photos';
import { Btn, Field, Problem, Sheet, Spinner } from '../components/booking/parts';

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const HEAD = {
  ask: (q) => (q.change ? ['We got your change', 'A new price is coming.'] : ['Request sent', '']),
  sent: () => ['Your price is ready', ''],
  paying: () => ['Pay to lock your date', ''],
  late: () => ['This price is too old', 'Ask for a new one. It takes one tap.'],
  yes: () => ['You said yes', 'Your date is locked.'],
  off: () => ['This booking was cancelled', 'You can ask for a price again any time.'],
  no: () => ['This request is closed', 'You can ask for a price again any time.'],
};

export default function QuotePage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [q, setQ] = useState(TOKEN.test(token) ? undefined : null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(params.get('photos') === '0' ? 'Your request is with the shop, but a photo did not go through. Please add it again below.' : '');
  const [busy, setBusy] = useState('');
  const [text, setText] = useState(null);             // the change, while writing it

  const load = useCallback(() => svcQuote(token).then((x) => { setQ(x || null); setOffline(false); return x; }, () => { setOffline(true); return null; }), [token]);
  useEffect(() => { if (TOKEN.test(token)) load(); }, [token, load]);
  const waits = q && ['ask', 'sent', 'paying'].includes(q.st);
  useEffect(() => {
    if (!waits) return undefined;
    const look = () => { if (!document.hidden) load(); };
    const id = setInterval(look, 20000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [waits, load]);
  useEffect(() => { if (q?.shop?.name) document.title = `Your price from ${q.shop.name}`; return () => { document.title = 'PocketLink'; }; }, [q?.shop?.name]);
  const vars = useMemo(() => brandVars(q?.shop?.color, q?.shop?.dark), [q?.shop?.color, q?.shop?.dark]);

  if (q === undefined) return <div className="min-h-screen grid place-items-center bg-white">{offline ? <p className="p-6 text-center text-[16px] text-gray-800">No internet. <button type="button" className="font-bold underline" onClick={load}>Try again</button></p> : <Spinner />}</div>;
  if (q === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-white p-6 text-center">
        <div><p className="text-[20px] font-extrabold text-gray-900">Request not found</p><p className="mt-1 text-[15px] text-gray-700">Please check the link, or ask the shop to send it again.</p></div>
      </div>
    );
  }

  const { shop } = q; const { rules } = shop;
  const day = rules.mode === 'quote';
  const when = q.d ? `${dayLong(q.d)}${!day && q.m != null ? `, ${timeText(q.m)}` : ''}` : '';
  const [title, sub] = HEAD[q.st](q);
  const priced = q.items && ['sent', 'paying', 'late', 'yes'].includes(q.st);
  const keep = day ? 'to lock your date' : 'to lock your time';
  const online = shop.online && q.adv > 0;
  const until = q.validUntil ? atIndia(q.validUntil).d : null;

  async function answer(key, fn) {
    setBusy(key); setError('');
    try { return await fn(); } catch (e) { setError(e.message); await load(); return null; } finally { setBusy(''); }
  }
  const pay = async (x) => {
    const paid = await payBooking({ token: x.booking, name: x.name, phone: x.phone, shopName: x.shop.name, color: x.shop.color });
    if (paid) navigate(`/booking/${x.booking}`, { replace: true }); else await load();
  };
  const yes = () => answer('yes', async () => {
    const x = q.st === 'paying' ? q : await svcQuoteAnswer(token, 'yes', { total: q.total });
    if (x.st === 'paying') { setQ(x); await pay(x); } else if (x.booking) navigate(`/booking/${x.booking}`, { replace: true });
  });
  const change = (words) => answer('change', async () => { setQ(await svcQuoteAnswer(token, 'change', { text: words })); setText(null); window.scrollTo(0, 0); });

  return (
    <div className="min-h-screen bg-gray-100 sm:py-8 text-gray-900" style={vars}>
      <main className="mx-auto w-full max-w-[520px] bg-white min-h-screen sm:min-h-0 sm:rounded-3xl sm:shadow-xl overflow-hidden">
        <div className="px-5 pt-3 pb-6 text-white" style={{ background: ['off', 'no'].includes(q.st) ? '#374151' : 'var(--deep)' }}>
          <a href={`/${shop.slug}`} className="h-11 -ml-2 px-2 inline-flex items-center gap-1.5 text-[14.5px] font-bold text-white/90"><ArrowLeft size={18} />{shop.name}</a>
          <h1 className="mt-3 text-[28px] leading-[1.1] font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-[16px] text-white/90">{[q.service, when].filter(Boolean).join(', ')}</p>
          {sub ? <p className="mt-1 text-[15px] text-white/85">{sub}</p> : null}
        </div>

        <div className="px-5 py-5 space-y-5">
          <Problem>{error}</Problem>

          {q.st === 'ask' ? <p className="text-[16px]">The shop is making your price. You will get it here and on WhatsApp.</p> : null}

          {priced ? (
            <>
              <div className="space-y-3 text-[15.5px]">
                {q.items.map((i, k) => <div key={k} className="flex gap-3"><span className="flex-1">{i.name}</span><b>{formatINR(i.price)}</b></div>)}
                {q.disc > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Discount</span><b>−{formatINR(q.disc)}</b></div> : null}
                <div className="flex items-baseline border-t border-gray-200 pt-3"><span className="flex-1 font-extrabold">Total</span><b className="text-[26px] leading-none">{formatINR(q.total)}</b></div>
              </div>
              {q.st !== 'late' ? (
                <div className="rounded-2xl bg-[var(--tint)] p-4 text-[15px] space-y-1.5">
                  {q.adv > 0 ? <div className="flex gap-3"><span className="flex-1">{q.st === 'yes' ? 'Advance' : `Now, ${keep}`}</span><b>{formatINR(q.adv)}</b></div> : null}
                  <div className="flex gap-3"><span className="flex-1">After the work</span><b>{formatINR(q.total - q.adv)}</b></div>
                </div>
              ) : null}
              {q.st === 'sent' && until ? <p className="text-[14px] text-gray-700">This price is good until {dayNum(until)} {monthShort(until)}.</p> : null}
              {q.st === 'paying' ? <p className="text-[14.5px] text-gray-700">Your {day ? 'date' : 'time'} is kept{q.hold ? ` until ${clockText(q.hold)}` : ' for 30 minutes'}. It is yours when the payment is done.</p> : null}
            </>
          ) : null}

          {['sent', 'paying'].includes(q.st) ? (
            <div className="space-y-1.5">
              <Btn size="lg" className="w-full" busy={busy === 'yes'} disabled={!!busy} onClick={yes}>{q.st === 'paying' ? `Pay ${formatINR(q.adv)}` : online ? `Accept and pay ${formatINR(q.adv)}` : 'Accept this price'}</Btn>
              {q.st === 'sent' && !online && q.adv > 0 ? <p className="text-center text-[13.5px] text-gray-600">Next you see how to pay the {formatINR(q.adv)}.</p> : null}
              <button type="button" disabled={!!busy} onClick={() => { setError(''); setText(''); }} className="w-full min-h-[46px] text-[15px] font-bold text-[var(--tx)]">Ask for a change</button>
            </div>
          ) : null}
          {q.st === 'late' ? <Btn size="lg" className="w-full" busy={busy === 'change'} onClick={() => change('Please send me a new price.')}>Ask for a new price</Btn> : null}
          {q.st === 'yes' && q.booking ? <Btn size="lg" className="w-full" onClick={() => navigate(`/booking/${q.booking}`)}>See your booking</Btn> : null}
          {['off', 'no'].includes(q.st) ? <Btn kind="soft" className="w-full" href={`/${shop.slug}`}>Ask for a price again</Btn> : null}

          <div className="rounded-2xl border border-gray-200 p-4 text-[15px] space-y-2">
            <p className="font-extrabold">You asked for</p>
            <p>{[q.service, q.guests ? `${q.guests} guests` : '', q.area].filter(Boolean).join(', ')}</p>
            {q.wants?.length ? <p>{q.wants.join(', ')}</p> : null}
            {q.budget ? <p>Budget: {q.budget}</p> : null}
            {q.note ? <p className="whitespace-pre-line">{q.note}</p> : null}
            {q.change ? <p><b>Your change:</b> {q.change}</p> : null}
            <PhotoStrip photos={q.photos} vars={vars} canRemove={() => ['ask', 'sent'].includes(q.st)} onRemove={(p) => answer('photo', async () => { await removePhoto({ by: 'quote', key: token }, p.u); await load(); })} />
            {['ask', 'sent'].includes(q.st) && (q.photos || []).length < 4 ? <PhotoAdd who={{ by: 'quote', key: token }} onDone={load} onError={setError} className="min-h-[42px] text-[14.5px] font-bold text-[var(--tx)]">Add a photo</PhotoAdd> : null}
          </div>

          {shop.phone ? (
            <div className="flex gap-2.5">
              <Btn kind="line" size="sm" icon={MessageCircle} className="flex-1" href={waTo(shop.phone, `Hello ${shop.name}, this is ${firstName(q.name)}, about my request no. ${q.no} (${[q.service, when].filter(Boolean).join(', ')}): `)}>Ask the shop</Btn>
              <Btn kind="line" size="sm" icon={Phone} className="flex-1" href={`tel:+${String(shop.phone).replace(/\D/g, '')}`}>Call</Btn>
            </div>
          ) : null}
        </div>
      </main>

      {text !== null ? (
        <Sheet title="What should be different?" vars={vars} onClose={() => setText(null)}
          foot={<><Btn kind="line" onClick={() => setText(null)}>Close</Btn><Btn className="flex-1" busy={busy === 'change'} disabled={text.trim().length < 3} onClick={() => change(text)}>Send</Btn></>}>
          <Problem>{error}</Problem>
          <Field id="q-change" label="Tell the shop" area maxLength={300} placeholder="For example: without the flower garlands, or on another date" value={text} onChange={(e) => setText(e.target.value)} hint="The shop sends you a new price." />
        </Sheet>
      ) : null}
    </div>
  );
}
