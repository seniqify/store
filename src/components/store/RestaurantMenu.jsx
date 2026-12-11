// A restaurant's main page (pocketlink.store/<shop>): how the guest is eating
// (dine-in, takeaway, delivery) and the menu as a list, in the same design as
// the table page (src/pages/TablePage.jsx). Founder, 2026-11-30: the restaurant
// page must not look like a product shop, and takeaway must not ask for an
// address. The cart and checkout stay the shop's own (Home.jsx).
import { useState } from 'react';
import { Minus, Plus, Nfc, ShoppingBag, Truck, Utensils } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import { resolveSelection, hasAnyOptions, buildCartItem } from '../../utils/variants';
import { menuSections, dishAvailable, inr } from '../../utils/dine';

const MODE_LOOK = {
  dinein:   { label: 'Dine-in',  Icon: Utensils },
  takeaway: { label: 'Takeaway', Icon: ShoppingBag },
  delivery: { label: 'Delivery', Icon: Truck },
};

/** "How are you eating today?" One tap, and the checkout follows it. */
export function OrderModes({ modes, mode, onMode, primary }) {
  if (modes.length < 2) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-1.5 flex gap-1.5" role="group" aria-label="How are you ordering?">
      {modes.map((m) => {
        const { label, Icon } = MODE_LOOK[m];
        const on = mode === m;
        return (
          <button key={m} type="button" aria-pressed={on} onClick={() => onMode(m)}
            className={`flex-1 min-h-[46px] rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 transition ${on ? 'text-white shadow-sm' : 'text-gray-700 hover:bg-gray-50'}`}
            style={on ? { backgroundColor: primary } : undefined}>
            <Icon size={16} /> {label}
          </button>
        );
      })}
    </div>
  );
}

/** What each choice means, in one line under the switch. */
export function ModeNote({ mode, primary, hint = false }) {
  if (mode === 'dinein') {
    return (
      <div className="rounded-2xl border p-4 flex gap-3 items-start" style={{ backgroundColor: `${primary}12`, borderColor: hint ? '#dc2626' : `${primary}40` }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: primary }}><Nfc size={20} /></span>
        <div>
          <p className="text-[15px] font-extrabold text-gray-900">At the restaurant or in your room? Order from there</p>
          <p className="text-[13px] text-gray-700 leading-relaxed mt-0.5">
            Tap your phone on the card on your table or in your room, or scan its QR code. Your order goes straight to the kitchen, and you pay at the end (in a room: at checkout). No address needed.
          </p>
          {hint && <p className="text-[13px] font-bold text-red-700 mt-1">To order from here, pick Takeaway or Delivery above.</p>}
        </div>
      </div>
    );
  }
  return (
    <p className="text-[13px] text-gray-600 px-1">
      {mode === 'takeaway'
        ? 'Order now and pick it up at the counter. Just your name and phone number, no address.'
        : 'We deliver it hot to your door.'}
    </p>
  );
}

/**
 * The menu as a list: sections in the shop's category order, the dish photo on
 * the right, the veg / non-veg mark, ADD and a stepper. A dish with sizes or
 * extras opens its page to choose. `readOnly` (dine-in on the main page) shows
 * the menu without ADD: guests order from the table card instead.
 */
export default function RestaurantMenu({ products, categories, activeCategory, cart, onAdd, onIncrease, onDecrease, onOpenDetail, readOnly, primary }) {
  const [vegOnly, setVegOnly] = useState(false);
  const sections = menuSections(products, categories, { cat: activeCategory || 'all', vegOnly });
  const hasVeg = products.some((p) => p.foodType);
  const count = (p) => cart.filter((l) => String(l.id) === String(p.id) || String(l.id).startsWith(`${p.id}::`)).reduce((a, l) => a + l.qty, 0);
  const total = sections.reduce((a, s) => a + s.items.length, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-extrabold text-gray-900">Menu <span className="text-gray-400 font-bold">· {total} {total === 1 ? 'dish' : 'dishes'}</span></h2>
        {hasVeg && (
          <button type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}
            className={`flex-shrink-0 h-[38px] pl-2 pr-3 rounded-full border text-[13px] font-bold flex items-center gap-2 ${vegOnly ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-300 bg-white text-gray-700'}`}>
            <span className={`relative w-8 h-5 rounded-full ${vegOnly ? 'bg-green-700' : 'bg-gray-400'}`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${vegOnly ? 'left-3.5' : 'left-0.5'}`} />
            </span>
            Veg only
          </button>
        )}
      </div>

      {sections.length === 0 && <p className="py-8 text-center text-sm text-gray-500">No dishes here.</p>}

      {sections.map((sec) => (
        <section key={sec.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 pt-3.5 pb-1">
          <h3 className="text-[15px] font-extrabold text-gray-900 flex items-baseline gap-2">{sec.name} <span className="text-xs font-semibold text-gray-500">{sec.items.length} {sec.items.length === 1 ? 'dish' : 'dishes'}</span></h3>
          <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
            {sec.items.map((p) => {
              const ok = dishAvailable(p);
              const opts = hasAnyOptions(p);
              const q = count(p);
              const { price } = resolveSelection(p, null, []);
              const line = cart.find((l) => String(l.id) === String(p.id));
              const pad = p.image ? '-mt-[19px]' : '';
              return (
                <div key={p.id} className="flex gap-3 py-3.5 border-b border-gray-100 items-start">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {p.foodType && <FoodMark type={p.foodType} size={14} />}
                      {p.badge && <span className="text-[11px] font-extrabold text-orange-800 bg-orange-100 rounded-md px-1.5 py-0.5">{p.badge}</span>}
                    </div>
                    <button type="button" onClick={() => onOpenDetail(p.id)} className="block text-left text-[15.5px] font-bold text-gray-900 leading-snug hover:underline underline-offset-2">{p.name}</button>
                    <p className="text-[15px] font-extrabold text-gray-900">{inr(price)}{opts && <span className="text-xs font-semibold text-gray-500"> onwards</span>}</p>
                    {p.description && <p className="text-[12.5px] text-gray-600 leading-snug line-clamp-2">{p.description}</p>}
                  </div>
                  <div className={p.image ? 'w-28 flex-shrink-0 flex flex-col items-center' : 'flex-shrink-0 self-center'}>
                    {p.image && (
                      <button type="button" onClick={() => onOpenDetail(p.id)} aria-label={`See ${p.name}`} className="block">
                        <img src={p.image} alt="" loading="lazy" className="w-28 h-[104px] rounded-[14px] object-cover bg-gray-100" />
                      </button>
                    )}
                    {readOnly ? null : !ok ? (
                      <span className={`${pad} relative h-9 px-3 rounded-[10px] bg-gray-900 text-white text-xs font-bold grid place-items-center`}>Sold out</span>
                    ) : q === 0 || opts ? (
                      <button type="button" onClick={() => (opts ? onOpenDetail(p.id) : onAdd(buildCartItem(p, null, [])))} aria-label={`Add ${p.name}`}
                        className={`${pad} relative w-[92px] h-[38px] rounded-[10px] border bg-white text-sm font-extrabold tracking-wide shadow-[0_2px_8px_rgba(0,0,0,0.10)]`}
                        style={{ borderColor: primary, color: primary }}>
                        {q > 0 ? `${q} · ADD` : 'ADD'}
                      </button>
                    ) : (
                      <div className={`${pad} relative w-[92px] h-[38px] rounded-[10px] text-white flex items-center justify-between shadow-[0_2px_8px_rgba(0,0,0,0.14)]`}
                           style={{ backgroundColor: primary }}>
                        <button type="button" onClick={() => onDecrease(line.id)} aria-label={`One less ${p.name}`} className="w-9 h-[38px] grid place-items-center"><Minus size={16} strokeWidth={3} /></button>
                        <span className="text-[15px] font-extrabold">{q}</span>
                        <button type="button" onClick={() => onIncrease(line.id)} aria-label={`One more ${p.name}`} className="w-9 h-[38px] grid place-items-center"><Plus size={16} strokeWidth={3} /></button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
