// The guest's order after it is sent: waiting for the restaurant's check (or the
// short time to undo), then every dish with its own status, what the restaurant
// changed, and asking to change a dish the kitchen already has (the founder's
// test page RQJ1iSKmzp6FRH4EV3LaeJ, 2026-12-24).
import { useEffect, useState } from 'react';
import { BellRing, Check, Pencil, Receipt, X } from 'lucide-react';
import { LangButton, Stepper } from './GuestUI';
import { inr, clock, waiterButton, waiterState } from '../../utils/dine';
import { frontRound } from '../../utils/dineCart';
import { dineAsk, dineCall } from '../../utils/dineService';
import { guestChanges, guestStage, mmss, whyKey } from '../../utils/dineFlow';
import { askWords, dishName, fill, optionLine, placeText, serverText } from '../../utils/menuText';

const STEP = { held: 0, new: 1, cooking: 2, ready: 2, served: 3 };
const CHIP = {
  new: 'border-blue-200 bg-blue-50 text-blue-800', cooking: 'border-amber-300 bg-amber-50 text-amber-900', ready: 'border-violet-300 bg-violet-50 text-violet-900',
  served: 'border-emerald-300 bg-emerald-50 text-emerald-900', removed: 'border-gray-300 bg-gray-100 text-gray-700',
};

/** The seconds left, ticking on this phone between two answers from the restaurant. */
function Countdown({ sec, stamp }) {
  const [now, setNow] = useState(() => Date.now());
  const [goal, setGoal] = useState({ stamp: null, until: 0 });
  if (stamp !== goal.stamp) setGoal({ stamp, until: now + sec * 1000 });
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, []);
  return <span className="tabular-nums">{mmss((goal.until - now) / 1000)}</span>;
}

/** A sentence with something live in its gap: "Going to the kitchen in 0:45". */
function Sentence({ text, gap, children }) {
  const [a, b] = text.split(`{${gap}}`);
  return <>{a}{children}{b}</>;
}

/** A small question over the page. Escape or a tap beside it closes it. */
function Sheet({ title, t, onClose, children }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" onClick={onClose} aria-label={t.back} className="absolute inset-0 bg-black/50" />
      <div className="relative w-full max-w-md bg-white rounded-t-[24px] px-5 pt-5 space-y-3" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
        <h2 className="text-[22px] font-extrabold text-gray-900 leading-tight break-words">{title}</h2>
        {children}
      </div>
    </div>
  );
}

const nameOf = (i, products, lang) => {
  const p = products.find((x) => String(x.id) === String(i.productId)) || products.find((x) => x.name === i.name);
  return p && p.name === i.name ? dishName(p, lang) : i.name;
};

export default function StatusScreen({ slug, code, data, brand, t, lang, many, products, go, liveSession, paidSession, offSession, setData, edit, startEdit, dropEdit, cancelRound, late }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(null);     // the order to cancel, before a yes
  const [asked, setAsk] = useState(null);     // { id, lid, qty }: the dish itself stays the live one
  const session = liveSession || paidSession || offSession;
  const open = session.status === 'open';
  const front = frontRound(session.rounds);
  const rest = [...session.rounds].reverse().filter((r) => r !== front);
  const stage = guestStage(front);
  const waiter = waiterButton(waiterState(data), t);
  const askLine = asked && session.rounds.find((r) => r.id === asked.id)?.items.find((i) => i.lid === asked.lid);
  // Served, taken off or asked by another phone meanwhile: there is nothing left to ask.
  const ask = open && askLine && !askLine.ask && ['new', 'cooking'].includes(askLine.st) ? { id: asked.id, line: askLine, qty: Math.max(1, Math.min(asked.qty, askLine.qty - 1)) } : null;
  const billed = session.rounds.some((r) => r.status !== 'cancelled' && r.status !== 'held');

  // One thing at a time: the buttons wait, and a refusal is said in words.
  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (e) { setErr(serverText(e.message, lang, products)); } finally { setBusy(false); }
  };
  const callWaiter = () => run(async () => setData(await dineCall(slug, code, 'waiter')));
  const sendAsk = (qty) => run(async () => { const { id, line } = ask; setAsk(null); setData(await dineAsk(slug, code, id, line.lid, qty)); });

  const mineEdit = edit && front && edit.id === front.id;
  const counting = front?.status === 'held' && front.autoSec != null && !front.editing;
  const [title, sub] =
    mineEdit ? [t.editTitle, ''] :
    counting ? [<Sentence key="s" text={t.autoTitle} gap="time"><Countdown sec={front.autoSec} stamp={data} /></Sentence>, t.autoSub] :
    ({
      held: [t.heldTitle, front?.editing ? t.editing : t.heldSub], new: [t.sentTitle, t.selfUpdate], cooking: [t.cookTitle, t.selfUpdate],
      ready: [t.readyTitle, t.selfUpdate], served: [t.servedTitle, t.servedSub], empty: [t.emptyTitle, t.moreSub],
    }[stage] || [t.offTitle, t.offSub]);
  const outline = 'min-h-[54px] rounded-[18px] border-[1.5px] border-white text-white text-base font-semibold leading-tight px-1.5 py-1 flex items-center justify-center gap-1.5 disabled:opacity-60';
  const row = { t, lang, products, brand, onAsk: open ? (round, line) => { setErr(''); setAsk({ id: round.id, lid: line.lid, qty: line.qty - 1 }); } : null };

  const actions = (r) => {
    if (!open || r.status !== 'held') return null;
    const own = edit && edit.id === r.id;
    const other = r.editing && !own;
    return (
      <div className="grid grid-cols-2 gap-2.5 pt-3">
        <button type="button" disabled={busy || other} onClick={() => (own ? go('review') : run(() => startEdit(r)))}
          className="min-h-[52px] rounded-[16px] border-[1.5px] border-gray-300 bg-white px-2 text-base font-bold text-gray-900 leading-tight flex items-center justify-center gap-2 disabled:opacity-50"><Pencil size={17} className="flex-shrink-0" /> {t.changeOrder}</button>
        {own
          ? <button type="button" disabled={busy} onClick={() => run(dropEdit)} className="min-h-[52px] rounded-[16px] border-[1.5px] border-gray-300 bg-white px-2 text-base font-bold text-gray-900 leading-tight disabled:opacity-50">{t.keepEdit}</button>
          : <button type="button" disabled={busy || other} onClick={() => { setErr(''); setSure(r); }} className="min-h-[52px] rounded-[16px] border-[1.5px] border-gray-300 bg-white px-2 text-base font-bold text-red-700 leading-tight flex items-center justify-center gap-2 disabled:opacity-50"><X size={18} className="flex-shrink-0" /> {t.cancelOrder}</button>}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col px-5 pt-3" style={{ backgroundColor: brand, minHeight: '100dvh' }}>
      <div className="flex justify-between items-center">
        <button type="button" onClick={() => go('home')} className="h-11 -ml-1 px-1 text-white text-base font-semibold">{placeText(t, data.table)}</button>
        {many && <LangButton t={t} light onClick={() => go('lang')} />}
      </div>
      {/* The countdown is not read out every second: only a new title is. */}
      <div className="text-center text-white pt-4 pb-5" aria-live={counting ? 'off' : 'polite'}>
        <h1 className="text-[27px] font-extrabold leading-[1.22]">{title}</h1>
        {sub && <p className="text-base leading-snug mt-1.5">{sub}</p>}
      </div>
      {late && late === front?.id && ['new', 'cooking', 'ready'].includes(front.status) && <p role="alert" className="mb-3 rounded-[16px] border-[1.5px] border-amber-300 bg-amber-50 px-4 py-3 text-base font-semibold text-amber-950 leading-snug">{t.eSent}</p>}
      {err && <p role="alert" className="mb-3 rounded-[16px] border-[1.5px] border-red-300 bg-red-50 px-4 py-3 text-base font-semibold text-red-800 leading-snug">{err}</p>}

      {front && <Ticket r={front} stage={stage} place={placeText(t, data.table)} paid={!open} {...row}>{actions(front)}</Ticket>}
      {rest.map((r) => {
        const s = guestStage(r);
        return (
          <div key={r.id} className="mt-3 bg-white rounded-[18px] px-5 py-4">
            <div className="flex justify-between items-baseline gap-3">
              <p className="text-[17px] font-bold text-gray-900">{t.orderNo} {r.no} <span className="text-sm font-medium text-gray-600">· {clock(r.createdAt)}</span></p>
              <p className={`text-[15px] font-bold ${r.status === 'cancelled' ? 'text-gray-600' : ''}`} style={r.status === 'cancelled' ? undefined : { color: brand }}>{t.st[s === 'empty' ? 'removed' : s] || t.st.new}</p>
            </div>
            {open && <Changes r={r} t={t} lang={lang} products={products} />}
            <Items r={r} {...row} />
            {actions(r)}
          </div>
        );
      })}

      <div className="mt-auto pt-5 space-y-2.5" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
        {billed && (
          <div className="flex justify-between items-baseline gap-3 text-white pb-1">
            <span className="text-[17px]">{t.billSoFar}{session.gstOn ? ' + GST' : ''}</span>
            <b className="text-[22px] font-extrabold">{inr(session.total - (Number(session.tip) || 0))}</b>
          </div>
        )}
        {session.status !== 'paid' && !mineEdit && (
          <button type="button" onClick={() => go('menu')} className="w-full min-h-[60px] rounded-[18px] bg-white text-xl font-bold leading-tight px-3" style={{ color: brand }}>{open ? t.orderMore : t.openMenu}</button>
        )}
        <div className={`grid gap-2.5 ${billed ? 'grid-cols-2' : ''}`}>
          <button type="button" onClick={callWaiter} disabled={busy || waiterState(data) === 'sent'} aria-pressed={waiter.on} className={outline}>
            {waiter.on ? <Check size={18} className="flex-shrink-0" /> : <BellRing size={18} className="flex-shrink-0" />} <span aria-live="polite">{waiter.label}</span>
          </button>
          {billed && (
            <button type="button" onClick={() => go(paidSession ? 'done' : 'pay')} className={outline}>
              <Receipt size={18} className="flex-shrink-0" /> {t.billTitle}
            </button>
          )}
        </div>
      </div>

      {sure && (
        <Sheet title={t.sureTitle} t={t} onClose={() => setSure(null)}>
          <p className="text-[17px] text-gray-700 leading-snug">{t.sureSub}</p>
          <button type="button" disabled={busy} onClick={() => { const r = sure; setSure(null); run(() => cancelRound(r)); }} className="w-full min-h-[58px] rounded-[18px] bg-red-700 text-white text-lg font-bold px-3 disabled:opacity-60">{t.sureYes}</button>
          <button type="button" onClick={() => setSure(null)} className="w-full min-h-[50px] text-lg font-bold text-gray-900">{t.sureNo}</button>
        </Sheet>
      )}
      {ask && (
        <Sheet title={fill(t.askHead, { n: ask.line.qty, name: nameOf(ask.line, products, lang) })} t={t} onClose={() => setAsk(null)}>
          <p className="text-[17px] text-gray-700 leading-snug">{ask.line.st === 'new' ? t.askNew : t.askStarted}</p>
          <button type="button" disabled={busy} onClick={() => sendAsk(0)} className="w-full min-h-[58px] rounded-[18px] text-white text-lg font-bold px-3 disabled:opacity-60" style={{ backgroundColor: brand }}>{t.askCancel}</button>
          {ask.line.qty > 1 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[17px] font-semibold text-gray-900 leading-tight">{t.askOr}</span>
              <Stepper qty={ask.qty} t={t} name={nameOf(ask.line, products, lang)} brand={brand} onLess={() => setAsk((a) => ({ ...a, qty: Math.max(1, ask.qty - 1) }))} onMore={() => setAsk((a) => ({ ...a, qty: ask.qty + 1 }))} className="flex-shrink-0" />
              <button type="button" disabled={busy} onClick={() => sendAsk(ask.qty)} className="flex-1 min-w-max min-h-[48px] rounded-[16px] border-2 px-2 text-base font-bold leading-tight disabled:opacity-60" style={{ borderColor: brand, color: brand }}>{fill(t.askFor, { n: ask.qty })}</button>
            </div>
          )}
          <button type="button" onClick={() => setAsk(null)} className="w-full min-h-[50px] text-lg font-bold text-gray-900">{t.askLeave}</button>
        </Sheet>
      )}
    </div>
  );
}

/** What the restaurant changed, in one box the guest cannot miss. */
function Changes({ r, t, lang, products }) {
  const list = guestChanges(r);
  if (!list.length) return null;
  return (
    <div className="my-3 rounded-[14px] border-[1.5px] border-amber-300 bg-amber-50 px-3.5 py-3 text-base text-amber-950 leading-snug">
      <p className="font-bold">{t.chTitle}</p>
      {list.map((c, i) => {
        const name = nameOf(c.line, products, lang);
        return (
          <p key={i} className="break-words">
            {c.kind === 'off' ? fill(c.why ? t.chOff : t.chOffNo, { name, why: t.why[c.why] || '' })
              : c.kind === 'add' ? fill(t.chAdd, { n: c.line.qty, name })
              : fill(t.chQty, { name, n: c.line.qty, m: c.line.q0 })}
          </p>
        );
      })}
    </div>
  );
}

/** One order's dishes: with prices while it waits, then each with its own status. */
function Items({ r, t, lang, products, brand, onAsk }) {
  const waiting = r.status === 'held' || r.status === 'cancelled';
  const line = (i, off) => {
    const st = off ? 'removed' : i.st;
    return (
      <div key={`${i.lid || i.name}-${off ? 'x' : ''}`} className="py-2.5 border-b border-gray-200 last:border-b-0">
        <div className="flex gap-3">
          <span className={`text-[19px] font-extrabold min-w-[34px] ${off ? 'text-gray-500' : 'text-gray-900'}`}>{i.qty} ×</span>
          <span className={`flex-1 min-w-0 text-lg font-semibold leading-tight break-words ${off ? 'text-gray-500' : 'text-gray-900'}`}>
            <span className={off ? 'line-through' : ''}>{nameOf(i, products, lang)}</span>
            {i.variant && <span className="block text-[15px] font-medium text-gray-600">{optionLine(i.variant, lang)}</span>}
            {i.asks?.length > 0 && <span className="block text-[15px] text-orange-800">{askWords(i.asks, lang)}</span>}
          </span>
          {waiting && !off
            ? <b className="text-[17px] text-gray-900 flex-shrink-0">{inr(i.qty * (Number(i.price) || 0))}</b>
            : CHIP[st] && <span className={`self-start flex-shrink-0 max-w-[42%] rounded-full border px-2.5 py-1 text-sm font-bold leading-tight text-center ${CHIP[st]}`}>{t.st[st]}</span>}
        </div>
        {!off && !waiting && i.ask?.mine && <p className="mt-1 ml-[46px] text-[15px] font-semibold text-orange-800 leading-snug">{i.ask.qty > 0 ? fill(t.askedQty, { n: i.ask.qty }) : t.askedCancel}</p>}
        {!off && !waiting && !i.ask && t.reply[i.reply] && <p className="mt-1 ml-[46px] text-[15px] text-gray-700 leading-snug">{t.reply[i.reply]}</p>}
        {!off && !waiting && onAsk && !i.ask && (i.st === 'new' || i.st === 'cooking') && (
          <button type="button" onClick={() => onAsk(r, i)} className="ml-[46px] min-h-[40px] text-[15px] font-bold underline underline-offset-4" style={{ color: brand }}>{t.askBtn}</button>
        )}
      </div>
    );
  };
  return (
    <>
      {(r.items || []).map((i) => line(i, false))}
      {r.status !== 'held' && (r.gone || []).map((i) => line(i, true))}
      {r.status === 'cancelled' && t.why[whyKey(r.why)] && <p className="text-[15px] text-gray-700 pt-1">{t.st.cancelled}: {t.why[whyKey(r.why)]}</p>}
      {r.note && <p className="text-[15px] text-orange-800 pt-1 break-words">{t.note}: {r.note}</p>}
      {r.byStaff && <p className="text-[15px] text-gray-600 pt-1">{t.byWaiter}</p>}
    </>
  );
}

function Ticket({ r, stage, place, brand, t, paid, children, ...row }) {
  const step = STEP[stage] ?? -1;
  return (
    <div>
      <div className="bg-white rounded-t-[22px] px-[22px] pt-5 pb-4">
        <div className="flex justify-between items-end gap-3">
          <div>
            <p className="text-base text-gray-600">{t.orderNo}</p>
            <p className="text-[68px] font-extrabold text-gray-900 leading-[0.95]">{r.no}</p>
          </div>
          <div className="text-right mb-1">
            <p className="text-[21px] font-bold text-gray-900 leading-tight">{place}</p>
            <p className="text-[15px] text-gray-600">{clock(r.createdAt)}</p>
          </div>
        </div>
        {step >= 0 && (
          <ol className="mt-4 grid grid-cols-4 gap-1.5">
            {t.steps.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined} className="min-w-0">
                <span className="block h-2 rounded-full" style={{ backgroundColor: i <= step ? brand : '#dfe3e6' }} />
                <span className={`block mt-1.5 text-sm break-words leading-tight ${i === step ? 'font-bold' : 'font-medium'}`} style={{ color: i <= step ? brand : '#545b62', fontStretch: '82%' }}>{s}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div aria-hidden="true" style={{ height: 14, background: `radial-gradient(circle at 8px 14px, ${brand} 6px, #ffffff 6.5px) repeat-x 0 0 / 16px 14px` }} />
      <div className="bg-white rounded-b-[22px] px-[22px] pt-1.5 pb-4 -mt-px">
        {!paid && <Changes r={r} t={t} lang={row.lang} products={row.products} />}
        <Items r={r} t={t} brand={brand} {...row} />
        {r.status !== 'cancelled' && <div className="flex justify-between pt-3 border-t border-gray-200 text-lg text-gray-900"><span>{t.total}</span><b className="font-extrabold">{inr(r.items.reduce((a, i) => a + i.qty * (Number(i.price) || 0), 0))}</b></div>}
        {children}
      </div>
    </div>
  );
}
