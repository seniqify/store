import { useEffect, useState } from 'react';
import { ChevronLeft, MessageCircle, Plus, Search, Send, X } from 'lucide-react';
import { waSetQuick, waTemplates } from '../../../utils/waService';
import { dayWord } from '../../../utils/waView';
import { isSoldOut } from '../../../utils/stockCount';
import { READY_QUICK, blanksIn, canPayByLink, dueOf, firstWord, inr, orderItemsText, orderNo, productPhoto, productPrices, valueOf } from '../../../../shared/wa-text.mjs';
import { productsToday } from '../../../../shared/wa-price.mjs';
import { Btn, Filled, Label, Loading, Oops, Preview, Sheet, StandChip, cx, inputCls, nick, useWa } from './waUi';

/** The windows opened from a chat: a product, a payment link, an order's status, a quick reply, a template. */
const item = 'w-full flex items-center gap-3 p-2.5 rounded-xl text-left hover:bg-gray-50 min-h-[52px] disabled:opacity-60';

/** Send one thing and close; what went wrong stands in the window. */
function useSend(send, onClose) {
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const go = async (key, action, body, show) => {
    if (busy) return;
    setBusy(key); setErr('');
    try { await send(action, body, show); onClose(); } catch (e) { setErr(e.message); setBusy(''); }
  };
  return { busy, err: err ? <p role="alert" className="mb-3 rounded-xl bg-red-50 text-red-800 px-3.5 py-3 text-[14px] font-semibold">{err}</p> : null, go };
}
export function Find({ q, set, n }) {
  return n > 8 ? <div className="relative mb-3"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" /><input type="search" value={q} onChange={(e) => set(e.target.value)} placeholder="Search your products" aria-label="Search your products" className={cx(inputCls, '!pl-10')} /></div> : null;
}
export const Photo = ({ p }) => { const src = productPhoto(p) || p.image; return src ? <img src={src} alt="" loading="lazy" className="w-14 h-14 rounded-xl object-cover shrink-0 bg-gray-100" /> : <span aria-hidden="true" className="w-14 h-14 rounded-xl bg-gray-100 grid place-items-center text-[22px] shrink-0">{p.emoji || '🛍️'}</span>; };

export function ProductSheet({ send, onClose }) {
  const { config } = useWa(); const { busy, err, go } = useSend(send, onClose); const [q, setQ] = useState('');
  const [all] = useState(() => productsToday(config).filter((p) => !isSoldOut(p))); const list = all.filter((p) => String(p.name).toLowerCase().includes(q.trim().toLowerCase()));
  return <Sheet title="Send a product" onClose={onClose}>{err}<Find q={q} set={setQ} n={all.length} />
    <div className="space-y-1">{list.slice(0, 80).map((p) => { const x = productPrices(p); return <button key={p.id} type="button" disabled={Boolean(busy)} onClick={() => go(String(p.id), 'product', { product_id: String(p.id) })} className={item}><Photo p={p} /><span className="flex-1 min-w-0 text-[15px] font-semibold">{p.name}{x.opts.length ? <span className="block text-[13px] font-normal text-gray-600 truncate">{x.opts.map((o) => o.name).join(', ')}</span> : null}</span><b className="shrink-0">{busy === String(p.id) ? 'Sending…' : inr(x.price)}</b></button>; })}</div>
    {list.length ? null : <p className="text-[15px] text-gray-700">{all.length ? 'No product matches.' : 'Your shop has no product to sell right now.'}</p>}</Sheet>;
}

export function OrderSheet({ chat, send, onClose }) {
  const { busy, err, go } = useSend(send, onClose);
  return <Sheet title="Send order status" onClose={onClose}>{err}{chat.orders.length ? <div className="space-y-2">{chat.orders.map((o) => <button key={o.id} type="button" disabled={Boolean(busy)} onClick={() => go(o.id, 'order', { order_id: o.id })} className={cx(item, 'border border-gray-200 px-4')}><span className="flex-1 min-w-0"><b className="block text-[15px]">{orderItemsText(o)}</b><span className="text-[13.5px] text-gray-600">{orderNo(o)} · {inr(o.total)}</span></span>{busy === o.id ? <b className="text-[14px]">Sending…</b> : <StandChip o={o} />}</button>)}</div>
    : <p className="text-[15px] text-gray-700">{chat.phone ? `${nick(chat) === 'this customer' ? 'This customer' : nick(chat)} has no orders yet.` : 'WhatsApp hides this customer’s number, so PocketLink cannot find their orders. Ask them for the number.'}</p>}</Sheet>;
}

export function PaySheet({ chat, send, onClose, onSheet }) {
  const { config, now, onGoTab } = useWa(); const { busy, err, go } = useSend(send, onClose); const due = chat.orders.filter(canPayByLink); const who = nick(chat) === 'this customer' ? 'This customer' : nick(chat);
  if (!config.payments?.razorpay) return <Sheet title="Send a payment link" onClose={onClose} foot={<Btn className="flex-1" onClick={() => onGoTab('settings')}>Open Settings</Btn>}><p className="text-[15px] text-gray-700">The customer pays into your own Razorpay account. Connect Razorpay in Settings first, then come back here.</p></Sheet>;
  return <Sheet title="Send a payment link" onClose={onClose}>{err}{due.length ? <><p className="text-[14px] text-gray-700 mb-3">The amount comes from the order. After it is paid, there is nothing to collect at the door.</p><div className="space-y-2">{due.map((o) => <button key={o.id} type="button" disabled={Boolean(busy)} onClick={() => go(o.id, 'pay', { order_id: o.id })} className={cx(item, 'border border-gray-200 px-4 py-3')}><span className="flex-1 min-w-0"><b className="block text-[15px]">{orderItemsText(o)}</b><span className="text-[13.5px] text-gray-600">{orderNo(o)} · {dayWord(o.created_at, now)}</span></span><span className="text-right shrink-0"><b className="block text-[17px] tabular-nums">{inr(dueOf(o))}</b><span className="text-[13.5px] font-bold text-[var(--bt)]">{busy === o.id ? 'Making the link…' : 'Send link'}</span></span></button>)}</div></>
    : <p className="text-[15px] text-gray-700">{who} has no unpaid order. A link can be sent until the parcel leaves the shop.</p>}{chat.phone ? <Btn kind="soft" className="w-full mt-4" icon={Plus} onClick={() => onSheet('neworder')}>New order for {nick(chat)}</Btn> : null}</Sheet>;
}

export function QuickSheet({ send, onClose }) {
  const { slug, pin, state, refresh } = useWa(); const { busy, err, go } = useSend(send, onClose); const [list, setList] = useState(state.quick?.length ? state.quick : [...READY_QUICK]); const [t, setT] = useState(''); const [bad, setBad] = useState('');
  async function save(next) { const before = list; setList(next); setBad(''); try { await waSetQuick(slug, pin, next); refresh(); return true; } catch (e) { setList(before); setBad(e.message); return false; } }
  async function add(e) { e.preventDefault(); const v = t.trim(); if (v && await save([...list.filter((x) => x !== v), v])) setT(''); }
  return <Sheet title="Quick reply" onClose={onClose}>{err}<ul className="space-y-2">{list.map((q) => <li key={q} className="flex gap-1.5"><button type="button" disabled={Boolean(busy)} onClick={() => go(q, 'text', { text: q }, { t: q })} className="flex-1 min-w-0 px-4 py-2.5 rounded-xl text-left hover:bg-gray-50 min-h-[52px] border border-gray-200 text-[15px] break-words">{q}</button>{list.length > 1 ? <button type="button" aria-label={`Remove: ${q}`} onClick={() => save(list.filter((x) => x !== q))} className="w-11 grid place-items-center rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X size={16} /></button> : null}</li>)}</ul>
    {list.length < 30 ? <form className="mt-5" onSubmit={add}><Label htmlFor="wa-q-new">Add your own</Label><div className="flex gap-2"><input id="wa-q-new" value={t} maxLength={500} onChange={(e) => setT(e.target.value)} placeholder="We are closed on Sunday." className={inputCls} /><Btn type="submit" kind="line" disabled={!t.trim()}>Save</Btn></div></form> : null}
    {bad ? <p role="alert" className="mt-2 text-[14px] font-semibold text-red-700">{bad}</p> : null}</Sheet>;
}

export function TemplateSheet({ chat, send, onClose }) {
  const { slug, pin, go: open, W } = useWa(); const { busy, err, go } = useSend(send, onClose);
  const [list, setList] = useState(null); const [bad, setBad] = useState(''); const [t, setT] = useState(null); const [vals, setVals] = useState({});
  useEffect(() => { let on = true; waTemplates(slug, pin).then((l) => on && setList(l.filter((x) => x.status === 'approved')), (e) => on && setBad(e.message)); return () => { on = false; }; }, [slug, pin]);
  const last = chat.orders[0]; const mine = { 'Customer name': firstWord(chat.name), ...(last ? { 'Order number': orderNo(last) } : {}) };
  if (t) {
    const asks = blanksIn(t.body).filter((b) => b !== 'Customer name'); const val = (b) => vals[b] ?? mine[b] ?? (b === 'Order number' ? '' : t.sample?.[b] ?? valueOf(b)); const all = Object.fromEntries(asks.map((b) => [b, val(b)])); const ok = asks.every((b) => val(b).trim());
    return <Sheet title={t.name} onClose={onClose} foot={<><Btn kind="line" icon={ChevronLeft} disabled={Boolean(busy)} onClick={() => setT(null)}>Back</Btn><Btn className="flex-1" icon={Send} disabled={!ok || Boolean(busy)} onClick={() => go(t.id, 'template', { template_id: t.id, vals: all })}>{busy ? 'Sending…' : `Send to ${nick(chat)}`}</Btn></>}>{err}
      {asks.length ? <div className="mb-4 grid gap-3" style={{ gridTemplateColumns: W > 640 ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)' }}>{asks.map((b) => { const id = `wa-s-${b.replace(/\s/g, '-')}`; return <div key={b}><Label htmlFor={id}>{b}</Label><input id={id} value={val(b)} maxLength={120} onChange={(e) => setVals({ ...vals, [b]: e.target.value })} className={inputCls} /></div>; })}</div> : null}
      <Preview t={t} vals={{ ...mine, ...all }} note="Meta takes a small amount from your card for this message." /></Sheet>;
  }
  return <Sheet title="Send a template" onClose={onClose}>{bad ? <Oops text={bad} /> : !list ? <Loading /> : null}<div className="space-y-2">{(list || []).map((x) => { const no = x.kind === 'marketing' && chat.offers === 'stop'; return <button key={x.id} type="button" disabled={no} onClick={() => { setVals({}); setT(x); }} className={cx(item, 'border border-gray-200')}><span className="w-14 h-14 rounded-xl bg-gray-100 grid place-items-center overflow-hidden shrink-0">{x.img ? <img src={x.img} alt="" loading="lazy" className="w-full h-full object-cover" /> : <MessageCircle size={18} />}</span><span className="flex-1 min-w-0"><b className="block text-[15px]">{x.name}</b><span className="block text-[13.5px] text-gray-600 line-clamp-2">{no ? 'This customer stopped offers.' : <Filled body={x.body} vals={{ ...x.sample, ...mine }} lang={x.lang} />}</span></span></button>; })}</div>
    {list && !list.length ? <div className="text-[15px] text-gray-700"><p>You have no approved template yet. Meta checks each one, usually within minutes.</p><Btn className="mt-4" icon={Plus} onClick={() => open('templates', { draft: true })}>Write a template</Btn></div> : null}</Sheet>;
}
