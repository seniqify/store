import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, Clock, ExternalLink, Pencil, Phone, Plus, Reply, Send, Trash2, X } from 'lucide-react';
import { waDo, waTemplates } from '../../../utils/waService';
import { dayWord } from '../../../utils/waView';
import { BLANKS, BTNS, IDEAS, LANGS, btnText, checkDraft, productPhoto } from '../../../../shared/wa-text.mjs';
import { Btn, Card, Chip, Filled, Head, Label, Loading, Oops, Preview, Sheet, cols, cx, example, inputCls, usePoll, useWa } from './waUi';

/** Templates: the list, and the screen where a shop writes one. */
const STATE = { approved: ['green', Check, 'Approved'], waiting: ['amber', Clock, 'Waiting for Meta'], rejected: ['red', X, 'Not approved'], paused: ['red', X, 'Paused by Meta'], off: ['gray', X, 'Deleted at Meta'] };
const KIND = { marketing: 'Offer', update: 'Order update' };
const BAD = ['rejected', 'paused', 'off'];
const newDraft = (x = {}) => ({ id: null, name: '', kind: 'marketing', lang: 'en', img: null, product_id: null, btns: ['shop', 'stop'], body: '', sample: {}, idea: null, ...x });

export default function WaTemplates({ x }) {
  const { slug, pin, phone, now, newCampaign, refresh } = useWa();
  const [list, setList] = useState(null); const [err, setErr] = useState('');
  const [filter, setFilter] = useState(x?.filter || 'all'); const [draft, setDraft] = useState(x?.draft ? newDraft() : null); const [open, setOpen] = useState(null);
  const load = useCallback(() => waTemplates(slug, pin).then((l) => { setList(l); setErr(''); }, (e) => setErr(e.message)), [slug, pin]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 15000, !draft);
  const waiting = (list || []).some((t) => t.status === 'waiting');
  // Meta does not always tell us at once: ask it while the shop waits here.
  usePoll(() => waDo(slug, pin, 'refresh').then(load, () => {}), 60000, waiting && !draft);

  if (draft) return <Builder first={draft} onBack={() => setDraft(null)} onSent={() => { setDraft(null); setFilter('all'); load(); refresh(); }} />;
  if (!list) return err ? <Oops text={err} onRetry={load} /> : <Loading />;
  const n = (k) => list.filter((t) => (k === 'rejected' ? BAD.includes(t.status) : t.status === k)).length;
  const shown = list.filter((t) => filter === 'all' || (filter === 'rejected' ? BAD.includes(t.status) : t.status === filter));
  return (
    <div className="space-y-4">
      <Head title="Templates" sub="Messages Meta has to approve before you can start a chat with them"><Btn icon={Plus} onClick={() => setDraft(newDraft())}>New template</Btn></Head>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">{[['all', `All ${list.length}`], ['approved', `Approved ${n('approved')}`], ['waiting', `Waiting ${n('waiting')}`], ['rejected', `Not approved ${n('rejected')}`]].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={cx('h-11 px-4 rounded-full text-[14px] font-bold shrink-0 border', filter === k ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-300 text-gray-700')}>{l}</button>)}</div>
      {shown.length ? <div className="grid gap-4" style={cols(`repeat(auto-fill,minmax(${phone ? 280 : 290}px,1fr))`)}>{shown.map((t) => { const [tone, Icon, label] = STATE[t.status] || STATE.waiting; return (
        <Card key={t.id} className="overflow-hidden flex flex-col">
          {t.img ? <img src={t.img} alt="" loading="lazy" className="w-full h-28 object-cover" /> : null}
          <div className="p-4 flex-1 flex flex-col"><div className="flex items-start gap-2"><h3 className="flex-1 min-w-0 text-[15.5px] font-extrabold leading-snug break-words">{t.name}</h3><Chip tone={tone} icon={Icon}>{label}</Chip></div>
            <p className="mt-0.5 text-[13px] text-gray-500">{KIND[t.kind]} · {LANGS[t.lang]} · {dayWord(t.edited_at, now)}</p>
            <p className="mt-2.5 text-[14px] text-gray-700 leading-snug line-clamp-3"><Filled body={t.body} vals={example(t.sample)} lang={t.lang} /></p>
            {t.reason && BAD.includes(t.status) ? <p className="mt-3 rounded-xl bg-red-50 text-red-800 px-3 py-2.5 text-[13.5px]"><b>Why:</b> {t.reason}</p> : null}
            <div className="mt-auto pt-4 flex gap-2">{t.status === 'approved' && t.kind === 'marketing' ? <Btn size="sm" className="flex-1" icon={Send} onClick={() => newCampaign({ tpl: t.id })}>Send campaign</Btn> : BAD.includes(t.status) ? <Btn size="sm" className="flex-1" icon={Pencil} onClick={() => setDraft(newDraft(t))}>Fix and send again</Btn> : <p className="flex-1 self-center text-[13px] text-gray-500">{t.status === 'waiting' ? 'Usually minutes, up to 24 hours' : 'Send it from a chat'}</p>}
              <button type="button" aria-label={`See or change ${t.name}`} onClick={() => setOpen(t)} className="w-11 min-h-[40px] rounded-xl border border-gray-300 grid place-items-center text-gray-600 hover:bg-gray-50"><Pencil size={15} /></button></div></div>
        </Card>); })}</div>
        : <Card className="p-10 text-center"><p className="font-bold">{list.length ? 'Nothing here' : 'No templates yet'}</p><p className="text-[14px] text-gray-600 mt-1">{list.length ? 'No template is in this list right now.' : 'Write your first message. Ready ones are there to start from.'}</p></Card>}
      {open ? <One t={open} onClose={() => setOpen(null)} onEdit={() => { setDraft(newDraft(open)); setOpen(null); }} onGone={() => { setOpen(null); load(); refresh(); }} /> : null}
    </div>
  );
}

function One({ t, onClose, onEdit, onGone }) {
  const { slug, pin, toast } = useWa();
  const [sure, setSure] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function gone() {
    if (!sure) { setSure(true); return; }
    setBusy(true); setErr('');
    try { await waDo(slug, pin, 'delete_template', { id: t.id }); toast('Template deleted'); onGone(); } catch (e) { setErr(e.message); setBusy(false); setSure(false); }
  }
  return <Sheet title={t.name} onClose={onClose} foot={<><Btn kind="red" icon={Trash2} disabled={busy} onClick={gone}>{sure ? 'Yes, delete it' : 'Delete'}</Btn><Btn className="flex-1" icon={Pencil} disabled={t.status === 'waiting'} onClick={onEdit}>Edit</Btn></>}>
    <div className="space-y-3"><Preview t={t} /><p className="text-[14px] text-gray-700">{t.status === 'waiting' ? 'Meta is reading this one. You can edit it after the answer.' : 'An approved template can be edited once a day, up to 10 times in 30 days. After an edit, Meta checks it again.'}</p>{err ? <p role="alert" className="text-[14px] font-semibold text-red-700">{err}</p> : null}</div></Sheet>;
}

const ICON = { shop: ExternalLink, track: ExternalLink, call: Phone, stop: Reply };
function Builder({ first, onBack, onSent }) {
  const { slug, pin, config, W, phone, toast } = useWa();
  const [d, setD] = useState(first); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const area = useRef(null); const wide = W > 820;
  const issues = checkDraft(d); const stop = issues.some(([k]) => k === 'stop');
  const set = (x) => setD((s) => ({ ...s, ...x }));
  const photos = (config.products || []).map((p) => ({ id: String(p.id), name: p.name, img: productPhoto(p) })).filter((p) => p.img);
  if (d.img && !photos.some((p) => p.img === d.img)) photos.unshift({ id: d.product_id || 'old', name: 'Photo of this template', img: d.img });
  function blank(b) {
    const el = area.current; const at = el ? el.selectionStart : d.body.length; const to = el ? el.selectionEnd : at; const add = `{${b}}`;
    set({ body: d.body.slice(0, at) + add + d.body.slice(to) });
    setTimeout(() => { el?.focus(); el?.setSelectionRange(at + add.length, at + add.length); }, 30);
  }
  const idea = (i) => set({ name: i.name, kind: i.kind, img: i.img ? d.img || photos[0]?.img || null : null, product_id: i.img ? d.product_id || photos[0]?.id || null : null, btns: [...i.btns], body: i.body[d.lang], idea: i.id });
  const lang = (l) => { const i = IDEAS.find((x) => x.id === d.idea); set({ lang: l, ...(i && d.body === i.body[d.lang] ? { body: i.body[l] } : {}) }); };
  async function send() {
    setBusy(true); setErr('');
    const { id, name, kind, lang: l, body, btns, img, product_id, sample } = d;
    try { await waDo(slug, pin, 'save_template', { ...(id ? { id } : {}), name, kind, lang: l, body, btns, img, product_id, sample }); toast('Sent to Meta for approval'); onSent(); } catch (e) { setErr(e.message); setBusy(false); }
  }
  const seg = (on) => cx('min-h-[44px] px-4 rounded-xl text-[14px] font-bold border', on ? 'border-[var(--ac)] bg-[var(--tint)] text-[var(--bt)]' : 'border-gray-300 bg-white text-gray-700');
  const title = 'text-[13.5px] font-bold text-gray-800 mb-1.5';
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><button type="button" aria-label="Back to templates" onClick={onBack} className="w-11 h-11 rounded-xl grid place-items-center hover:bg-gray-200/60"><ChevronLeft size={20} /></button><h2 className="text-[18px] font-extrabold flex-1">{!d.id ? 'New template' : BAD.includes(first.status) ? 'Fix the template' : 'Edit the template'}</h2></div>
      <div className="grid gap-5 items-start" style={cols(wide ? 'minmax(0,1fr) 330px' : 'minmax(0,1fr)')}>
        <Card className="p-5 space-y-5">
          {d.id ? null : <div><p className={title}>Start from a ready message</p><div className="flex gap-2 overflow-x-auto scrollbar-hide">{IDEAS.map((i) => <button key={i.id} type="button" aria-pressed={d.idea === i.id} onClick={() => idea(i)} className={cx(seg(d.idea === i.id), 'shrink-0')}>{i.name}</button>)}</div></div>}
          <div className="grid gap-4" style={cols(phone ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))')}>
            <div><Label htmlFor="wa-t-name">Name (only you see it)</Label><input id="wa-t-name" value={d.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} placeholder="New Year sale" className={inputCls} /></div>
            <div><p className={title}>Language</p><div className="flex gap-2">{Object.entries(LANGS).map(([k, l]) => <button key={k} type="button" aria-pressed={d.lang === k} onClick={() => lang(k)} className={cx(seg(d.lang === k), 'flex-1 !px-2')}>{l}</button>)}</div></div>
          </div>
          <div><p className={title}>What is it for?</p><div className="grid grid-cols-2 gap-2">{[['marketing', 'Offer', 'Sales, new items, win back'], ['update', 'Order update', 'Only about an order they placed']].map(([k, t, x]) => <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => k !== d.kind && set(k === 'update' ? { kind: k, img: null, product_id: null, btns: ['track'] } : { kind: k, btns: ['shop', 'stop'] })} className={cx(seg(d.kind === k), 'text-left py-2.5')}><span className="block">{t}</span><span className="block text-[13px] font-medium text-gray-600">{x}</span></button>)}</div></div>
          {photos.length ? <div><p className={title}>Photo</p><div className="flex gap-2 overflow-x-auto scrollbar-hide p-1 -m-1"><button type="button" aria-pressed={!d.img} onClick={() => set({ img: null, product_id: null })} className={cx('w-[72px] h-[56px] rounded-xl border text-[13px] font-bold shrink-0', !d.img ? 'border-[var(--ac)] ring-2 ring-[var(--ac)]' : 'border-gray-300 text-gray-600')}>None</button>{photos.slice(0, 60).map((p) => <button key={p.id} type="button" aria-label={p.name} title={p.name} aria-pressed={d.img === p.img} onClick={() => set({ img: p.img, product_id: p.id === 'old' ? null : p.id })} className={cx('w-[72px] h-[56px] rounded-xl overflow-hidden shrink-0 bg-gray-100', d.img === p.img && 'ring-2 ring-offset-1 ring-[var(--ac)]')}><img src={p.img} alt="" loading="lazy" className="w-full h-full object-cover" /></button>)}</div></div> : null}
          <div><Label htmlFor="wa-t-body">Message</Label><textarea id="wa-t-body" ref={area} value={d.body} onChange={(e) => set({ body: e.target.value })} rows={6} placeholder="Hello {Customer name}, …" className={cx(inputCls, 'py-3 leading-relaxed resize-y')} />
            <p className="mt-2 text-[13.5px] text-gray-600">Tap to add a blank. PocketLink fills it in for each customer.</p>
            <div className="mt-2 flex flex-wrap gap-2">{Object.keys(BLANKS).map((b) => <button key={b} type="button" onClick={() => blank(b)} className="h-10 px-3 rounded-lg bg-gray-100 text-gray-800 text-[13.5px] font-semibold hover:bg-gray-200 inline-flex items-center gap-1"><Plus size={13} />{b}</button>)}</div></div>
          <div><p className={title}>Buttons under the message</p><div className="flex flex-wrap gap-2">{BTNS.map((k) => { const on = d.btns.includes(k); const Icon = on ? Check : ICON[k]; return <button key={k} type="button" aria-pressed={on} onClick={() => set({ btns: on ? d.btns.filter((x) => x !== k) : BTNS.filter((x) => x === k || d.btns.includes(x)) })} className={cx(seg(on), 'inline-flex items-center gap-2')}><Icon size={15} />{btnText(k, 'en')}</button>; })}</div></div>
        </Card>
        <div className={cx('space-y-4', wide && 'sticky top-4')}>
          <Preview t={d} />
          <Card className="p-4"><h3 className="text-[15px] font-extrabold">Before it goes to Meta</h3>
            {issues.length ? <ul className="mt-2.5 space-y-2.5">{issues.map(([k, t]) => { const Icon = k === 'stop' ? X : AlertTriangle; return <li key={t} className="flex gap-2 text-[14px] text-gray-800"><Icon size={17} strokeWidth={2.6} className="shrink-0 mt-0.5" style={{ color: k === 'stop' ? '#b91c1c' : '#b45309' }} />{t}</li>; })}</ul> : <p className="mt-2.5 flex gap-2 text-[14px] text-emerald-800 font-semibold"><Check size={17} strokeWidth={3} className="shrink-0 mt-0.5" />Looks good. Nothing Meta usually refuses.</p>}
            {err ? <p role="alert" className="mt-3 rounded-xl bg-red-50 text-red-800 px-3 py-2.5 text-[14px] font-semibold">{err}</p> : null}
            <Btn className="w-full mt-4" icon={Send} disabled={stop || busy} onClick={send}>{busy ? 'Sending…' : 'Send to Meta for approval'}</Btn></Card>
        </div>
      </div>
    </div>
  );
}
