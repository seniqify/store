// Small parts the guest's table page shares between its screens (mockup canvas
// Qf2yCb3EiepaobRhxrSNim). Every word comes in through `t`, never from here.
import { useState } from 'react';
import { ChevronLeft, Globe, Minus, Plus, Utensils } from 'lucide-react';
import FoodMark from '../product/FoodMark';

/** A dish photo that never leaves a broken picture: no photo, or one that fails, is a quiet tile. */
export function Photo({ src, className = '', tint = '#c2410c', icon = 26, eager = false }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className={`grid place-items-center ${className}`} style={{ backgroundColor: `${tint}14`, color: `${tint}80` }} aria-hidden="true">
        <Utensils size={icon} />
      </span>
    );
  }
  return <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} className={`object-cover bg-gray-100 ${className}`} />;
}

export function LangButton({ t, onClick, light = false }) {
  return (
    <button type="button" onClick={onClick} aria-label={`${t.changeLang}: ${t.lang}`}
      className={`h-11 px-3.5 rounded-full text-base font-semibold text-gray-900 bg-white inline-flex items-center gap-2 flex-shrink-0 ${light ? '' : 'border-[1.5px] border-gray-300'}`}>
      <Globe size={18} strokeWidth={1.9} aria-hidden="true" /> {t.lang}
    </button>
  );
}

export function TopBar({ title, sub, onBack, t, right }) {
  return (
    <div className="sticky top-0 z-20 bg-white border-b border-gray-200 pl-2 pr-4 py-2.5 flex items-center gap-1">
      {onBack && (
        <button type="button" onClick={onBack} aria-label={t.back} className="w-[46px] h-[46px] grid place-items-center text-gray-900 flex-shrink-0">
          <ChevronLeft size={24} strokeWidth={2.2} />
        </button>
      )}
      <div className={`flex-1 min-w-0 ${onBack ? '' : 'pl-2'}`}>
        <h1 className="text-[22px] font-extrabold text-gray-900 leading-[1.15]">{title}</h1>
        {sub && <p className="text-[15px] text-gray-600 truncate">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Sticky bottom bar. */
export function BottomBar({ children }) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-20">
      <div className="max-w-md mx-auto bg-white border-t border-gray-200 px-5 pt-3 space-y-2"
           style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}>
        {children}
      </div>
    </div>
  );
}

/** − 2 + , filled in the shop's colour (on a photo) or outlined (in a list). */
export function Stepper({ qty, onLess, onMore, t, name, brand, filled = false, tall = false, className = '' }) {
  const h = tall ? 56 : 44;
  return (
    <div className={`flex items-center justify-between ${filled ? 'rounded-full text-white shadow-[0_3px_10px_rgba(0,0,0,0.26)]' : 'rounded-[14px] border-[1.5px] border-gray-300 bg-white text-gray-900'} ${className}`}
         style={filled ? { backgroundColor: brand } : undefined}>
      <button type="button" onClick={onLess} aria-label={`${t.fewer}: ${name}`} className="w-11 grid place-items-center" style={{ height: h, color: filled ? '#fff' : brand }}><Minus size={tall ? 22 : 19} strokeWidth={2.6} /></button>
      <span className={`min-w-[20px] text-center font-extrabold ${tall ? 'text-[21px]' : 'text-lg'}`} aria-live="polite">{qty}</span>
      <button type="button" onClick={onMore} aria-label={`${t.moreOne}: ${name}`} className="w-11 grid place-items-center" style={{ height: h, color: filled ? '#fff' : brand }}><Plus size={tall ? 22 : 19} strokeWidth={2.6} /></button>
    </div>
  );
}

/** A choice button: outlined, and in the shop's colour once picked. */
export function Pick({ on, onClick, brand, children, className = '' }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`border-2 font-bold ${on ? '' : 'border-gray-300 bg-white text-gray-900'} ${className}`}
      style={on ? { borderColor: brand, backgroundColor: `${brand}14`, color: brand } : undefined}>
      {children}
    </button>
  );
}

export function NameLine({ p, name, size = 16, weight = 'font-semibold', mark = 14 }) {
  return (
    <span className="flex items-start gap-1.5 min-w-0">
      {p.foodType && <FoodMark type={p.foodType} size={mark} className="mt-[3px]" />}
      <span className={`flex-1 min-w-0 break-words text-gray-900 leading-[1.22] ${weight}`} style={{ fontSize: size, fontStretch: '92%' }}>{name}</span>
    </span>
  );
}
