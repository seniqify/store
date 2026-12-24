// The kitchen screen's cards: one card per dish, and a STOP card for a dish
// somebody called off after the kitchen had it. Big text: cooks read it from
// across the room. The cards come from kitchenCards (src/utils/dineFlow.js).
import { useState } from 'react';
import FoodMark from '../product/FoodMark';
import { askWords } from '../../utils/menuText';
import { kitchenButton, kotLine, whyWords } from '../../utils/dineFlow';

const BUTTON_CLASS = {
  new:     'bg-blue-700 text-white',
  cooking: 'bg-green-700 text-white',
  ready:   'bg-white text-gray-900 border border-gray-400',
};

const dishWords = (c) => <>{c.name}{c.variant ? <span className="font-bold text-gray-600"> ({c.variant})</span> : null}</>;

export function DishCard({ card: c, partName = '', onNext, onCant }) {
  const [asking, setAsking] = useState(false);
  const cant = (from) => { setAsking(false); onCant(c, from); };
  return (
    <article className={`bg-white rounded-2xl p-3.5 space-y-2.5 shadow-sm ${c.late ? 'border-2 border-red-600' : 'border border-gray-200'}`}>
      <div className="flex items-start gap-2.5">
        <p className="flex-1 min-w-0 text-[22px] font-extrabold leading-tight break-words">{c.place}</p>
        <span className={`flex-shrink-0 h-8 px-2.5 rounded-[10px] flex items-center text-[15px] font-extrabold tabular-nums ${c.late ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-900'}`}>
          {c.mins} min{c.late ? ' · late' : ''}
        </span>
      </div>
      <div>
        <p className="flex items-start gap-2.5 text-[21px] font-extrabold leading-snug">
          {c.foodType && <span className="flex mt-1.5"><FoodMark type={c.foodType} size={16} /></span>}
          <span className="min-w-0 break-words">{c.qty} × {dishWords(c)}</span>
        </p>
        {c.asks.length > 0 && <p className="text-[17px] font-extrabold text-red-700 mt-0.5">{askWords(c.asks)}</p>}
      </div>
      {c.was > c.qty && <p className="px-2.5 py-2 rounded-[10px] bg-red-700 text-white text-[16px] font-extrabold">Changed: make {c.qty}, not {c.was}</p>}
      {c.note && <p className="px-2.5 py-2 rounded-[10px] bg-amber-100 border border-amber-300 text-[15px] font-bold text-amber-950 break-words">{c.note}</p>}
      {c.asking && c.stage !== 'ready' && <p className="text-[14px] font-bold text-orange-800">The guest asked to change this. Wait for the answer if you can.</p>}
      <p className="text-[13.5px] font-bold text-gray-600">{kotLine(c)}{partName ? ` · ${partName}` : ''}</p>
      <button type="button" onClick={() => onNext(c)} className={`w-full h-[52px] rounded-xl text-[17px] font-extrabold ${BUTTON_CLASS[c.stage]}`}>
        {kitchenButton(c)}
      </button>
      {c.kind === 'table' && c.stage !== 'ready' && (asking ? (
        <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 space-y-2">
          <p className="text-[15px] font-extrabold text-red-950">Can’t make it?</p>
          <button type="button" onClick={() => cant('soldout')} className="w-full h-12 rounded-xl bg-white border border-gray-400 text-[15px] font-extrabold">Sold out for today</button>
          <button type="button" onClick={() => cant('kitchen')} className="w-full h-12 rounded-xl bg-white border border-gray-400 text-[15px] font-extrabold">Only this order</button>
          <button type="button" onClick={() => setAsking(false)} className="w-full min-h-[44px] text-[14px] font-bold text-gray-700 underline underline-offset-2">Go back</button>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className="w-full min-h-[44px] text-[14px] font-semibold text-gray-600 underline underline-offset-2">Can’t make it</button>
      ))}
    </article>
  );
}

export function StopCard({ card: c, onSeen }) {
  return (
    <article className="bg-red-700 text-white rounded-2xl p-3.5 space-y-2 shadow-sm">
      <p className="text-[22px] font-extrabold leading-tight">STOP · {c.place}</p>
      <p className="text-[21px] font-extrabold leading-snug line-through decoration-2 break-words">{c.qty} × {c.name}{c.variant ? ` (${c.variant})` : ''}</p>
      <p className="text-[14px] font-bold">{kotLine(c)}{c.why ? ` · ${whyWords(c.why)}` : ''}</p>
      <button type="button" onClick={() => onSeen(c)} className="w-full h-[52px] rounded-xl bg-white text-red-800 text-[17px] font-extrabold">OK, stopped</button>
    </article>
  );
}
