import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, CreditCard, MessageCircle, Plus, Send, Users, X, Zap } from 'lucide-react';
import { waCampaign, waCampaignStop, waCampaigns, waDo, waGroups, waTemplates } from '../../../utils/waService';
import { canGet, dayOf, fullTime, groupWords, hourNow, longDay, momentOf, monthWord, splitDays } from '../../../utils/waView';
import { LANGS, OWN_BLANKS, blanksIn, inr, valueOf, whyMissed } from '../../../../shared/wa-text.mjs';
import { Bar, Btn, Card, Chip, Dot, Face, Filled, Head, Label, Loading, Oops, Preview, cols, cx, example, inputCls, pickCls, usePoll, useWa } from './waUi';
import { CardSheet } from './WaConnect';

/** Campaigns: the list, one campaign's result, and the four steps that send one. */
const DAY = 86400000;
const isLive = (k, now) => k.status === 'done' && now - new Date(k.start_at) < DAY;
const ENDED = { shop: 'You stopped it', disconnected: 'Stopped: the number was disconnected', plan: 'Stopped: the plan ended', card: 'Stopped: Meta could not take the money from your card', template: 'Stopped: Meta paused the template', token: 'Stopped: the connection with Meta ended' };
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');

function State({ k, now }) {
  if (k.status === 'planned') return <Chip tone="blue" icon={Clock}>Planned</Chip>;
  if (k.status === 'sending') return <Chip tone="amber" icon={Send}>Sending {num(k.sent)} of {num(k.people)}</Chip>;
  if (k.status === 'stopped') return <Chip tone="gray" icon={X}>Stopped</Chip>;
  return isLive(k, now) ? <Chip tone="teal" icon={Zap}>Live now</Chip> : null;
}

export default function WaCampaigns({ x }) {
  const { slug, pin, phone, state, now } = useWa();
  const [list, setList] = useState(null); const [err, setErr] = useState('');
  const [wiz, setWiz] = useState(x?.wiz || null); const [open, setOpen] = useState(null);
  const load = useCallback(() => waCampaigns(slug, pin).then((l) => { setList(l); setErr(''); }, (e) => setErr(e.message)), [slug, pin]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 10000, !wiz && !open);
  const back = useCallback(() => { setOpen(null); load(); }, [load]);
  const price = (Number(state.price_paise) || 109) / 100;
  if (wiz) return <Wizard first={wiz} price={price} onClose={() => { setWiz(null); load(); }} onSent={(id) => { setWiz(null); setOpen(id); load(); }} />;
  if (open) return <Result id={open} first={(list || []).find((k) => k.id === open)} price={price} onBack={back} onMore={(w) => { setOpen(null); setWiz(w); }} />;
  if (!list) return err ? <Oops text={err} onRetry={load} /> : <Loading />;
  const month = dayOf(now).slice(0, 7); const done = list.filter((k) => k.status !== 'planned' && dayOf(k.start_at).slice(0, 7) === month);
  const sum = (f) => done.reduce((a, k) => a + (Number(k[f]) || 0), 0);
  return (
    <div className="space-y-4">
      <Head title="Campaigns" sub="One message to many customers, sent from your number"><Btn icon={Plus} onClick={() => setWiz({})}>New campaign</Btn></Head>
      <Card className="p-5"><h3 className="text-[15.5px] font-extrabold">{monthWord(now)} so far</h3><div className="mt-3 grid gap-4" style={cols(phone ? 'repeat(2,minmax(0,1fr))' : 'repeat(4,minmax(0,1fr))')}>{[['Delivered', num(sum('delivered'))], ['Orders', num(sum('orders'))], ['Sales', inr(sum('sales'))], ['Paid to Meta, about', inr(sum('delivered') * price)]].map(([l, v]) => <div key={l}><p className="text-[24px] font-extrabold tabular-nums">{v}</p><p className="text-[13.5px] text-gray-600">{l}</p></div>)}</div></Card>
      {list.length ? <div className="space-y-3">{list.map((k) => (
        <button key={k.id} type="button" onClick={() => setOpen(k.id)} className="w-full text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex gap-4 items-center hover:border-gray-300">
          {k.tpl?.img ? <img src={k.tpl.img} alt="" loading="lazy" className="w-16 h-16 rounded-xl object-cover shrink-0" /> : null}
          <div className="flex-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-[15.5px] font-extrabold break-words">{k.name}</p><State k={k} now={now} /></div>
            <p className="text-[13.5px] text-gray-600 mt-0.5">{k.group} · {fullTime(k.start_at, now)}</p>
            {k.status === 'planned' ? <p className="text-[14px] mt-1.5 font-semibold">{num(k.people)} people will get it</p> : <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[14px] text-gray-700"><span><b className="text-gray-900">{num(k.read)}</b> of {num(k.sent)} read</span><span><b className="text-gray-900">{num(k.orders)}</b> orders</span><span><b className="text-gray-900">{inr(k.sales)}</b> sales</span></div>}</div>
          <ChevronRight size={18} className="text-gray-400 shrink-0" /></button>))}</div>
        : <Card className="p-10 text-center"><p className="font-bold">No campaigns yet</p><p className="text-[14px] text-gray-600 mt-1">Send your first offer to the customers who said yes to offers at checkout.</p></Card>}
    </div>
  );
}

function Result({ id, first, price, onBack, onMore }) {
  const { slug, pin, W, phone, now, state, toast } = useWa(); const wide = W > 820;
  const [k, setK] = useState(first || null); const [err, setErr] = useState(''); const [sure, setSure] = useState(false); const [all, setAll] = useState(false);
  const load = useCallback(() => waCampaign(slug, pin, id).then((r) => { if (r.missing) onBack(); else { setK(r); setErr(''); } }, (e) => setErr(e.message)), [slug, pin, id, onBack]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, k?.status === 'sending' || (k && isLive(k, now)) ? 5000 : 30000);
  async function stop() {
    if (!sure) { setSure(true); return; }
    try { await waCampaignStop(slug, pin, id); toast('Campaign stopped'); if (k.status === 'planned') onBack(); else { setSure(false); load(); } } catch (e) { setErr(e.message); }
  }
  if (!k) return err ? <Oops text={err} onRetry={load} /> : <Loading />;
  const left = Math.max(0, k.opened - k.orders); const who = k.who || []; const failed = (k.missed || []).reduce((n, m) => n + m.n, 0);
  const rows = [['Sent', k.sent], ['Delivered', k.delivered], ['Read', k.read], ['Opened your shop', k.opened], ['Ordered', k.orders]];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><button type="button" aria-label="Back to campaigns" onClick={onBack} className="w-11 h-11 rounded-xl grid place-items-center hover:bg-gray-200/60 shrink-0"><ChevronLeft size={20} /></button><div className="flex-1 min-w-0"><h2 className="text-[18px] font-extrabold leading-tight break-words">{k.name}</h2><p className="text-[13.5px] text-gray-600">{k.group} · {fullTime(k.start_at, now)}</p></div><State k={k} now={now} /></div>
      {err ? <p role="alert" className="rounded-2xl bg-red-50 text-red-800 p-4 text-[14px] font-semibold">{err}</p> : null}
      {k.status === 'planned' ? <Card className="p-5"><p className="text-[16px] font-bold">Planned for {fullTime(k.start_at, now)}</p><p className="text-[14.5px] text-gray-600 mt-1">{num(k.people)} people will get it. You can stop it until then.</p><div className="mt-4"><Btn kind={sure ? 'red' : 'line'} onClick={stop}>{sure ? 'Yes, stop it' : 'Stop this campaign'}</Btn></div></Card> : null}
      <div className="grid gap-5 items-start" style={cols(wide ? 'minmax(0,1fr) 320px' : 'minmax(0,1fr)')}>
        {k.status === 'planned' ? <div className="max-w-[360px]"><Preview t={k.tpl} vals={k.vals} /></div> : <><div className="space-y-4">
          <Card className="p-5"><div className="flex flex-wrap gap-x-10 gap-y-3"><div><p className="text-[14px] text-gray-600">Sales from this campaign</p><p className="text-[36px] font-extrabold leading-tight tabular-nums">{inr(k.sales)}</p></div><div><p className="text-[14px] text-gray-600">Paid to Meta, about</p><p className="text-[36px] font-extrabold leading-tight tabular-nums text-gray-500">{inr(k.delivered * price)}</p></div></div>
            <div className="mt-5 space-y-3">{rows.map(([l, v], i) => <div key={l} className="grid items-center gap-3" style={cols(`${phone ? '112px' : '140px'} minmax(0,1fr) 48px`)}><span className="text-[14px] font-semibold text-gray-700">{l}</span><Bar v={v} max={Math.max(1, k.people)} h={22} c={i === 4 ? '#f59e0b' : 'var(--ac)'} /><span className="text-[15px] font-extrabold tabular-nums text-right">{num(v)}</span></div>)}</div>
            {k.status === 'sending' && k.waiting > 0 ? <div className="mt-4 rounded-xl bg-sky-50 text-sky-900 px-3.5 py-3 text-[14px] flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[200px]">{num(k.waiting)} more people get it next. Offers go out between 9 am and 9 pm, up to {num(state.account?.limit || 250)} new chats in 24 hours.</p><Btn size="sm" kind={sure ? 'red' : 'line'} onClick={stop}>{sure ? 'Yes, stop it' : 'Stop the rest'}</Btn></div> : null}
            {k.status === 'stopped' ? <p className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-3.5 py-3 text-[14px]">{ENDED[k.stop_reason] || 'It was stopped'}. {num(k.left)} people did not get it.</p> : null}</Card>
          {left > 0 && k.status === 'done' ? <Card className="p-5 flex flex-wrap items-center gap-4"><div className="flex-1 min-w-[220px]"><p className="text-[15.5px] font-extrabold">{num(left)} {left === 1 ? 'person' : 'people'} opened your shop but did not order</p><p className="text-[14px] text-gray-600 mt-0.5">A second message to only them costs about {inr(Math.max(1, left * price))}.</p></div><Btn icon={Send} onClick={() => onMore({ step: 1, custom: { key: `opened:${k.id}`, name: `Opened “${k.name}” but did not order`.slice(0, 80), total: left, no: 0, stop: 0, off: 0 } })}>Message them</Btn></Card> : null}
          <Card><h3 className="px-5 pt-4 text-[15.5px] font-extrabold">Orders from this campaign</h3>{who.length ? <ul className="mt-2 divide-y divide-gray-100">{(all ? who : who.slice(0, 5)).map((o) => <li key={o.id} className="px-5 py-3 flex items-center gap-3"><Face name={o.name} s={38} /><div className="flex-1 min-w-0"><p className="text-[14.5px] font-bold truncate">{o.name || 'Customer'}</p><p className="text-[13.5px] text-gray-600 truncate">{o.item || 'Order'}{o.more > 0 ? ` + ${o.more} more` : ''}</p></div><b className="tabular-nums">{inr(o.total)}</b></li>)}</ul> : <p className="px-5 pt-1 pb-5 text-[14px] text-gray-600">No orders yet. They show here as soon as they come in.</p>}
            {who.length > 5 && !all ? <button type="button" onClick={() => setAll(true)} className="w-full h-12 border-t border-gray-100 text-[14px] font-bold text-[var(--bt)]">See all {who.length}</button> : null}</Card>
        </div><div className="space-y-4">
          <Preview t={k.tpl} vals={k.vals} />
          {failed > 0 ? <Card className="p-4"><h3 className="text-[15px] font-extrabold">{num(failed)} did not get it</h3><ul className="mt-2 space-y-2">{k.missed.map((m) => <li key={m.code} className="flex gap-3 text-[14px] text-gray-700"><b className="min-w-6 text-right tabular-nums text-gray-900">{m.n}</b>{whyMissed(m.code)}</li>)}</ul><p className="mt-3 text-[13.5px] text-gray-600">You do not pay for these.</p></Card> : null}
        </div></>}
      </div>
    </div>
  );
}

const STEPS = ['Who', 'Message', 'When', 'Check'];
function Wizard({ first, price, onClose, onSent }) {
  const { slug, pin, state, config, W, phone, go, now, refresh, toast } = useWa(); const wide = W > 820; const cats = config.categories;
  const asleep = hourNow(now) < 9 || hourNow(now) >= 21;
  const [groups, setGroups] = useState(null); const [ready, setReady] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [card, setCard] = useState(false);
  const [w, setW] = useState(() => ({ step: 0, group: null, custom: null, tpl: null, vals: {}, when: asleep ? 'later' : 'now', date: dayOf(hourNow(now) >= 21 ? now + DAY : asleep ? now : now + DAY), time: '11:00', ...first }));
  const set = (x) => { setErr(''); setW((s) => ({ ...s, ...x })); };
  const load = useCallback(() => { Promise.all([waGroups(slug, pin), waTemplates(slug, pin)]).then(([g, t]) => { setErr(''); setGroups(g || []); setReady(t.filter((x) => x.status === 'approved' && x.kind === 'marketing')); }, (e) => setErr(e.message)); }, [slug, pin]);
  useEffect(() => { load(); }, [load]);
  const g = useMemo(() => w.custom || (groups || []).filter((x) => x.key === w.group).map((x) => ({ ...x, ...groupWords(x.key, cats) }))[0] || null, [w.custom, w.group, groups, cats]);
  const t = (ready || []).find((x) => x.id === w.tpl) || null;
  const n = g ? canGet(g) : 0; const limit = Number(state.account?.limit) || 250; const nowOut = w.when === 'now';
  const { today, later } = splitDays(n, nowOut ? limit - (Number(state.used) || 0) : limit, limit);
  const extra = t ? blanksIn(t.body).filter((b) => !OWN_BLANKS.includes(b)) : []; const val = (b) => w.vals[b] ?? t?.sample?.[b] ?? valueOf(b);
  const at = momentOf(w.date, w.time); const badTime = !nowOut && (Number.isNaN(at.getTime()) || at < now ? 'This time has passed. Choose a later time.' : w.time < '09:00' || w.time > '21:00' ? 'Choose a time between 9 am and 9 pm.' : '');
  const noCard = state.account?.card !== 'added';
  const okStep = [Boolean(g) && n > 0, Boolean(t) && extra.every((b) => val(b).trim()), !badTime, !noCard && n > 0 && !badTime && !busy][w.step];
  async function send() {
    setBusy(true); setErr('');
    try {
      const r = await waDo(slug, pin, 'campaign', { name: w.name || t.name, group: g.key, group_name: g.name, template_id: t.id, vals: Object.fromEntries(extra.map((b) => [b, val(b)])), start: nowOut ? null : at.toISOString() });
      toast(nowOut ? 'Campaign is going out' : 'Campaign is planned'); refresh(); onSent(r.id);
    } catch (e) { setErr(e.message); setBusy(false); if (e.reason === 'card') { await refresh(); } }
  }
  const row = (l, v, soft) => <div key={l} className="flex gap-4 py-2.5 text-[14.5px]"><span className={cx('flex-1', soft ? 'text-gray-600' : 'font-semibold')}>{l}</span><b className="tabular-nums text-right">{v}</b></div>;
  const body = [
    () => <div className="space-y-2.5">
      {w.custom ? <button type="button" aria-pressed="true" className={pickCls(true)}><Users size={18} /><span className="flex-1 font-bold text-[15px]">{w.custom.name}</span><b>{w.custom.total}</b></button> : null}
      {!groups && !err ? <Loading text="Counting your customers…" /> : null}
      {(groups || []).filter((x) => x.total > 0 || x.key === 'all').map((x) => { const on = !w.custom && w.group === x.key; const words = groupWords(x.key, cats); return <button key={x.key} type="button" aria-pressed={on} onClick={() => set({ group: x.key, custom: null })} className={pickCls(on)}><Dot on={on} /><span className="flex-1 min-w-0"><span className="block text-[15px] font-bold">{words.name}</span><span className="block text-[13.5px] text-gray-600">{words.sub}</span></span><span className="text-right"><b className="block text-[17px] tabular-nums">{num(canGet(x))}</b><span className="block text-[13px] text-gray-500">of {num(x.total)}</span></span></button>; })}
      {groups ? <p className="text-[13.5px] text-gray-600 pt-1">Only customers who ticked “Send me offers” at checkout can get a campaign.</p> : null}</div>,
    () => <div className="space-y-4"><div className="space-y-2.5">{(ready || []).map((x) => <button key={x.id} type="button" aria-pressed={w.tpl === x.id} onClick={() => set({ tpl: x.id, vals: {} })} className={pickCls(w.tpl === x.id)}>{x.img ? <img src={x.img} alt="" loading="lazy" className="w-14 h-14 rounded-xl object-cover shrink-0" /> : <span className="w-14 h-14 rounded-xl bg-gray-100 grid place-items-center shrink-0"><MessageCircle size={18} /></span>}<span className="flex-1 min-w-0"><span className="block text-[15px] font-bold">{x.name} <span className="font-medium text-gray-500">· {LANGS[x.lang]}</span></span><span className="block text-[13.5px] text-gray-600 line-clamp-2"><Filled body={x.body} vals={example(x.sample)} lang={x.lang} /></span></span></button>)}
      {ready && !ready.length ? <Card className="p-6 text-center"><p className="font-bold">No approved offer yet</p><p className="text-[14px] text-gray-600 mt-1">Write one, and send the campaign after Meta approves it. That usually takes minutes.</p></Card> : null}</div>
      <Btn kind="soft" size="sm" icon={Plus} onClick={() => go('templates', { draft: true })}>Write a new template</Btn>
      {extra.length ? <div className="rounded-2xl border border-gray-200 p-4 bg-white"><p className="text-[14.5px] font-extrabold">Fill the blanks</p><div className="mt-3 grid gap-3" style={cols(phone ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))')}>{extra.map((b) => { const id = `wa-f-${b.replace(/\s/g, '-')}`; return <div key={b}><Label htmlFor={id}>{b}</Label><input id={id} value={val(b)} maxLength={120} onChange={(e) => set({ vals: { ...w.vals, [b]: e.target.value } })} className={inputCls} /></div>; })}</div></div> : null}</div>,
    () => <div className="space-y-2.5">{[['now', 'Send now', asleep ? 'Offers go out only between 9 am and 9 pm' : longDay(now)], ['later', 'Send later', 'Choose the day and time']].map(([k, l, d]) => { const Icon = k === 'now' ? Send : Clock; return <button key={k} type="button" aria-pressed={w.when === k} disabled={k === 'now' && asleep} onClick={() => set({ when: k })} className={cx(pickCls(w.when === k), 'disabled:opacity-50')}><Icon size={18} /><span><span className="block text-[15px] font-bold">{l}</span><span className="block text-[13.5px] text-gray-600">{d}</span></span></button>; })}
      {w.when === 'later' ? <div className="grid grid-cols-2 gap-3 pt-2"><div><Label htmlFor="wa-w-date">Day</Label><input id="wa-w-date" type="date" min={dayOf(now)} max={dayOf(now + 89 * DAY)} value={w.date} onChange={(e) => e.target.value && set({ date: e.target.value })} className={inputCls} /></div><div><Label htmlFor="wa-w-time">Time</Label><input id="wa-w-time" type="time" min="09:00" max="21:00" value={w.time} onChange={(e) => e.target.value && set({ time: e.target.value })} className={inputCls} /></div></div> : null}
      {badTime ? <p role="alert" className="text-[14px] font-semibold text-red-700">{badTime}</p> : <p className="text-[14px] text-gray-600 pt-1">Offers go out only between 9 am and 9 pm.</p>}</div>,
    () => <div className="space-y-4"><div className="rounded-2xl border border-gray-200 bg-white px-4 py-1.5 divide-y divide-gray-100">
        {row(g.name, num(g.total))}{g.no ? row('Did not tick “Send me offers” at checkout', `− ${num(g.no)}`, 1) : null}{g.stop ? row('Tapped Stop offers', `− ${num(g.stop)}`, 1) : null}{g.off ? row('Number is not on WhatsApp', `− ${num(g.off)}`, 1) : null}
        <div className="flex gap-4 py-3 text-[16px]"><b className="flex-1">Will get this message</b><b className="tabular-nums">{num(n)}</b></div></div>
      {later > 0 ? <p className="rounded-2xl bg-sky-50 text-sky-900 p-4 text-[14.5px]"><b>{num(today)} go out {nowOut ? 'today' : 'on the first day'}, {num(later)} after that.</b> Meta lets you start {num(limit)} new chats in 24 hours.{limit < 2000 ? ' This rises to 2,000 once Meta verifies your business.' : ''}</p> : null}
      <div className="rounded-2xl border border-gray-200 bg-white px-4 py-1.5 divide-y divide-gray-100">{row('When', nowOut ? 'Now' : fullTime(at, now))}<div className="py-3"><b className="block text-[16px]">About {inr(Math.max(1, n * price))}</b><span className="block text-[13.5px] text-gray-600">Meta takes it from your card, only for messages that are delivered. About ₹{price.toFixed(2)} each; Meta sets the price.</span></div></div>
      {noCard ? <div className="rounded-2xl bg-amber-50 text-amber-900 p-4 flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[200px] text-[14.5px] font-semibold">{state.account?.card === 'missing' ? 'Meta could not take money from your card. Check it before you send.' : 'Add your card with Meta before you send.'}</p><Btn size="sm" icon={CreditCard} onClick={() => setCard(true)}>{state.account?.card === 'missing' ? 'Check card' : 'Add card'}</Btn></div> : null}</div>,
  ][w.step]();
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 rounded-xl grid place-items-center hover:bg-gray-200/60"><X size={20} /></button><h2 className="text-[18px] font-extrabold flex-1">New campaign</h2></div>
      <ol className="grid grid-cols-4 gap-2">{STEPS.map((l, i) => <li key={l}><button type="button" disabled={i > w.step} onClick={() => set({ step: i })} aria-current={i === w.step ? 'step' : undefined} className="w-full text-left min-h-[44px] pt-1.5"><span className="block h-1.5 rounded-full" style={{ background: i <= w.step ? 'var(--ac)' : '#d1d5db' }} /><span className={cx('block mt-1.5 text-[13.5px]', i === w.step ? 'font-extrabold text-gray-900' : 'font-semibold text-gray-500')}>{l}</span></button></li>)}</ol>
      <div className="grid gap-5 items-start" style={cols(wide && t ? 'minmax(0,1fr) 320px' : 'minmax(0,1fr)')}><div>{body}
        {t && !wide && (w.step === 1 || w.step === 3) ? <div className="mt-5"><Preview t={t} vals={w.vals} /></div> : null}
        {err ? <div role="alert" className="mt-4 rounded-2xl bg-red-50 text-red-800 p-4 text-[14px] font-semibold flex flex-wrap items-center gap-3"><span className="flex-1">{err}</span>{!groups ? <Btn size="sm" kind="line" onClick={load}>Try again</Btn> : null}</div> : null}
        <div className="flex gap-2.5 mt-5">{w.step ? <Btn kind="line" disabled={busy} onClick={() => set({ step: w.step - 1 })}>Back</Btn> : null}<Btn className="flex-1" disabled={!okStep} icon={w.step === 3 ? Send : null} onClick={() => (w.step === 3 ? send() : set({ step: w.step + 1 }))}>{w.step < 3 ? 'Next' : busy ? 'Please wait…' : nowOut ? `Send to ${num(n)} ${n === 1 ? 'person' : 'people'} now` : `Plan it for ${num(n)} ${n === 1 ? 'person' : 'people'}`}</Btn></div></div>
        {t && wide ? <Preview t={t} vals={w.vals} note={g ? 'Each customer sees their own name.' : null} /> : null}</div>
      {card ? <CardSheet onClose={() => setCard(false)} /> : null}
    </div>
  );
}
