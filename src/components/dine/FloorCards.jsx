// What somebody on the floor has to do, one card each: check an order, answer a
// guest, tell a guest a dish is not coming, go to a table, carry out a ready
// dish. Shared by the waiter's phone (src/pages/WaiterPage.jsx) and the owner's
// Manage › Tables. The rules are in the database (waiter-check-forward.sql).
import { useState } from 'react';
import { ChefHat, X } from 'lucide-react';
import { ROUND_LOOK, clock, inr, minutesSince, placeName } from '../../utils/dine';
import { ALLOW, CANCEL_DISH, LINE_LOOK, mmss, ownerOnly, plural, whyWords } from '../../utils/dineFlow';
import { askWords } from '../../utils/menuText';

const BIG_ORDER = 30;   // plates: a table rarely orders this many
const plates = (items) => items.reduce((n, i) => n + (Number(i.qty) || 0), 0);

export const DARK = 'min-h-[48px] px-4 rounded-xl bg-gray-900 text-white text-[15px] font-extrabold flex items-center justify-center gap-2 disabled:opacity-50';
export const LIGHT = 'min-h-[48px] px-4 rounded-xl bg-white border border-gray-300 text-gray-900 text-[15px] font-bold flex items-center justify-center gap-2 disabled:opacity-50';
export const CHIP = 'min-h-[44px] px-3.5 rounded-xl bg-white border border-gray-300 text-gray-900 text-sm font-bold disabled:opacity-50';

const TONE = {
  sky: 'bg-sky-50 border-sky-300', red: 'bg-red-50 border-red-300', amber: 'bg-amber-50 border-amber-300',
  green: 'bg-emerald-50 border-emerald-300', white: 'bg-white border-gray-200',
};
export function Card({ tone = 'white', children }) {
  return <article className={`rounded-2xl border p-3.5 space-y-2.5 text-gray-900 ${TONE[tone]}`}>{children}</article>;
}
export function LineChip({ st }) {
  const look = LINE_LOOK[st];
  return look ? <span className={`flex-shrink-0 px-2 py-0.5 rounded-full border text-[11.5px] font-extrabold ${look.chip}`}>{look.label}</span> : null;
}
const Dish = ({ l }) => <b>{l.qty} × {l.name}{l.variant ? ` (${l.variant})` : ''}</b>;

/** An order that waits for a check. `now` is the server's clock. */
export function HeldCard({ a, now, owner, callMin, onOpen }) {
  const { table: t, round: r } = a;
  const late = minutesSince(a.at, now) >= (Number(callMin) || 3);
  const name = String(t.session?.guestName || '').split(' ')[0];
  return (
    <Card tone="sky">
      <div className="flex items-start gap-3">
        <h3 className="flex-1 min-w-0 text-[17px] font-extrabold">{placeName(t)}{name ? ` · ${name}` : ''}</h3>
        <b className={`text-[17px] tabular-nums ${late ? 'text-red-700' : ''}`} aria-label="Waiting">{mmss((now - new Date(a.at).getTime()) / 1000)}</b>
      </div>
      <p className="text-[15px]">{r.items.map((l) => `${l.qty} × ${l.name}`).join(', ')}</p>
      {r.why && <p className="text-sm font-bold text-red-800">{r.why}</p>}
      {plates(r.items) > BIG_ORDER && <p className="text-sm font-bold text-red-800">Very big order. Check that these guests are at the table.</p>}
      {late && <p className="text-sm font-bold text-red-800">{owner ? 'No waiter has checked this order.' : 'This table has waited long. The owner was told.'}</p>}
      <button type="button" onClick={onOpen} className={`${DARK} w-full`}>Check order · {inr(r.subtotal)}</button>
    </Card>
  );
}

/** A guest (or a waiter) wants a dish cancelled or fewer of it. onAnswer(yes, why) */
export function AskCard({ a, owner, busy, onAnswer }) {
  const { table: t, line: l } = a;
  const to = Number(l.ask.qty) || 0;
  const started = ownerOnly(l);
  const loss = (l.qty - to) * (Number(l.price) || 0);
  return (
    <Card tone="red">
      <div className="flex items-start gap-3">
        <h3 className="flex-1 min-w-0 text-[17px] font-extrabold">{placeName(t)}</h3>
        <LineChip st={l.st} />
      </div>
      <p className="text-[15px]">
        {l.ask.by === 'guest' ? 'Guest wants' : `${l.ask.by} asks`} to {to === 0 ? <>cancel <Dish l={l} /></> : <>make <b>{l.name}</b> {to}, not {l.qty}</>}.
        {l.ask.why ? ` ${l.ask.why}.` : ''}
      </p>
      {!started ? (
        <>
          <p className="text-sm text-gray-700">The kitchen has not started it.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => onAnswer(true)} className={DARK}>Yes, change it</button>
            <button type="button" disabled={busy} onClick={() => onAnswer(false)} className={LIGHT}>No</button>
          </div>
        </>
      ) : owner ? (
        <>
          <p className="text-sm text-gray-700">{l.st === 'ready' ? 'It is already made' : 'Cooking has started'}. If you allow it, you lose {inr(loss)}.</p>
          <div className="flex flex-wrap gap-2">
            {ALLOW.map((w) => <button key={w} type="button" disabled={busy} onClick={() => onAnswer(true, w)} className={CHIP}>Allow: {w}</button>)}
          </div>
          <button type="button" disabled={busy} onClick={() => onAnswer(false)} className={`${LIGHT} w-full`}>Do not allow</button>
        </>
      ) : (
        <>
          <p className="text-sm"><b>The kitchen already started it. Only the owner can allow this.</b> It is on the owner’s phone.</p>
          <button type="button" disabled={busy} onClick={() => onAnswer(false)} className={`${LIGHT} w-full`}>Tell the guest it is too late</button>
        </>
      )}
    </Card>
  );
}

/** The kitchen can't make a dish: somebody tells the guest. */
export function CantCard({ a, busy, onTold }) {
  return (
    <Card tone="amber">
      <h3 className="text-[17px] font-extrabold">{placeName(a.table)}</h3>
      <p className="text-[15px]">The kitchen can’t make <Dish l={a.line} />{a.line.why === 'soldout' ? '. It is sold out for today' : ''}. It is off the bill.</p>
      <button type="button" disabled={busy} onClick={onTold} className={`${LIGHT} w-full`}>I told the guest</button>
    </Card>
  );
}

/** A table calls a waiter, or wants the bill. */
export function CallCard({ a, now, busy, onComing, onBill }) {
  const t = a.table;
  const mins = minutesSince(a.at, now);
  return (
    <Card tone="red">
      <div className="flex items-start gap-3">
        <h3 className="flex-1 min-w-0 text-[17px] font-extrabold">{placeName(t)} {a.kind === 'waiter' ? 'is calling a waiter' : 'wants the bill'}</h3>
        <b className="text-sm">{mins < 1 ? 'just now' : `${mins} min`}</b>
      </div>
      {a.kind === 'waiter'
        ? <button type="button" disabled={busy} onClick={onComing} className={`${DARK} w-full`}>On my way</button>
        : <button type="button" onClick={onBill} className={`${DARK} w-full`}>Open the bill{t.session ? ` · ${inr(t.session.total)}` : ''}</button>}
    </Card>
  );
}

/** One table's dishes that are ready. onServed(round, line) */
export function ReadyCard({ x, busy, onServed }) {
  return (
    <Card tone="green">
      <h3 className="text-[17px] font-extrabold">{placeName(x.table)}</h3>
      {x.dishes.map(({ round, line }) => (
        <div key={`${round.id}-${line.lid}`} className="flex items-center gap-3">
          <p className="flex-1 min-w-0 text-[15px]"><Dish l={line} />{line.asks?.length > 0 && <span className="block text-[13px] font-bold text-red-700">{askWords(line.asks)}</span>}</p>
          <button type="button" disabled={busy === `s-${round.id}-${line.lid}`} onClick={() => onServed(round, line)} className={DARK}>Served</button>
        </div>
      ))}
      {x.more > 0 && <p className="text-sm text-gray-700">{plural(x.more, 'more dish', 'more dishes')} still in the kitchen.</p>}
    </Card>
  );
}

/**
 * One order of a table, dish by dish. A waiter can cancel a dish the kitchen
 * has not started; after that it goes to the owner as a question. The owner can
 * take off anything until the table has paid.
 */
export function RoundCard({ round: r, open, owner, busy, onCheck, onStop, children }) {
  const [kill, setKill] = useState(null);
  const sent = ['new', 'cooking', 'ready', 'served'].includes(r.status);
  const canCancel = (l) => open && sent && !l.ask && (owner || l.st === 'new' || l.st === 'cooking');
  const look = r.autoSec != null ? { label: 'Goes to the kitchen by itself', chip: ROUND_LOOK.held.chip } : ROUND_LOOK[r.status] || ROUND_LOOK.new;
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 space-y-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 min-w-0 text-[12.5px] font-extrabold text-gray-600">{sent && r.kot ? `KOT ${r.kot}` : `Order ${r.no}`} · {clock(r.sentAt || r.createdAt)}{r.checkedBy && r.status !== 'cancelled' ? ` · by ${r.checkedBy}` : ''}</p>
        {!sent && <span className={`px-2 py-0.5 rounded-full border text-[11px] font-extrabold ${look.chip}`}>{look.label}</span>}
      </div>
      {r.items.map((l) => (
        <div key={l.lid} className="space-y-2">
          <div className="flex items-center gap-2 text-[14px] text-gray-900">
            <span className={`flex-1 min-w-0 ${r.status === 'cancelled' ? 'line-through text-gray-500' : ''}`}>
              {l.qty} × {l.name}{l.variant ? <span className="text-gray-600"> ({l.variant})</span> : null}
              {l.asks?.length > 0 && <span className="block text-xs font-bold text-red-700">{askWords(l.asks)}</span>}
              {l.ask && <span className="block text-xs font-bold text-orange-800">{l.ask.by === 'guest' ? 'The guest asked' : `${l.ask.by} asked`} to {Number(l.ask.qty) === 0 ? 'cancel it' : `make it ${l.ask.qty}`}</span>}
            </span>
            <span className="font-semibold tabular-nums">{inr(l.qty * l.price)}</span>
            {sent && <LineChip st={l.st} />}
            {canCancel(l) && (
              <button type="button" onClick={() => setKill(kill === l.lid ? null : l.lid)} aria-expanded={kill === l.lid} aria-label={`Cancel ${l.name}`}
                className="w-11 h-11 -my-1.5 -mr-1.5 rounded-xl grid place-items-center text-red-700 flex-shrink-0"><X size={18} /></button>
            )}
          </div>
          {kill === l.lid && canCancel(l) && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 space-y-2">
              <p className="text-sm font-bold">{l.st === 'new' ? 'Why cancel it?' : owner ? `${l.st === 'cooking' ? 'Cooking has started' : l.st === 'ready' ? 'It is ready' : 'It is served'}. Why take it off the bill?` : 'Cooking has started. Only the owner can cancel it. Why?'}</p>
              <div className="flex flex-wrap gap-2">
                {(owner && l.st !== 'new' ? ALLOW : CANCEL_DISH).map((w) => (
                  <button key={w} type="button" disabled={!!busy} onClick={() => { setKill(null); onStop(l, w); }} className={CHIP}>{!owner && l.st !== 'new' ? `Ask the owner: ${w}` : w}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
      {(r.gone || []).map((g) => (
        <p key={g.lid} className="text-[13px] text-gray-600"><span className="line-through">{g.qty} × {g.name}</span> · {whyWords(g.why)}{g.by && g.by !== 'Kitchen' ? ` · ${g.by}` : ''}</p>
      ))}
      {r.note && <p className="text-xs font-semibold text-amber-800">Note: {r.note}</p>}
      {r.status === 'cancelled' && r.why && <p className="text-[13px] text-gray-600">Cancelled: {whyWords(r.why)}</p>}
      {open && r.status === 'held' && <button type="button" onClick={onCheck} className={`${DARK} w-full`}><ChefHat size={17} /> Check order</button>}
      {children}
    </div>
  );
}
