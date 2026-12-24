// Checking a guest's order before the kitchen gets it: read it back, correct
// it, send it. The waiter's phone and Manage › Tables open the same sheet.
// Only the differences travel (draftChanges); the database refuses them when
// the guest changed the order in the meantime.
import { useEffect, useState } from 'react';
import { ChefHat, ChevronLeft, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import DishPick from './DishPick';
import { CHIP, Card } from './FloorCards';
import { inr, lineKey, placeName } from '../../utils/dine';
import { CANCEL_ORDER, TAKE_OFF, draftChanges, draftKept, draftOf, draftTotal, mmss, plural } from '../../utils/dineFlow';
import { TEXT, askWords, asksFor } from '../../utils/menuText';
import { resolveSelection } from '../../utils/variants';

const SMALL = 'min-h-[44px] px-3 rounded-xl border border-gray-300 bg-white text-sm font-bold flex items-center gap-1.5 disabled:opacity-40';

function Step({ qty, name, disabled, onStep }) {
  return (
    <span className="flex-shrink-0 h-11 rounded-xl border border-gray-300 bg-white flex items-center">
      <button type="button" disabled={disabled || qty <= 1} onClick={() => onStep(-1)} aria-label={`One less ${name}`} className="w-11 h-11 grid place-items-center disabled:opacity-30"><Minus size={17} strokeWidth={2.8} /></button>
      <b className="min-w-[24px] text-center text-[17px] tabular-nums">{qty}</b>
      <button type="button" disabled={disabled || qty >= 50} onClick={() => onStep(1)} aria-label={`One more ${name}`} className="w-11 h-11 grid place-items-center disabled:opacity-30"><Plus size={17} strokeWidth={2.8} /></button>
    </span>
  );
}

export default function CheckOrder({ table, round, now, products, categories = [], colors, busy, err, onBack, onSend, onCancel }) {
  const [d, setD] = useState(() => draftOf(round));
  const [moved, setMoved] = useState(false);        // the guest changed it while this was open
  const [open, setOpen] = useState(null);           // { key, what: 'why' | 'asks' }
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  if (round.rev !== d.rev) { setD(draftOf(round)); setMoved(true); setOpen(null); }

  // The phone's Back button closes the sheet, not the page.
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  const lock = round.editing || Boolean(busy);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const chips = (l) => { const p = byId.get(String(l.productId ?? l.id)); const a = asksFor(p || { name: l.name, foodType: l.foodType }, categories.find((c) => c.id === p?.category)); return [...(a.spice ? ['less_spicy', 'extra_spicy'] : []), ...a.words]; };
  const line = (lid, change) => setD((x) => ({ ...x, lines: x.lines.map((l) => (l.lid === lid ? { ...l, ...change(l) } : l)) }));
  const extra = (key, change) => setD((x) => ({ ...x, added: x.added.map((l) => (l.key === key ? { ...l, ...change(l) } : l)).filter((l) => l.qty > 0) }));
  // Less and extra spicy: one or the other.
  const flip = (asks, a) => (asks.includes(a) ? asks.filter((x) => x !== a) : [...asks.filter((x) => !(a.endsWith('_spicy') && x.endsWith('_spicy'))), a]);
  const add = (p, variant, extras) => {
    const key = lineKey(p.id, variant, extras);
    const { price } = resolveSelection(p, variant || undefined, extras);
    setD((x) => ({ ...x, added: x.added.some((l) => l.key === key)
      ? x.added.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + 1) } : l))
      : [...x.added, { key, id: p.id, name: p.name, price, qty: 1, variant, extras, asks: [], foodType: p.foodType || '' }] }));
    setAdding(false);
  };
  const kept = draftKept(d);
  const guest = String(table.session?.guestName || '').split(' ')[0];

  const askRow = (l, on) => (
    <div className="flex flex-wrap gap-2">
      {chips(l).map((a) => (
        <button key={a} type="button" aria-pressed={l.asks.includes(a)} onClick={() => on(flip(l.asks, a))}
          className={`min-h-[44px] px-3.5 rounded-full border text-sm font-bold ${l.asks.includes(a) ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-900'}`}>{TEXT.en.ask[a]}</button>
      ))}
    </div>
  );
  const head = (l, on) => (
    <div className="flex items-start gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-[16px] font-extrabold text-gray-900 leading-snug">{l.foodType && <FoodMark type={l.foodType} size={13} className="mr-1.5" />}{l.name}{l.variant || l.extras?.length ? <span className="font-bold text-gray-600"> ({[l.variant, ...(l.extras || [])].filter(Boolean).join(', ')})</span> : null}</p>
        {l.asks.length > 0 && <p className="text-sm font-bold text-red-700">{askWords(l.asks)}</p>}
        <p className="text-[13px] text-gray-600">{l.was == null ? 'You added this' : l.qty !== l.was ? `Guest asked for ${l.was}` : inr(l.qty * l.price)}</p>
      </div>
      <Step qty={l.qty} name={l.name} disabled={lock} onStep={on} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={`Check the order of ${placeName(table)}`}>
      <div className="w-full h-full sm:h-auto sm:max-h-[94vh] sm:max-w-lg bg-[#f5f6f5] sm:rounded-3xl flex flex-col overflow-hidden text-gray-900">
        <div className="flex items-center gap-1 bg-white border-b border-gray-200 px-2 py-2">
          <button type="button" onClick={onBack} aria-label="Back" className="w-11 h-11 rounded-xl grid place-items-center"><ChevronLeft size={24} /></button>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold leading-tight truncate">{placeName(table)}{guest ? ` · ${guest}` : ''}</h2>
            <p className="text-[13px] text-gray-600">Waiting <b className="tabular-nums">{mmss((now - new Date(round.createdAt).getTime()) / 1000)}</b></p>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
          {round.editing ? (
            <Card tone="amber"><p className="text-[15px]"><b>The guest is changing this order right now.</b> You can send it once they finish.</p></Card>
          ) : moved ? (
            <Card tone="amber"><p className="text-[15px]"><b>The guest changed this order.</b> Look at it again before you send it.</p></Card>
          ) : <p className="text-sm text-gray-700">Read it back to the guest, correct it, then send it.</p>}
          {round.why && <Card tone="red"><p className="text-[15px] font-bold">{round.why}</p></Card>}

          {d.lines.map((l) => (l.why ? (
            <div key={l.lid} className="rounded-2xl border border-gray-200 bg-gray-100 p-3.5 flex items-center gap-3">
              <p className="flex-1 min-w-0 text-[15px]"><span className="line-through text-gray-600">{l.qty} × {l.name}</span><span className="block text-sm font-bold text-red-700">{l.why}</span></p>
              <button type="button" disabled={lock} onClick={() => line(l.lid, () => ({ why: '' }))} className={SMALL}>Put back</button>
            </div>
          ) : (
            <div key={l.lid} className="rounded-2xl border border-gray-200 bg-white p-3.5 space-y-2.5">
              {head(l, (n) => line(l.lid, (x) => ({ qty: x.qty + n })))}
              {open?.key === l.lid && open.what === 'why' && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 space-y-2">
                  <p className="text-sm font-bold">Why remove it?</p>
                  <div className="flex flex-wrap gap-2">{TAKE_OFF.map((w) => <button key={w} type="button" onClick={() => { line(l.lid, () => ({ why: w })); setOpen(null); }} className={CHIP}>{w}</button>)}</div>
                </div>
              )}
              {open?.key === l.lid && open.what === 'asks' && askRow(l, (asks) => line(l.lid, () => ({ asks })))}
              <div className="flex gap-2">
                {chips(l).length > 0 && <button type="button" disabled={lock} aria-expanded={open?.key === l.lid && open.what === 'asks'} onClick={() => setOpen(open?.key === l.lid && open.what === 'asks' ? null : { key: l.lid, what: 'asks' })} className={SMALL}><Pencil size={15} /> Note</button>}
                <button type="button" disabled={lock} aria-expanded={open?.key === l.lid && open.what === 'why'} onClick={() => setOpen(open?.key === l.lid && open.what === 'why' ? null : { key: l.lid, what: 'why' })} className={`${SMALL} text-red-700`}><Trash2 size={15} /> Remove</button>
              </div>
            </div>
          )))}
          {d.added.map((l) => (
            <div key={l.key} className="rounded-2xl border border-emerald-300 bg-white p-3.5 space-y-2.5">
              {head(l, (n) => extra(l.key, (x) => ({ qty: x.qty + n })))}
              {chips(l).length > 0 && askRow(l, (asks) => extra(l.key, () => ({ asks })))}
              <button type="button" disabled={lock} onClick={() => extra(l.key, () => ({ qty: 0 }))} className={`${SMALL} text-red-700`}><Trash2 size={15} /> Remove</button>
            </div>
          ))}

          {adding ? (
            <div className="rounded-2xl border border-gray-200 bg-white p-3.5 space-y-2">
              <div className="flex items-center justify-between"><p className="text-[15px] font-extrabold">Add a dish</p><button type="button" onClick={() => setAdding(false)} className="min-h-[44px] px-2 text-sm font-bold underline underline-offset-2">Close</button></div>
              <DishPick products={products} colors={colors} onAdd={add} />
            </div>
          ) : (
            <button type="button" disabled={lock} onClick={() => setAdding(true)} className="w-full min-h-[48px] rounded-xl border border-gray-300 bg-white text-[15px] font-bold flex items-center justify-center gap-2 disabled:opacity-40"><Plus size={17} /> Add a dish</button>
          )}

          <div>
            <label htmlFor="check-note" className="block text-sm font-extrabold mb-1.5">Note for the kitchen</label>
            <input id="check-note" value={d.note} maxLength={200} disabled={lock} autoComplete="off" onChange={(e) => setD((x) => ({ ...x, note: e.target.value }))} placeholder="Prints on every slip"
              className="w-full h-12 rounded-xl border border-gray-300 bg-white px-3 text-base" />
          </div>

          {all ? (
            <Card tone="red">
              <p className="text-[15px] font-extrabold">Cancel the whole order?</p>
              <div className="flex flex-wrap gap-2">{CANCEL_ORDER.map((w) => <button key={w} type="button" disabled={Boolean(busy)} onClick={() => onCancel(w)} className={CHIP}>{w}</button>)}</div>
              <button type="button" onClick={() => setAll(false)} className="min-h-[44px] text-sm font-bold underline underline-offset-2">No, go back</button>
            </Card>
          ) : <button type="button" disabled={lock} onClick={() => setAll(true)} className="w-full min-h-[44px] text-sm font-bold text-red-700 underline underline-offset-2 disabled:opacity-40">Cancel the whole order</button>}
        </div>

        <div className="bg-white border-t border-gray-200 px-3.5 pt-3 space-y-2" style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}>
          {err && <p role="alert" className="text-sm font-bold text-red-700">{err}</p>}
          <div className="flex items-center justify-between text-[15px]"><span>{plural(kept.length, 'dish')}</span><b className="text-[19px]">{inr(draftTotal(d))}</b></div>
          <button type="button" disabled={lock || !kept.length} onClick={() => { setMoved(false); onSend(draftChanges(d), d.note.trim()); }}
            className="w-full min-h-[54px] rounded-2xl text-white text-[16px] font-extrabold flex items-center justify-center gap-2 disabled:opacity-50" style={{ backgroundColor: colors.button }}>
            <ChefHat size={20} /> {busy ? 'Sending…' : kept.length ? `Send ${plural(kept.length, 'dish')} to the kitchen` : 'No dishes left'}
          </button>
        </div>
      </div>
    </div>
  );
}
