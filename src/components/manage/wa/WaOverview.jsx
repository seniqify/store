import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CreditCard, Megaphone, MessageCircle, RefreshCw, Smartphone } from 'lucide-react';
import { waCampaigns, waDo } from '../../../utils/waService';
import { QUALITY, dayOf, fullTime, listTime, monthWord, phoneText } from '../../../utils/waView';
import { inr } from '../../../../shared/wa-text.mjs';
import { Bar, Btn, Card, Mark, Sheet, cols, cx, useWa } from './waUi';
import { CardSheet } from './WaConnect';

/** How the number is doing, what needs the shop, and this month in four numbers. */
const DAY = 86400000;
export default function WaOverview({ onConnect }) {
  const { slug, pin, state, W, phone, name, go, newCampaign, now } = useWa();
  const [sheet, setSheet] = useState(null); const [sums, setSums] = useState(null);
  const a = state.account; const limit = Number(a.limit) || 250; const left = Math.max(0, limit - (Number(state.used) || 0));
  const load = useCallback(() => waCampaigns(slug, pin).then((l) => {
    const m = dayOf().slice(0, 7); const k = l.filter((x) => x.status !== 'planned' && dayOf(x.start_at).slice(0, 7) === m);
    const sum = (f) => k.reduce((n, x) => n + (Number(x[f]) || 0), 0);
    setSums([sum('delivered'), sum('orders'), sum('sales')]);
  }).catch(() => setSums(['–', '–', null])), [slug, pin]);
  useEffect(() => { load(); }, [load]);

  const ended = a.reason === 'token'; const soon = a.token_expires_at && new Date(a.token_expires_at) - now < 14 * DAY;
  const quietPhone = a.phone_seen_at && now - new Date(a.phone_seen_at) > 9 * DAY;
  const badAuto = (state.auto || []).filter((t) => ['rejected', 'paused', 'off'].includes(t.status)).length;
  const bringing = ['asked', 'running'].includes(a.history_state) && now - new Date(a.connected_at) < 2 * DAY;
  const todo = [
    (ended || soon) && [AlertTriangle, ended ? 'The connection with Meta ended' : 'The connection with Meta ends soon', ended ? 'Messages go from PocketLink’s number until you connect again' : `Connect again before ${fullTime(a.token_expires_at, now)}`, 'Connect again', onConnect],
    a.card !== 'added' && [CreditCard, a.card === 'missing' ? 'Meta could not take money from your card' : 'Add your card with Meta', a.card === 'missing' ? 'Campaigns wait until this is right' : 'Needed to send campaigns', a.card === 'missing' ? 'Check card' : 'Add card', () => setSheet('card')],
    state.unread > 0 && [MessageCircle, `${state.unread} ${state.unread === 1 ? 'customer is' : 'customers are'} waiting for an answer`, state.waiting_since ? `Longest wait: since ${listTime(state.waiting_since, now).replace('Yesterday', 'yesterday')}` : 'Answer within 24 hours', 'Open chats', () => go('chats')],
    state.rejected > 0 && [AlertTriangle, `${state.rejected} ${state.rejected === 1 ? 'template was' : 'templates were'} not approved`, 'It usually takes one small change', 'Fix it', () => go('templates', { filter: 'rejected' })],
    quietPhone && [Smartphone, 'Open WhatsApp on your phone', 'The link can drop when the phone is not used for 14 days', 'OK', null],
    badAuto > 0 && [AlertTriangle, `${badAuto} automatic ${badAuto === 1 ? 'message is' : 'messages are'} not approved by Meta`, 'These go from PocketLink’s number for now', 'See them', () => go('auto')],
    bringing && [RefreshCw, 'Your old chats are coming in', a.history_progress ? `${a.history_progress}% is here. Keep WhatsApp open on your phone.` : 'Keep WhatsApp open on your phone', null, null],
  ].filter(Boolean);
  const month = [['Customers you talked to', Number(state.talked) || 0], ['Offers delivered', sums ? sums[0] : '…'], ['Orders from offers', sums ? sums[1] : '…'], ['Sales from offers', sums ? (sums[2] === null ? '–' : inr(sums[2])) : '…']];
  return (
    <div className="space-y-5">
      <div className="grid gap-5" style={cols(W > 820 ? 'minmax(0,1.1fr) minmax(0,.9fr)' : 'minmax(0,1fr)')}>
        <div className="rounded-3xl text-white p-6 flex flex-col" style={{ background: 'radial-gradient(circle at 95% 0%,#1fae93 0,transparent 48%),#0a4740' }}>
          <div className="flex items-center gap-3"><Mark s={50} /><div className="flex-1 min-w-0"><p className="text-[18px] font-extrabold leading-tight truncate">{a.name || name}</p><p className="text-[14.5px] text-white/80 mt-0.5">{phoneText(a.phone)}</p></div>
            <span className={cx('rounded-full px-3 h-8 inline-flex items-center gap-1.5 text-[13px] font-bold', ended ? 'bg-amber-300 text-amber-950' : 'bg-white/15')}>{ended ? <AlertTriangle size={14} /> : <Check size={14} strokeWidth={3} />}{ended ? 'Connect again' : 'Connected'}</span></div>
          <div className="mt-6 flex flex-wrap gap-x-10 gap-y-4">{[['Message quality', QUALITY[a.quality] || 'New number'], ['Phone last used', a.phone_seen_at ? fullTime(a.phone_seen_at, now) : 'Not seen yet'], ['Card with Meta', a.card === 'added' ? 'Added' : a.card === 'missing' ? 'Not working' : 'Not added']].map(([l, v]) => <div key={l}><p className="text-[13.5px] text-white/75">{l}</p><p className="text-[16px] font-bold">{v}</p></div>)}</div>
          <div className="mt-6 pt-1 flex flex-wrap gap-2.5">
            <button type="button" onClick={() => newCampaign()} className="min-h-[46px] px-5 rounded-xl bg-white text-[#0a4740] font-extrabold text-[14.5px] inline-flex items-center gap-2 hover:bg-emerald-50"><Megaphone size={18} />New campaign</button>
            <button type="button" onClick={() => go('chats')} className="min-h-[46px] px-5 rounded-xl border border-white/40 font-bold text-[14.5px] hover:bg-white/10">Open chats</button></div>
        </div>
        <Card className="p-6 flex flex-col"><p className="text-[14px] text-gray-600">New chats you can start today</p><p className="mt-1 text-[36px] font-extrabold leading-none tabular-nums text-gray-900">{left.toLocaleString('en-IN')}<span className="text-[16px] text-gray-500 font-bold"> of {limit.toLocaleString('en-IN')}</span></p><div className="mt-4"><Bar v={left} max={limit} h={12} /></div><p className="mt-4 text-[14.5px] text-gray-700">Answers to customers who wrote to you do not count here.</p>
          <div className="mt-auto pt-4"><Btn kind="soft" onClick={() => setSheet('limit')}>{limit < 2000 ? 'How to reach 2,000 a day' : 'How this number grows'}</Btn></div></Card>
      </div>
      {todo.length ? <Card><h2 className="px-5 pt-4 pb-1 text-[16px] font-extrabold text-gray-900">Needs you</h2><ul className="divide-y divide-gray-100">{todo.map(([Icon, t, d, b, f]) => <li key={t} className="px-5 py-3.5 flex items-center gap-3.5"><span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 grid place-items-center shrink-0"><Icon size={18} /></span><div className="flex-1 min-w-0"><p className="text-[15px] font-bold leading-snug text-gray-900">{t}</p><p className="text-[13.5px] text-gray-600">{d}</p></div>{f ? <Btn size="sm" kind="line" className="shrink-0" onClick={f}>{b}</Btn> : null}</li>)}</ul></Card> : null}
      <Card className="p-5"><h2 className="text-[16px] font-extrabold text-gray-900">{monthWord(now)} on WhatsApp</h2><div className="mt-3 grid gap-4" style={cols(phone ? 'repeat(2,minmax(0,1fr))' : 'repeat(4,minmax(0,1fr))')}>{month.map(([l, v]) => <div key={l}><p className="text-[24px] font-extrabold tabular-nums text-gray-900">{typeof v === 'number' ? v.toLocaleString('en-IN') : v}</p><p className="text-[13.5px] text-gray-600">{l}</p></div>)}</div></Card>
      <button type="button" onClick={() => setSheet('off')} className="min-h-[44px] text-[14px] font-bold text-gray-600 underline underline-offset-4">Disconnect this number</button>
      {sheet === 'card' ? <CardSheet onClose={() => setSheet(null)} /> : null}
      {sheet === 'limit' ? <LimitSheet limit={limit} onClose={() => setSheet(null)} /> : null}
      {sheet === 'off' ? <OffSheet onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

function LimitSheet({ limit, onClose }) {
  const at = limit < 2000 ? 0 : limit < 10000 ? 1 : 2;
  return <Sheet title="Reach more people a day" onClose={onClose}><p className="text-[15px] text-gray-700">Meta sets how many customers you can start a chat with in 24 hours. Answers to customers who wrote to you do not count.</p>
    <div className="mt-4 space-y-3">{[['250', 'Where every new number starts'], ['2,000', 'After Meta verifies your business with GST or Udyam papers, or after 2,000 good messages in 30 days'], ['10,000 and up', 'Rises by itself while customers read and do not block your messages']].map(([x, y], i) => <div key={x} className={cx('rounded-2xl p-4 border', i === at ? 'border-[var(--ac)] bg-[var(--tint)]' : 'border-gray-200')}><p className="text-[19px] font-extrabold text-gray-900">{x}{i === at ? <span className="text-[13.5px] font-bold text-[var(--bt)]"> You are here</span> : null}</p><p className="text-[14px] text-gray-700 mt-0.5">{y}</p></div>)}</div></Sheet>;
}

function OffSheet({ onClose }) {
  const { slug, pin, refresh, toast } = useWa();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function off() {
    setBusy(true); setErr('');
    try { await waDo(slug, pin, 'leave'); toast('Disconnected. Your phone works as before.'); onClose(); await refresh(); } catch (e) { setErr(e.message); setBusy(false); }
  }
  return <Sheet title="Disconnect your number" onClose={onClose} foot={<><Btn kind="line" className="flex-1" onClick={onClose}>Keep it</Btn><Btn kind="red" disabled={busy} onClick={off}>I have disconnected it</Btn></>}>
    <p className="text-[15px] text-gray-700">First unlink it on your phone:</p>
    <ol className="mt-3 list-decimal pl-5 space-y-2 text-[15px] text-gray-900"><li>Open WhatsApp Business, then Settings</li><li>Tap Account, then Business Platform</li><li>Tap Disconnect Account</li></ol>
    <p className="mt-4 text-[14px] text-gray-600">Your chats stay on the phone. Campaigns that are planned stop. PocketLink goes back to sending order messages from its own number.</p>
    {err ? <p role="alert" className="mt-3 text-[14px] font-semibold text-red-700">{err}</p> : null}</Sheet>;
}
