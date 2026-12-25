import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, FileText, IndianRupee, MessageCircle, Mic, Package, Plus, Search, Send, Smartphone, Truck, Video, Zap } from 'lucide-react';
import { waChat, waChats, waDo, waSeen } from '../../../utils/waService';
import { chatName, clockOf, dayOf, dayWord, leftText, listTime, phoneText } from '../../../utils/waView';
import { inr, isPaid, dueOf, orderItemsText, orderNo, orderStand, whyMissed, btnText } from '../../../../shared/wa-text.mjs';
import { useScrollLock } from '../../../hooks/useScrollLock';
import { Btn, Chip, Face, Filled, LinkRow, Loading, Oops, Sheet, StandChip, Ticks, WA_BG, WaText, cols, cx, inputCls, nick, usePoll, useWa } from './waUi';
import { OrderSheet, PaySheet, ProductSheet, QuickSheet, TemplateSheet } from './WaSendSheets';
import WaNewOrder from './WaNewOrder';

/** Chats: the list, one chat, and the customer's orders beside it. */
const FILTERS = [['all', 'All'], ['unread', 'Unread'], ['offer', 'From a campaign'], ['closed', 'Closed']];
const PAGE = 40;

export default function WaChats() {
  const { slug, pin, W, now, refresh } = useWa(); const three = W > 1060; const two = W > 640;
  const [q, setQ] = useState(''); const [ask, setAsk] = useState(''); const [filter, setFilter] = useState('all');
  const [list, setList] = useState(null); const [err, setErr] = useState(''); const [more, setMore] = useState(false); const [id, setId] = useState(null);
  const turn = useRef(0); const deep = useRef(PAGE);
  useEffect(() => { const t = setTimeout(() => setAsk(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const load = useCallback(() => {
    turn.current += 1; const me = turn.current; const limit = Math.min(100, deep.current);
    return waChats(slug, pin, { q: ask, filter, limit }).then((l) => {
      if (me !== turn.current) return;
      setErr(''); setMore(l.length >= limit);
      // Past the first hundred, the older ones stay as they were read.
      setList((old) => (limit < 100 || !old || l.length < limit ? l : [...l, ...old.filter((x) => !l.some((y) => y.id === x.id) && new Date(x.at) < new Date(l[l.length - 1].at))]));
    }, (e) => { if (me === turn.current) setErr(e.message); });
  }, [slug, pin, ask, filter]);
  useEffect(() => { deep.current = PAGE; load(); }, [load]);
  usePoll(load, 6000);
  async function older() {
    if (list.length < 100) { deep.current = Math.min(100, list.length + PAGE); await load(); return; }
    try {
      const l = await waChats(slug, pin, { q: ask, filter, before: list[list.length - 1].at, limit: PAGE });
      setMore(l.length >= PAGE); setList((old) => [...old, ...l.filter((x) => !old.some((y) => y.id === x.id))]);
    } catch (e) { setErr(e.message); }
  }
  const open = (x) => { setId(x.id); if (x.unread) setList((l) => l.map((y) => (y.id === x.id ? { ...y, unread: 0 } : y))); };
  const read = useCallback(() => { load(); refresh(); }, [load, refresh]);
  const row = (list || []).find((x) => x.id === id);

  const side = (
    <div className={cx('flex flex-col bg-white min-h-0', two && 'h-full border-r border-gray-200')}>
      <div className="p-3 space-y-2.5 border-b border-gray-100">
        <div className="relative"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" /><input id="wa-chat-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or number" aria-label="Search chats" className={cx(inputCls, '!pl-10')} /></div>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">{FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setList(null); }} className={cx('h-9 px-3 rounded-full text-[13px] font-bold shrink-0', filter === k ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700')}>{l}</button>)}</div>
      </div>
      <ul className={cx(two && 'flex-1 overflow-y-auto overscroll-contain')}>
        {(list || []).map((x) => (
          <li key={x.id}><button type="button" onClick={() => open(x)} aria-current={x.id === id ? 'true' : undefined} className={cx('w-full flex items-center gap-3 px-3.5 py-3 text-left border-b border-gray-100', two && x.id === id ? 'bg-[var(--tint)]' : 'hover:bg-gray-50')}>
            <Face name={chatName(x)} s={44} />
            <span className="flex-1 min-w-0"><span className="flex items-baseline gap-2"><b className="flex-1 min-w-0 truncate text-[15px]">{chatName(x)}</b><span className={cx('text-[12.5px] shrink-0', x.unread ? 'text-emerald-700 font-bold' : 'text-gray-500')}>{listTime(x.at, now)}</span></span>
              <span className="flex items-center gap-1.5 mt-0.5">{x.src && !['them', 'sys'].includes(x.src) ? <Ticks st={x.status} /> : null}<span className={cx('flex-1 min-w-0 truncate text-[14px]', x.unread ? 'font-semibold text-gray-900' : 'text-gray-600')}>{x.text}</span>{x.unread ? <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-emerald-600 text-white text-[12px] font-extrabold grid place-items-center">{x.unread}</span> : null}</span></span>
          </button></li>))}
        {!list && !err ? <li><Loading /></li> : null}
        {err && !list ? <li className="p-4"><Oops text={err} onRetry={load} /></li> : null}
        {list && !list.length ? <li className="p-8 text-center text-[14px] text-gray-600">{ask ? 'No chat matches.' : filter === 'all' ? 'No chats yet. When a customer writes to your number, the chat shows here.' : 'Nothing here right now.'}</li> : null}
        {list?.length && more ? <li className="p-3"><Btn kind="line" size="sm" className="w-full" onClick={older}>Show more</Btn></li> : null}
      </ul>
    </div>
  );
  const thread = id ? <Thread key={id} id={id} row={row} two={two} three={three} onBack={() => setId(null)} onRead={read} /> : null;
  if (!two) return <><div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">{side}</div>{thread ? <Full>{thread}</Full> : null}</>;
  return (
    <div className="grid bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden" style={{ ...cols(three ? '290px minmax(0,1fr)' : `${W > 820 ? 290 : 250}px minmax(0,1fr)`), height: 'clamp(520px, calc(100dvh - 210px), 900px)' }}>
      {side}{thread || <div className="grid place-items-center text-gray-600 text-[15px]">Choose a chat</div>}
    </div>
  );
}

/** A chat takes the whole phone, as in WhatsApp. */
function Full({ children }) {
  const { vars } = useWa(); useScrollLock(true);
  return createPortal(<div className="fixed inset-0 z-[70] bg-white text-gray-900" style={vars}>{children}</div>, document.body);
}

function Thread({ id, row, two, three, onBack, onRead }) {
  const { slug, pin, now, toast } = useWa();
  const [chat, setChat] = useState(null); const [old, setOld] = useState([]); const [end, setEnd] = useState(false); const [err, setErr] = useState('');
  const [mine, setMine] = useState([]); const [txt, setTxt] = useState(''); const [sheet, setSheet] = useState(null); const [paging, setPaging] = useState(false);
  const box = useRef(null); const inner = useRef(null); const stick = useRef(true); const keep = useRef(null); const seen = useRef(false);
  const load = useCallback(() => waChat(slug, pin, id).then((c) => {
    if (c.missing) { onBack(); return; }
    setChat(c); setErr('');
    if (c.messages.length < 60) setEnd(true);
    if (c.unread && !seen.current) { seen.current = true; waSeen(slug, pin, id).then(() => { seen.current = false; onRead(); }); }
  }, (e) => setErr(e.message)), [slug, pin, id, onBack, onRead]);
  const first = useRef(load);
  useEffect(() => { first.current(); }, []);
  usePoll(load, 4000);

  const msgs = useMemo(() => {
    const now60 = chat?.messages || []; const ids = new Set(now60.map((m) => m.id));
    return [...old.filter((m) => !ids.has(m.id)), ...now60, ...mine.filter((m) => !ids.has(m.sent))];
  }, [chat, old, mine]);
  const last = msgs[msgs.length - 1]?.id;
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    if (keep.current !== null) { el.scrollTop = el.scrollHeight - keep.current; keep.current = null; } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [last, msgs.length]);
  // A photo that opens late makes the chat longer: stay at the newest message.
  useEffect(() => {
    if (!inner.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; });
    ro.observe(inner.current); ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  async function earlier() {
    setPaging(true);
    try {
      const c = await waChat(slug, pin, id, msgs[0].at); const have = new Set(msgs.map((m) => m.id));
      keep.current = box.current.scrollHeight - box.current.scrollTop;
      if (c.messages.length < 60) setEnd(true);
      setOld((o) => [...c.messages.filter((m) => !have.has(m.id)), ...o]);
    } catch (e) { toast(e.message); } finally { setPaging(false); }
  }
  /** Sends one thing. What was typed stands in the chat at once, with a clock. */
  const send = useCallback(async (action, body, show) => {
    const tmp = `tmp-${Date.now()}-${Math.random()}`; stick.current = true;
    if (show) setMine((l) => [...l, { id: tmp, src: 'shop', kind: 'text', body: show, status: 0, at: new Date().toISOString() }]);
    try {
      const r = await waDo(slug, pin, action, { chat: id, ...body });
      if (r.id) setMine((l) => l.map((m) => (m.id === tmp ? { ...m, sent: r.id } : m)));
      await load(); if (!r.id) setMine((l) => l.filter((m) => m.id !== tmp));
      onRead(); return r;
    } catch (e) {
      setMine((l) => l.filter((m) => m.id !== tmp)); await load();
      throw e;
    }
  }, [slug, pin, id, load, onRead]);
  async function say(e) {
    e.preventDefault(); const t = txt.trim(); if (!t) return;
    setTxt('');
    try { await send('text', { text: t }, { t }); } catch (x) { toast(x.message); setTxt((v) => v || t); }
  }

  const c = chat || row; const name = chatName(c); const free = leftText(chat?.open_until, now); const orders = chat?.orders || [];
  const tools = [[Package, 'Product', 'product'], [IndianRupee, 'Payment link', 'pay'], [Truck, 'Order status', 'order'], [Zap, 'Quick reply', 'quick']];
  const sheets = { product: ProductSheet, pay: PaySheet, order: OrderSheet, quick: QuickSheet, tpl: TemplateSheet, neworder: WaNewOrder }; const Open = sheets[sheet];
  const main = (
    <div className="flex flex-col h-full min-h-0 min-w-0 bg-white">
      <div className="min-h-[62px] px-2.5 flex items-center gap-2.5 border-b border-gray-200 shrink-0 pt-[env(safe-area-inset-top)]">
        {two ? null : <button type="button" aria-label="Back to chats" onClick={onBack} className="w-11 h-11 grid place-items-center shrink-0"><ChevronLeft size={22} /></button>}
        <Face name={name} s={40} /><div className="flex-1 min-w-0"><p className="text-[15.5px] font-extrabold truncate leading-tight">{name}</p><p className="text-[13px] text-gray-600 truncate">{[c?.name || !c?.phone ? phoneText(c?.phone) || 'Number hidden by WhatsApp' : '', c?.campaign ? `from ${c.campaign}` : ''].filter(Boolean).join(' · ')}</p></div>
        {three || !chat ? null : <Btn size="sm" kind="line" className="!min-h-[44px] shrink-0" onClick={() => setSheet('person')}>Orders {orders.length}</Btn>}
      </div>
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="flex-1 min-h-0 overflow-y-auto overscroll-contain" style={WA_BG}><div ref={inner} className="p-4 space-y-2">
        {!chat ? (err ? <Oops text={err} onRetry={load} /> : <Loading />) : null}
        {chat && !end ? <p className="text-center"><Btn size="sm" kind="line" disabled={paging} onClick={earlier}>{paging ? 'Loading…' : 'Earlier messages'}</Btn></p> : null}
        {msgs.map((m, i) => <div key={m.sent || m.id} className="space-y-2">{i === 0 || dayOf(msgs[i - 1].at) !== dayOf(m.at) ? <p className="mx-auto w-fit rounded-lg bg-white/90 px-3 py-1 text-[12.5px] font-semibold text-gray-600 shadow-sm">{dayWord(m.at, now)}</p> : null}<Msg m={m} /></div>)}
      </div></div>
      {!chat ? null : free ? (
        <div className="border-t border-gray-200 p-2.5 shrink-0 pb-[max(.625rem,env(safe-area-inset-bottom))]">
          <div className="flex gap-1.5 overflow-x-auto scrollbar-hide mb-2">{tools.map(([Icon, l, k]) => <button key={k} type="button" onClick={() => setSheet(k)} className="h-10 px-3 rounded-full border border-gray-300 text-[13.5px] font-semibold text-gray-800 inline-flex items-center gap-1.5 shrink-0 hover:bg-gray-50"><Icon size={15} />{l}</button>)}</div>
          <form onSubmit={say} className="flex gap-2 items-end"><textarea id="wa-chat-text" rows={1} value={txt} maxLength={4096} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (two && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) say(e); }} placeholder="Write a message" aria-label="Write a message" autoComplete="off" className={cx(inputCls, 'flex-1 py-2.5 resize-none max-h-[132px]')} style={{ fieldSizing: 'content' }} /><button type="submit" aria-label="Send" disabled={!txt.trim()} className="w-[50px] h-[46px] shrink-0 rounded-xl bg-[var(--bt)] text-white grid place-items-center disabled:opacity-40"><Send size={18} /></button></form>
          <p className="mt-1.5 px-1 text-[13px] text-gray-600">You can write freely {free}. Each message from the customer gives 24 hours more.</p>
        </div>
      ) : (
        <div className="border-t border-gray-200 p-4 shrink-0 flex flex-wrap items-center gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]"><p className="flex-1 min-w-[190px] text-[14px] text-gray-700"><b className="block text-gray-900">{chat.open_until ? '24 hours have passed' : 'This customer has not written yet'}</b>Meta now allows only an approved template, until the customer writes{chat.open_until ? ' again' : ''}.</p><Btn icon={Send} onClick={() => setSheet('tpl')}>Send a template</Btn></div>
      )}
      {Open && chat ? <Open chat={chat} send={send} onClose={() => setSheet(null)} onSheet={setSheet} /> : null}
      {sheet === 'person' && chat ? <Sheet title="Customer" onClose={() => setSheet(null)}><Person chat={chat} free={free} onNew={() => setSheet('neworder')} /></Sheet> : null}
    </div>
  );
  if (!three) return main;
  return <div className="grid h-full min-h-0" style={cols('minmax(0,1fr) 300px')}>{main}<aside aria-label="Customer" className="h-full min-h-0 border-l border-gray-200 overflow-y-auto overscroll-contain p-4">{chat ? <Person chat={chat} free={free} onNew={() => setSheet('neworder')} /> : null}</aside></div>;
}

const LABEL = { auto: [Zap, 'Automatic message'], phone: [Smartphone, 'Typed on your phone'], tpl: [Send, 'Template message'], campaign: [Send, 'Campaign'] };
function Msg({ m }) {
  const b = m.body || {}; const mine = m.src !== 'them';
  if (m.src === 'sys') return <p className="mx-auto w-fit max-w-[92%] rounded-lg bg-[#fff6d8] px-3 py-1.5 text-center text-[13px] text-gray-800 shadow-sm">{b.k === 'order' ? `Order ${b.no} saved in PocketLink. ${inr(b.amt)}` : b.t || ''}</p>;
  const tpl = m.kind === 'template' && b.body !== undefined; const label = LABEL[m.src]; const Icon = label?.[0];
  const btns = (b.btns || []).map((x) => (typeof x === 'string' ? { l: btnText(x, b.lang) } : x));
  return (
    <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}><div className={cx('rounded-xl shadow-sm text-[14.5px] text-gray-900 overflow-hidden', mine ? 'bg-[#d9fdd3] rounded-tr-sm' : 'bg-white rounded-tl-sm')} style={{ maxWidth: '84%', width: b.img || btns.length ? 288 : undefined }}>
      {label ? <p className="px-3 pt-2 text-[12.5px] font-bold text-emerald-800 flex items-center gap-1"><Icon size={12} strokeWidth={2.6} />{label[1]}</p> : null}
      {b.img ? <div className="p-1 pb-0"><img src={b.img} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover rounded-lg bg-black/5" /></div> : null}
      {b.media ? <Media m={m} /> : null}
      <div className="px-3 pt-2 pb-1.5">
        {b.gone ? <p className="italic text-gray-600">This message was deleted</p> : tpl ? <p className="leading-[1.42] whitespace-pre-wrap break-words"><Filled body={b.body} vals={{ ...b.sample, ...b.v }} lang={b.lang} /></p> : b.t ? <p className="leading-[1.42] whitespace-pre-wrap break-words"><WaText text={b.t} /></p> : null}
        <p className="flex justify-end items-center gap-1 text-[11.5px] text-gray-500 mt-0.5">{b.edited ? 'Edited · ' : ''}{clockOf(m.at)}{mine ? <Ticks st={m.status} /> : null}</p>
        {m.status === -1 ? <p className="mt-0.5 mb-0.5 text-[13px] font-semibold text-red-700">{whyMissed(m.code)}.</p> : null}
      </div>
      {btns.map((x) => <LinkRow key={x.l} b={x} />)}
    </div></div>
  );
}

/** Photos open by themselves; a video, a voice note or a file opens on a tap. */
const links = new Map();
const NICE = { video: [Video, 'Video'], audio: [Mic, 'Voice message'], voice: [Mic, 'Voice message'], document: [FileText, 'File'] };
function Media({ m }) {
  const { slug, pin } = useWa(); const photo = ['image', 'sticker'].includes(m.kind); const { mime = '', name = '' } = m.body.media;
  const [url, setUrl] = useState(() => { const l = links.get(m.id); return l && l.until > Date.now() ? l.url : ''; }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const get = useCallback(async () => {
    setBusy(true); setErr('');
    try { const r = await waDo(slug, pin, 'media', { message_id: m.id }); links.set(m.id, { url: r.url, until: Date.now() + 45 * 60000 }); setUrl(r.url); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [slug, pin, m.id]);
  const auto = useRef(photo && !url);
  useEffect(() => { if (auto.current) { auto.current = false; get(); } }, [get]);
  const [Icon, word] = NICE[m.kind] || NICE.document; const box = 'm-1 mb-0 rounded-lg bg-black/5';
  if (err) return <p className={cx(box, 'px-3 py-3 text-[13.5px] text-gray-700')}>{err}</p>;
  if (photo) return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="block p-1 pb-0"><img src={url} alt="Photo in this chat" className={cx('rounded-lg max-w-full max-h-[320px]', m.kind === 'sticker' && 'w-32')} /></a> : <div className={cx(box, 'w-56 h-40 grid place-items-center text-[13px] text-gray-500')}>Opening photo…</div>;
  if (!url) return <button type="button" disabled={busy} onClick={get} className={cx(box, 'min-w-[220px] px-3 min-h-[52px] flex items-center gap-2.5 text-left')}><Icon size={20} className="shrink-0 text-gray-600" /><span className="min-w-0"><b className="block text-[14px] truncate">{name || word}</b><span className="block text-[13px] text-gray-600">{busy ? 'Opening…' : 'Tap to open'}</span></span></button>;
  if (/^audio\//.test(mime)) return <audio controls src={url} className="m-1.5 mb-0 w-[250px] max-w-full" />;
  if (/^video\//.test(mime)) return <video controls playsInline src={url} className="m-1 mb-0 rounded-lg max-h-[320px] max-w-[calc(100%-8px)]" />;
  return <a href={url} target="_blank" rel="noopener noreferrer" className={cx(box, 'px-3 min-h-[52px] flex items-center gap-2.5 font-bold text-[#027eb5] break-all')}><FileText size={20} className="shrink-0" />{name || 'Open the file'}</a>;
}

const OFFERS = { yes: ['green', 'Said yes to offers'], no: ['gray', 'Did not ask for offers'], stop: ['amber', 'Stopped offers'] };
function Person({ chat, free, onNew }) {
  const { now } = useWa(); const orders = chat.orders || []; const good = orders.filter((o) => orderStand(o) !== 'cancelled'); const last = orders.find((o) => o.destination);
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3"><Face name={chatName(chat)} s={52} /><div className="min-w-0"><p className="text-[16px] font-extrabold leading-tight break-words">{chatName(chat)}</p><p className="text-[13.5px] text-gray-600 break-words">{last?.destination || phoneText(chat.phone)}</p></div></div>
      {chat.offers || chat.not_on_wa ? <p className="flex flex-wrap gap-1.5">{chat.offers ? <Chip tone={OFFERS[chat.offers][0]}>{OFFERS[chat.offers][1]}</Chip> : null}{chat.not_on_wa ? <Chip tone="red">Not on WhatsApp</Chip> : null}</p> : null}
      <div className="grid grid-cols-2 gap-3">{[['Orders', orders.length >= 20 ? '20+' : orders.length], ['Spent', inr(good.reduce((n, o) => n + (Number(o.total) || 0), 0))]].map(([l, v]) => <div key={l} className="rounded-xl bg-gray-100 px-3.5 py-3"><p className="text-[13px] text-gray-600">{l}</p><p className="text-[19px] font-extrabold tabular-nums">{v}</p></div>)}</div>
      <div><p className="text-[14.5px] font-extrabold">Orders</p>{orders.length ? <ul className="mt-1 divide-y divide-gray-100">{orders.map((o) => <li key={o.id} className="py-3"><p className="text-[14px] font-semibold leading-snug">{orderItemsText(o)}</p><p className="text-[13px] text-gray-600 mt-0.5">{orderNo(o)} · {inr(o.total)} · {dayWord(o.created_at, now)}</p><p className="mt-1.5 flex flex-wrap gap-1.5"><StandChip o={o} /><PaidChip o={o} /></p></li>)}</ul> : <p className="text-[14px] text-gray-600 mt-1">No orders yet. Send a product to start one.</p>}</div>
      {free && chat.phone ? <Btn kind="soft" className="w-full" icon={Plus} onClick={onNew}>New order for {nick(chat)}</Btn> : null}
      {!free ? <p className="flex gap-2 text-[13.5px] text-gray-600"><MessageCircle size={16} className="shrink-0 mt-0.5" />A new order can be made here after the customer writes to you.</p> : null}
    </div>
  );
}
const PaidChip = ({ o }) => (isPaid(o) ? <Chip tone="green">Paid</Chip> : Number(o.advance_paid) > 0 ? <Chip>{inr(dueOf(o))} left to pay</Chip> : <Chip>{String(o.payment_method || 'cod').toLowerCase() === 'cod' ? 'Cash on delivery' : 'Not paid'}</Chip>);
