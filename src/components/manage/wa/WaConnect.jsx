import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CreditCard, Megaphone, MessageCircle, Smartphone } from 'lucide-react';
import { waDo } from '../../../utils/waService';
import { loadMeta, openSignup } from '../../../utils/waSignup';
import { phoneText } from '../../../utils/waView';
import { IDEAS, productPhoto } from '../../../../shared/wa-text.mjs';
import { Bar, Btn, Card, Mark, Sheet, TemplateBubble, WA_BG, cols, cx, example, usePoll, useWa } from './waUi';

/** Before the number is connected, and the five steps that connect it. */

const GOOD = [
  [Smartphone, 'Keep using WhatsApp on your phone', 'Same number, same chats. What you type there stays free.'],
  [Megaphone, 'Send offers to hundreds of customers', 'With a photo and a button that opens your shop.'],
  [MessageCircle, 'Answer customers here too', 'With their orders beside the chat.'],
];
const SAME = ['Your number, name, contacts and chats', 'Calls, groups, status and catalogue', 'Labels, quick replies and away message'];
const GONE = ['Broadcast lists on the phone stop working. You send campaigns here instead.', 'Disappearing messages, view once and live location turn off in customer chats.', 'Linked computers and phones are logged out once. Link them again after. WhatsApp for Windows and for watches cannot be linked.', 'Open WhatsApp on your phone at least once every 14 days, or the link can drop.'];
const ENDED = {
  shop: 'You disconnected your number. Your old chats are kept here for when you connect again.',
  default: 'Your number was disconnected. PocketLink sends your order messages from its own number again. Your old chats are kept here for when you connect again.',
};

export default function WaConnect({ onStart }) {
  const { config, name, state, W, phone } = useWa();
  const own = phoneText(state.account?.phone || config.whatsappNumber);
  const img = (config.products || []).map(productPhoto).find(Boolean) || null;
  const list = (title, items, Icon, color) => (
    <Card className="p-5"><h3 className="text-[16px] font-extrabold text-gray-900">{title}</h3>
      <ul className="mt-3 space-y-2.5">{items.map((x) => <li key={x} className="flex gap-2.5 text-[14.5px] text-gray-700 leading-snug"><Icon size={17} strokeWidth={2.4} className="shrink-0 mt-0.5" style={{ color }} />{x}</li>)}</ul></Card>
  );
  return (
    <div className="space-y-5">
      {state.account && !state.account.connected ? <p role="status" className="rounded-2xl bg-amber-50 text-amber-900 p-4 text-[14.5px] font-semibold">{ENDED[state.account.reason] || ENDED.default}</p> : null}
      <div className="rounded-3xl overflow-hidden text-white grid" style={{ background: 'radial-gradient(circle at 92% 8%,#1fae93 0,transparent 46%),#0a4740', ...cols(W > 860 ? 'minmax(0,1.15fr) minmax(0,.85fr)' : 'minmax(0,1fr)') }}>
        <div className={phone ? 'p-5' : 'p-8'}>
          <h2 className={cx('font-extrabold leading-[1.08] text-balance', phone ? 'text-[28px]' : 'text-[36px]')}>Send from your own WhatsApp number</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-white/85 max-w-[46ch]">Customers see {name}, not PocketLink. Their replies come to your phone and to this page.</p>
          <ul className="mt-5 space-y-3.5">{GOOD.map(([Icon, t, d]) => <li key={t} className="flex gap-3"><span className="w-10 h-10 rounded-xl bg-white/15 grid place-items-center shrink-0"><Icon size={19} /></span><div><p className="font-bold text-[15px]">{t}</p><p className="text-[14px] text-white/80">{d}</p></div></li>)}</ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" onClick={onStart} className="min-h-[50px] px-6 rounded-xl bg-white text-[#0a4740] font-extrabold text-[15.5px] hover:bg-emerald-50 active:scale-[.98] transition">Connect {own || 'my number'}</button>
            <p className="text-[13.5px] text-white/80">About 5 minutes, with your phone in hand</p>
          </div>
        </div>
        {W > 860 ? (
          <div className="relative p-8 pl-0 flex items-end justify-center" aria-hidden="true"><div className="w-full max-w-[320px] rounded-[30px] border-[7px] border-[#04221e] overflow-hidden shadow-2xl text-gray-900 -mb-14">
            <div className="bg-[#0b5d52] text-white px-4 py-3 flex items-center gap-2.5"><Mark s={32} /><p className="text-[14px] font-bold truncate">{name}</p></div>
            <div className="p-3.5 space-y-2 pb-12" style={WA_BG}><TemplateBubble t={{ body: IDEAS[0].body.en, img, btns: ['shop'], lang: 'en' }} vals={example()} /><div className="ml-auto w-fit max-w-[80%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[14px]">I want 2</div></div></div></div>
        ) : null}
      </div>
      <div className="grid gap-5" style={cols(phone ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))')}>
        {list('Stays the same on your phone', SAME, Check, '#047857')}
        {list('Changes on your phone', GONE, AlertTriangle, '#b45309')}
      </div>
    </div>
  );
}

const cardLink = (businessId) => `https://business.facebook.com/latest/billing_hub/payment_methods/${businessId ? `?business_id=${encodeURIComponent(businessId)}` : ''}`;

/** The card is saved with Meta, on Meta's page. The shop comes back and says so. */
export function CardSheet({ onClose }) {
  const { slug, pin, state, refresh, toast } = useWa();
  const [opened, setOpened] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function added() {
    setBusy(true); setErr('');
    try { await waDo(slug, pin, 'card'); await refresh(); toast('Card noted. You can send campaigns now.'); onClose(); } catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Your card with Meta" onClose={onClose} foot={<>
      <Btn kind={opened ? 'line' : 'main'} className="flex-1" icon={CreditCard} onClick={() => { window.open(cardLink(state.account?.business_id), '_blank', 'noopener'); setOpened(true); }}>Open Meta&rsquo;s card page</Btn>
      <Btn kind={opened ? 'main' : 'line'} className="flex-1" disabled={!opened || busy} onClick={added}>I added my card</Btn></>}>
      <CardFacts />
      <p className="mt-4 text-[14px] text-gray-700">On Meta&rsquo;s page, choose the WhatsApp account of your shop and tap Add payment method. Keep the currency on Indian Rupees.</p>
      {err ? <p role="alert" className="mt-3 text-[14px] font-semibold text-red-700">{err}</p> : null}
    </Sheet>
  );
}
const CardFacts = () => (
  <><p className="text-[15px] text-gray-700">Meta charges you for the messages PocketLink sends from your number. The card is saved with Meta, not with PocketLink.</p>
    <dl className="mt-4 rounded-2xl border border-gray-200 divide-y divide-gray-200 text-[14.5px]">{[['Messages you type on your phone', 'Free'], ['Answers to customers', '1,000 free every month'], ['Offers and campaigns', 'Meta charges each delivered message']].map(([a, b]) => <div key={a} className="flex flex-wrap gap-x-4 gap-y-0.5 px-4 py-3"><dt className="flex-1 min-w-[180px] text-gray-700">{a}</dt><dd className="font-bold text-gray-900">{b}</dd></div>)}</dl></>
);

const STEPS = ['Before you start', 'Choose your business', 'On your phone', 'Bringing your chats', 'Your card with Meta'];
const CHECKS = ['WhatsApp Business is updated on my phone (version 2.24.17 or newer)', 'My phone is with me', 'I understand that broadcast lists on my phone will stop working'];
const ON_PHONE = [['Open the message from Facebook Business', 'It comes in WhatsApp Business on your phone. Tap Connect. If Meta’s window shows a square code instead, scan it with your phone.'], ['Choose if you want your old chats here', 'PocketLink can bring the chats of the last 6 months. Then tap Confirm.'], ['Finish in Meta’s window', 'If your phone shows a code of numbers, copy it and enter it there.']];

export function ConnectFlow({ onClose }) {
  const { slug, pin, state, refresh, name, config, go, toast } = useWa();
  const [step, setStep] = useState(0); const [ok, setOk] = useState([false, false, false]);
  const [err, setErr] = useState(''); const [ready, setReady] = useState(false); const [card, setCard] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // Meta's script is loaded before the tap: a window that opens later is blocked by the browser.
  useEffect(() => { loadMeta(state.app_id).then(() => alive.current && setReady(true), (e) => alive.current && setErr(e.message)); }, [state.app_id]);
  usePoll(refresh, 4000, step === 3);

  function openMeta() {
    setErr('');
    const asked = openSignup({ configId: state.config_id });
    setStep(2);
    asked.then((got) => { if (alive.current) setStep(2.5); return waDo(slug, pin, 'connect', got); })
      .then(async () => { await refresh(); if (alive.current) setStep(3); })
      .catch((e) => { if (alive.current) { setErr(e.message); setStep(1); } });
  }
  const done = () => { go('overview'); toast('Your number is connected.'); onClose(); };
  const a = state.account || {};
  const at = Math.floor(step);
  const share = a.history_state === 'declined' ? 'Not shared' : a.history_state === 'refused' ? 'Meta did not send them' : a.history_state === 'done' ? 'All here' : a.history_progress ? `${a.history_progress}%` : 'Starting…';
  const settled = ['done', 'declined', 'refused'].includes(a.history_state);

  const body = [
    () => <div className="space-y-2.5">{CHECKS.map((t, i) => <button key={t} type="button" role="checkbox" aria-checked={ok[i]} onClick={() => setOk((was) => was.map((x, j) => (j === i ? !x : x)))} className={cx('w-full flex items-center gap-3 text-left rounded-2xl border p-4 text-[15px] font-semibold text-gray-900', ok[i] ? 'border-[var(--ac)] bg-[var(--tint)]' : 'border-gray-300')}><span className={cx('w-6 h-6 rounded-md grid place-items-center shrink-0', ok[i] ? 'bg-[var(--ac)] text-white' : 'border-2 border-gray-400')}>{ok[i] ? <Check size={15} strokeWidth={3} /> : null}</span>{t}</button>)}</div>,
    () => <div><p className="text-[14.5px] text-gray-700">This step opens in Meta&rsquo;s own window. You sign in there, so PocketLink never sees your password.</p>
      <div className="mt-4 rounded-2xl border border-gray-300 overflow-hidden"><p className="bg-gray-100 px-4 py-2.5 text-[13px] font-bold text-gray-700">What you choose in Meta&rsquo;s window</p>
        {[['Business', name], ['Phone number', phoneText(config.whatsappNumber) ? `Type your number: ${phoneText(config.whatsappNumber)}` : 'Type your WhatsApp Business number, with +91'], ['What PocketLink may do', 'Send messages, make templates, read chats']].map(([x, y]) => <div key={x} className="px-4 py-3 border-t border-gray-200"><p className="text-[13px] text-gray-500">{x}</p><p className="text-[15px] font-bold text-gray-900">{y}</p></div>)}</div>
      <p className="mt-4 flex gap-2.5 rounded-2xl bg-amber-50 text-amber-900 p-4 text-[14px]"><AlertTriangle size={18} className="shrink-0" />If Meta wants to send you a code by SMS or phone call, close the window and message us. That way is for numbers that are not on WhatsApp Business.</p></div>,
    () => (step === 2.5
      ? <p role="status" className="py-8 text-center text-[15.5px] font-bold text-gray-900">Connecting your number…</p>
      : <div><p className="text-[14.5px] text-gray-700">Meta&rsquo;s window is open. When it asks for your phone, do these three things.</p>
        <ol className="mt-4 space-y-3">{ON_PHONE.map(([t, d], i) => <li key={t} className="flex gap-3 rounded-2xl border border-gray-200 p-4"><span className="w-8 h-8 rounded-full bg-[var(--tint)] text-[var(--bt)] font-extrabold grid place-items-center shrink-0">{i + 1}</span><div><p className="text-[15px] font-bold text-gray-900">{t}</p><p className="text-[14px] text-gray-600">{d}</p></div></li>)}</ol>
        <p className="mt-4 text-[13.5px] text-gray-600">No window? Your browser may have blocked it. Close this, allow pop-ups for PocketLink and start again.</p></div>),
    () => <div className="space-y-5">
      <div><div className="flex justify-between text-[14.5px] mb-1.5"><b>Contacts</b><span className="tabular-nums text-gray-600">{a.contacts_state === 'refused' ? 'Meta did not send them' : a.contacts_done ? `${a.contacts_done.toLocaleString('en-IN')} here` : 'Starting…'}</span></div><Bar v={a.contacts_done ? 1 : 0.06} max={1} h={10} /></div>
      <div><div className="flex justify-between text-[14.5px] mb-1.5"><b>Chats of the last 6 months</b><span className="tabular-nums text-gray-600">{share}</span></div><Bar v={a.history_state === 'done' ? 100 : settled ? 0 : Math.max(4, a.history_progress || 0)} max={100} h={10} /></div>
      <p className="flex gap-2.5 rounded-2xl bg-amber-50 text-amber-900 p-4 text-[14px]"><Smartphone size={18} className="shrink-0" />Keep WhatsApp open on your phone for a while. Old chats can take some time; you can go on and they keep coming.</p></div>,
    () => <CardFacts />,
  ][at]();
  const foot = at === 0 ? <Btn className="flex-1" disabled={!ok.every(Boolean)} onClick={() => setStep(1)}>Continue</Btn>
    : at === 1 ? <Btn className="flex-1" disabled={!ready} onClick={openMeta}>{ready || err ? 'Open Meta’s window' : 'Getting ready…'}</Btn>
      : at === 2 ? null
        : at === 3 ? <Btn className="flex-1" onClick={() => setStep(4)}>Continue</Btn>
          : <><Btn kind="line" className="flex-1" onClick={done}>Do this later</Btn><Btn className="flex-1" icon={CreditCard} onClick={() => setCard(true)}>Add card</Btn></>;
  if (card) return <CardSheet onClose={() => { done(); }} />;
  return (
    <Sheet title={STEPS[at]} onClose={step === 2.5 ? undefined : at >= 3 ? done : onClose} foot={foot}>
      <div className="flex gap-1.5 mb-5" role="img" aria-label={`Step ${at + 1} of 5`}>{STEPS.map((x, i) => <span key={x} className="flex-1 h-1.5 rounded-full" style={{ background: i <= at ? 'var(--ac)' : '#e5e7eb' }} />)}</div>
      {err ? <p role="alert" className="mb-4 rounded-2xl bg-red-50 text-red-800 p-4 text-[14px] font-semibold">{err}</p> : null}
      {body}
    </Sheet>
  );
}
