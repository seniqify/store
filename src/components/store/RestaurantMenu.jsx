// A restaurant's main page (pocketlink.store/<shop>): how the guest is eating
// (dine-in, takeaway, delivery) and the menu as a list, in the same design as
// the table page (src/pages/TablePage.jsx). Founder, 2026-11-30: the restaurant
// page must not look like a product shop, and takeaway must not ask for an
// address. The cart and checkout stay the shop's own (Home.jsx).
import { useState } from 'react';
import { Globe, Minus, Plus, Nfc, ShoppingBag, Truck, Utensils } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import { resolveSelection, hasAnyOptions, buildCartItem } from '../../utils/variants';
import { menuSections, dishAvailable, inr } from '../../utils/dine';
import { TEXT, badgeText, catName, dishAbout, dishName, fill, langInfo } from '../../utils/menuText';

const MODE_LOOK = {
  dinein:   { word: 'dineIn',   Icon: Utensils },
  takeaway: { word: 'takeaway', Icon: ShoppingBag },
  delivery: { word: 'delivery', Icon: Truck },
};

/** The menu's language, picked from a list in each language's own letters. */
export function MenuLang({ langs, lang, onLang }) {
  if (langs.length < 2) return null;
  return (
    <label className="relative flex-shrink-0 h-[38px] pl-3 pr-3 rounded-full border border-gray-300 bg-white text-[13px] font-bold text-gray-900 inline-flex items-center gap-1.5 focus-within:ring-2 focus-within:ring-gray-400">
      <Globe size={15} aria-hidden="true" /> {langInfo(lang).name}
      <select value={lang} onChange={(e) => onLang(e.target.value)} aria-label={TEXT[lang].changeLang}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base">
        {langs.map((c) => <option key={c} value={c}>{langInfo(c).name}</option>)}
      </select>
    </label>
  );
}

/** "How are you eating today?" One tap, and the checkout follows it. */
export function OrderModes({ modes, mode, onMode, primary, lang = 'en' }) {
  if (modes.length < 2) return null;
  const t = TEXT[lang] || TEXT.en;
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-1.5 flex gap-1.5" role="group" aria-label="How are you ordering?">
      {modes.map((m) => {
        const { word, Icon } = MODE_LOOK[m];
        const on = mode === m;
        return (
          <button key={m} type="button" aria-pressed={on} onClick={() => onMode(m)}
            className={`flex-1 min-h-[46px] px-1.5 leading-tight rounded-xl text-sm font-extrabold flex items-center justify-center gap-1.5 transition ${on ? 'text-white shadow-sm' : 'text-gray-700 hover:bg-gray-50'}`}
            style={on ? { backgroundColor: primary } : undefined}>
            <Icon size={16} className="flex-shrink-0" /> {t[word]}
          </button>
        );
      })}
    </div>
  );
}

/** What each choice means, in one line under the switch. */
export function ModeNote({ mode, primary, hint = false, lang = 'en' }) {
  const t = TEXT[lang] || TEXT.en;
  if (mode === 'dinein') {
    return (
      <div className="rounded-2xl border p-4 flex gap-3 items-start" style={{ backgroundColor: `${primary}12`, borderColor: hint ? '#dc2626' : `${primary}40` }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: primary }}><Nfc size={20} /></span>
        <div>
          <p className="text-[15px] font-extrabold text-gray-900">{t.dineTitle}</p>
          <p className="text-[13px] text-gray-700 leading-relaxed mt-0.5">
            {t.dineNote}
          </p>
          {hint && <p className="text-[13px] font-bold text-red-700 mt-1">{t.dineHint}</p>}
        </div>
      </div>
    );
  }
  return (
    <p className="text-[13px] text-gray-600 px-1">
      {mode === 'takeaway' ? t.takeNote : t.deliverNote}
    </p>
  );
}

/**
 * The menu as a list: sections in the shop's category order, the dish photo on
 * the right, the veg / non-veg mark, ADD and a stepper. A dish with sizes or
 * extras opens its page to choose. `readOnly` (dine-in on the main page) shows
 * the menu without ADD: guests order from the table card instead.
 */
export default function RestaurantMenu({ products, categories, activeCategory, cart, onAdd, onIncrease, onDecrease, onOpenDetail, readOnly, primary, lang = 'en', langs = [], onLang }) {
  const t = TEXT[lang] || TEXT.en;
  const [vegOnly, setVegOnly] = useState(false);
  const sections = menuSections(products, categories, { cat: activeCategory || 'all', vegOnly });
  const hasVeg = products.some((p) => p.foodType);
  const count = (p) => cart.filter((l) => String(l.id) === String(p.id) || String(l.id).startsWith(`${p.id}::`)).reduce((a, l) => a + l.qty, 0);
  const total = sections.reduce((a, s) => a + s.items.length, 0);
  const secName = (sec) => { const c = categories.find((x) => x.id === sec.id); return c ? catName(c, lang) : sec.id === '__more' && sec.name === 'More' ? t.other : t.menu; };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-x-2 gap-y-2 flex-wrap">
        <h2 className="text-base font-extrabold text-gray-900">{t.menu} <span className="text-gray-400 font-bold">· {total} {total === 1 ? t.dish1 : t.dishN}</span></h2>
        <div className="flex items-center gap-2">
        {onLang && <MenuLang langs={langs} lang={lang} onLang={onLang} />}
        {hasVeg && (
          <button type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}
            className={`flex-shrink-0 h-[38px] pl-2 pr-3 rounded-full border text-[13px] font-bold flex items-center gap-2 ${vegOnly ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-300 bg-white text-gray-700'}`}>
            <span className={`relative w-8 h-5 rounded-full ${vegOnly ? 'bg-green-700' : 'bg-gray-400'}`}>
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${vegOnly ? 'left-3.5' : 'left-0.5'}`} />
            </span>
            {t.vegOnly}
          </button>
        )}
        </div>
      </div>

      {sections.length === 0 && <p className="py-8 text-center text-sm text-gray-500">{t.noDishes}</p>}

      {sections.map((sec) => (
        <section key={sec.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 pt-3.5 pb-1">
          <h3 className="text-[15px] font-extrabold text-gray-900 flex items-baseline gap-2">{secName(sec)} <span className="text-xs font-semibold text-gray-500">{sec.items.length} {sec.items.length === 1 ? t.dish1 : t.dishN}</span></h3>
          <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
            {sec.items.map((p) => {
              const ok = dishAvailable(p);
              const opts = hasAnyOptions(p);
              const q = count(p);
              const { price } = resolveSelection(p, null, []);
              const line = cart.find((l) => String(l.id) === String(p.id));
              const pad = p.image ? '-mt-[19px]' : '';
              const name = dishName(p, lang);
              const about = dishAbout(p, lang);
              return (
                <div key={p.id} className="flex gap-3 py-3.5 border-b border-gray-100 items-start">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {p.foodType && <FoodMark type={p.foodType} size={14} />}
                      {p.badge && <span className="text-[11px] font-extrabold text-orange-800 bg-orange-100 rounded-md px-1.5 py-0.5">{badgeText(p.badge, t)}</span>}
                    </div>
                    <button type="button" onClick={() => onOpenDetail(p.id)} className="block text-left text-[15.5px] font-bold text-gray-900 leading-snug hover:underline underline-offset-2">{name}</button>
                    <p className="text-[15px] font-extrabold text-gray-900">{opts ? fill(t.from, { amt: inr(price) }) : inr(price)}</p>
                    {about && <p className="text-[12.5px] text-gray-600 leading-snug line-clamp-2">{about}</p>}
                  </div>
                  <div className={p.image ? 'w-28 flex-shrink-0 flex flex-col items-center' : 'flex-shrink-0 self-center'}>
                    {p.image && (
                      <button type="button" onClick={() => onOpenDetail(p.id)} aria-label={name} className="block">
                        <img src={p.image} alt="" loading="lazy" className="w-28 h-[104px] rounded-[14px] object-cover bg-gray-100" />
                      </button>
                    )}
                    {readOnly ? null : !ok ? (
                      <span className={`${pad} relative h-9 px-3 rounded-[10px] bg-gray-900 text-white text-xs font-bold grid place-items-center`}>{t.soldOut}</span>
                    ) : q === 0 || opts ? (
                      <button type="button" onClick={() => (opts ? onOpenDetail(p.id) : onAdd(buildCartItem(p, null, [])))} aria-label={`${t.addWord}: ${name}`}
                        className={`${pad} relative w-[92px] h-[38px] rounded-[10px] border bg-white text-sm font-extrabold tracking-wide shadow-[0_2px_8px_rgba(0,0,0,0.10)]`}
                        style={{ borderColor: primary, color: primary }}>
                        {q > 0 ? `${q} · ${t.addWord}` : t.addWord}
                      </button>
                    ) : (
                      <div className={`${pad} relative w-[92px] h-[38px] rounded-[10px] text-white flex items-center justify-between shadow-[0_2px_8px_rgba(0,0,0,0.14)]`}
                           style={{ backgroundColor: primary }}>
                        <button type="button" onClick={() => onDecrease(line.id)} aria-label={`${t.fewer}: ${name}`} className="w-9 h-[38px] grid place-items-center"><Minus size={16} strokeWidth={3} /></button>
                        <span className="text-[15px] font-extrabold">{q}</span>
                        <button type="button" onClick={() => onIncrease(line.id)} aria-label={`${t.moreOne}: ${name}`} className="w-9 h-[38px] grid place-items-center"><Plus size={16} strokeWidth={3} /></button>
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
