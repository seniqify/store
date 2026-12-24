// The guest's side of table ordering, up to the order: pick a language, the
// welcome, the photo menu and one dish (mockup canvas Qf2yCb3EiepaobRhxrSNim,
// 2026-12-21). Sending, status and paying are in pages/TablePage.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BellRing, Check, ChefHat, ChevronLeft, ChevronRight, Plus, Receipt, Search, X } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import HeroBanner from '../store/HeroBanner';
import { shopInitial, isImageSrc } from '../../utils/pinGate';
import { resolveSelection, variantExtrasOf, hasAnyOptions } from '../../utils/variants';
import { inr, menuSections, dishAvailable, cartTotals, waiterButton, waiterState } from '../../utils/dine';
import { addLine, dropLast } from '../../utils/dineCart';
import { dineCall } from '../../utils/dineService';
import {
  LANGS, TEXT, asksFor, badgeText, catName, dishAbout, dishMatches, dishName, fill, optionWord, placeText,
} from '../../utils/menuText';
import { ExtrasCard } from './GuestExtras';
import { LangButton, NameLine, Photo, Pick, Stepper } from './GuestUI';

function Cover({ config, colors }) {
  return config.coverImage
    ? <img src={config.coverImage} alt="" className="absolute inset-0 w-full h-full object-cover" />
    : <div className="absolute inset-0"><HeroBanner style={config.theme?.banner} primary={config.theme?.primary || colors.accent} primaryDark={config.theme?.primaryDark || colors.button} /></div>;
}

// ── Language first ───────────────────────────────────────────────────────────
export function LangScreen({ config, colors, langs, lang, place, onPick }) {
  // Before a pick: the restaurant's first language, with English under it. After: the guest's own.
  const first = lang || langs[0];
  const own = TEXT[first];
  return (
    <div className="min-h-screen bg-white">
      <div className="relative h-[270px] bg-gray-800 overflow-hidden">
        <Cover config={config} colors={colors} />
        <div className="absolute inset-0 bg-[rgba(20,12,8,0.58)]" />
        <div className="absolute left-6 right-6 bottom-6 text-white">
          <p className="text-base font-semibold mb-1">{placeText(lang ? own : TEXT.en, place)}{place.area ? ` · ${place.area}` : ''}</p>
          <h1 className="text-[32px] leading-[1.08] font-extrabold">{config.businessName}</h1>
        </div>
      </div>
      <div className="px-5 pt-6 pb-8 space-y-4">
        <p className="text-[21px] font-bold text-gray-900 leading-tight">
          <span lang={first} className="block">{own.pickLang}</span>
          {first !== 'en' && <span lang="en" className="block text-base font-medium text-gray-600 mt-0.5">{TEXT.en.pickLang}</span>}
        </p>
        <div className="grid grid-cols-2 gap-3">
          {LANGS.filter((l) => langs.includes(l.code)).map((l) => (
            <button key={l.code} type="button" lang={l.code} onClick={() => onPick(l.code)} aria-pressed={lang === l.code}
              className="min-h-[100px] rounded-[18px] border-[1.5px] border-gray-300 aria-pressed:border-gray-900 bg-white px-4 py-3 text-left flex flex-col justify-center active:scale-[0.98]">
              <span className="text-[27px] font-bold text-gray-900 leading-[1.3]">{l.name}</span>
              <span lang="en" className="text-sm text-gray-600">{l.code === 'en' ? 'A to Z' : l.en}</span>
            </button>
          ))}
        </div>
        <p className="text-sm text-gray-600 leading-snug">{(lang ? own : TEXT.en).pickHint}</p>
      </div>
    </div>
  );
}

// ── Welcome ──────────────────────────────────────────────────────────────────
export function HomeScreen({ slug, code, config, data, colors, brand, t, lang, many, popular, cart, go, openDish, liveSession, paidSession, setData, edit }) {
  const [busy, setBusy] = useState(false);
  const waiter = waiterButton(waiterState(data), t);
  const call = async () => {
    setBusy(true);
    try { setData(await dineCall(slug, code, 'waiter')); } catch { /* the button stays */ } finally { setBusy(false); }
  };
  return (
    <div className={`bg-white min-h-screen ${cart.length ? 'pb-28' : 'pb-8'}`}>
      <div className="relative h-[326px] bg-gray-800 overflow-hidden">
        <Cover config={config} colors={colors} />
        <div className="absolute inset-0 bg-[rgba(20,12,8,0.52)]" />
        <div className="absolute left-4 right-4 top-4 flex items-center gap-2.5">
          {isImageSrc(config.logo)
            ? <img src={config.logo} alt="" className="w-11 h-11 rounded-xl object-cover bg-white flex-shrink-0" />
            : <span className="w-11 h-11 rounded-xl grid place-items-center text-white text-lg font-extrabold flex-shrink-0" style={{ backgroundColor: brand }}>{config.logoEmoji || shopInitial(config.businessName)}</span>}
          <p className="flex-1 min-w-0 text-white text-base font-bold leading-tight line-clamp-2">{config.businessName}</p>
          {many && <LangButton t={t} light onClick={() => go('lang')} />}
        </div>
        <div className="absolute left-6 right-6 bottom-7 text-white">
          <p className="text-lg font-medium">{t.welcome}</p>
          <h1 className="text-[42px] leading-[1.15] font-extrabold break-words">{placeText(t, data.table)}</h1>
          <p className="text-[17px] leading-snug mt-1.5">{t.homeLine}</p>
        </div>
      </div>

      <div className="px-5 pt-5 space-y-3">
        {paidSession && (
          <button type="button" onClick={() => go('done')} className="w-full text-left rounded-[18px] border-[1.5px] border-emerald-300 bg-emerald-50 p-4 flex items-center gap-3">
            <Check size={22} className="text-emerald-700 flex-shrink-0" />
            <span className="flex-1 text-base font-bold text-emerald-900">{fill(t.paidSee, { amt: inr(paidSession.total) })}</span>
            <ChevronRight size={20} className="text-emerald-800" />
          </button>
        )}
        <button type="button" onClick={() => go('menu')} className="w-full min-h-[62px] rounded-[18px] text-white text-[21px] font-bold active:scale-[0.99]" style={{ backgroundColor: brand }}>{t.openMenu}</button>
        {liveSession && (
          <div className="grid grid-cols-[1fr_auto] gap-2.5">
            <button type="button" onClick={() => go('status')} className="min-h-[54px] rounded-[18px] border-[1.5px] border-gray-300 bg-white px-4 py-2 flex items-center gap-3 text-left">
              <ChefHat size={21} className="text-gray-900 flex-shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-[17px] font-semibold text-gray-900 leading-tight">{t.soFar}</span>
                <span className="block text-sm text-gray-600">{liveSession.rounds.some((r) => r.status === 'held') ? t.st.held : inr(liveSession.total)}</span>
              </span>
            </button>
            <button type="button" onClick={() => go('pay')} className="min-h-[54px] rounded-[18px] border-[1.5px] border-gray-300 bg-white px-4 text-[17px] font-semibold text-gray-900 flex items-center gap-2">
              <Receipt size={20} /> {t.billTitle}
            </button>
          </div>
        )}
        <button type="button" onClick={call} disabled={busy || waiterState(data) === 'sent'} aria-pressed={waiter.on}
          className={`w-full min-h-[54px] rounded-[18px] border-[1.5px] text-lg font-semibold flex items-center justify-center gap-2.5 ${waiter.on ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-900'}`}>
          {waiter.on ? <Check size={20} /> : <BellRing size={20} />} <span aria-live="polite">{waiter.label}</span>
        </button>
      </div>

      {popular.dishes.length > 0 && (
        <div className="pt-6">
          <h2 className="px-5 text-[19px] font-bold text-gray-900 mb-3">{popular.real ? t.popular : t.fromMenu}</h2>
          <div className="flex items-start gap-3 overflow-x-auto no-scrollbar px-5">
            {popular.dishes.map((p) => (
              <button key={p.id} type="button" onClick={() => openDish(p)} className="w-[136px] flex-shrink-0 text-left">
                <Photo src={p.image} tint={brand} eager className="w-[136px] h-[116px] rounded-[18px]" />
                <span className="block mt-2 text-base font-semibold text-gray-900 leading-tight break-words">{dishName(p, lang)}</span>
                <span className="block text-base font-bold text-gray-900">{inr(resolveSelection(p).price)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="px-5 pt-6 space-y-3">
        <ExtrasCard settings={data.settings || {}} t={t} />
        <p className="text-center text-xs text-gray-600">Table ordering by PocketLink</p>
      </div>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 z-20 px-3.5" style={{ bottom: 'max(18px, env(safe-area-inset-bottom))' }}>
          <div className="max-w-md mx-auto"><OrderBar cart={cart} t={t} brand={brand} edit={edit} onClick={() => go('review')} /></div>
        </div>
      )}
    </div>
  );
}

// ── The photo menu ───────────────────────────────────────────────────────────
export function MenuScreen({ config, data, brand, t, lang, many, products, popular, cart, setCart, menu, setMenu, go, back, openDish, edit }) {
  const { cat, vegOnly, query } = menu;
  const pane = useRef(null);
  const rail = useRef(null);
  const cats = useMemo(() => (config.categories || []).filter((c) => c && c.id && c.id !== 'all'), [config.categories]);
  const sections = menuSections(products, cats, { vegOnly }).map((s) => {
    const c = cats.find((x) => x.id === s.id);
    return { ...s, title: c ? catName(c, lang) : (cats.length ? t.other : t.menu), photo: c?.image || s.items.find((p) => p.image)?.image || '' };
  });
  const at = Math.max(0, sections.findIndex((s) => s.id === cat));
  const now = sections[at];
  const next = sections[at + 1];
  const searching = query.trim() !== '';
  const items = searching ? products.filter((p) => p?.name && (!vegOnly || p.foodType === 'veg') && dishMatches(p, query)) : (now?.items || []);
  const hasVeg = products.some((p) => p.foodType);
  const best = new Set(popular.real ? popular.dishes.map((p) => p.id) : []);

  const pickCat = (id) => setMenu((m) => ({ ...m, cat: id, query: '' }));
  useEffect(() => { pane.current?.scrollTo?.({ top: 0 }); rail.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [now?.id]);

  const qtyOf = (p) => cart.filter((l) => String(l.id) === String(p.id)).reduce((a, l) => a + l.qty, 0);
  const plus = (p) => (hasAnyOptions(p) ? openDish(p) : setCart((c) => addLine(c, p)));
  const less = (p) => setCart((c) => dropLast(c, p.id));

  // With photos: one big picture first (the most ordered dish, or whichever
  // leaves the rows of two even), then two to a row. Without: a plain list.
  const shown = items.filter((p) => p.image);
  const plain = items.filter((p) => !p.image);
  const lead = searching ? null : shown.find((p) => best.has(p.id) && dishAvailable(p)) || (shown.length % 2 === 1 && dishAvailable(shown[0]) ? shown[0] : null);
  const grid = shown.filter((p) => p !== lead);
  const tile = { t, lang, brand, plus, less, open: openDish };
  const tagOf = (p) => (best.has(p.id) ? t.most : badgeText(p.badge, t));

  return (
    <div className="h-screen flex flex-col bg-white relative overflow-hidden" style={{ height: '100dvh' }}>
      <div className="pl-2 pr-3 pt-2.5 pb-2.5 flex items-center gap-1 flex-shrink-0">
        <button type="button" onClick={() => back('home')} aria-label={t.back} className="w-[46px] h-[46px] grid place-items-center text-gray-900 flex-shrink-0"><ChevronLeft size={24} strokeWidth={2.2} /></button>
        <div className="flex-1 min-w-0">
          <p className="text-[21px] font-extrabold text-gray-900 leading-[1.15] truncate">{placeText(t, data.table)}</p>
          <p className="text-sm text-gray-600 truncate">{config.businessName}</p>
        </div>
        {many && <LangButton t={t} onClick={() => go('lang')} />}
      </div>

      <div className="px-4 pb-3 flex gap-2.5 flex-shrink-0">
        <label className="flex-1 min-w-0 h-[46px] rounded-[14px] bg-gray-100 flex items-center gap-2 px-3.5 focus-within:ring-2 focus-within:ring-gray-300">
          <Search size={18} className="text-gray-600 flex-shrink-0" aria-hidden="true" />
          <input value={query} onChange={(e) => { const v = e.target.value; setMenu((m) => ({ ...m, query: v })); }} placeholder={t.search} aria-label={t.search} enterKeyHint="search"
            className="flex-1 min-w-0 bg-transparent outline-none text-base text-gray-900 placeholder:text-gray-600" />
          {query && <button type="button" onClick={() => setMenu((m) => ({ ...m, query: '' }))} aria-label={t.clear} className="w-9 h-11 -mr-2 grid place-items-center text-gray-600"><X size={18} /></button>}
        </label>
        {hasVeg && (
          <button type="button" aria-pressed={vegOnly} onClick={() => setMenu((m) => ({ ...m, vegOnly: !m.vegOnly }))}
            className={`h-[46px] px-3.5 rounded-[14px] border-[1.5px] text-base font-bold text-green-900 flex items-center gap-2 flex-shrink-0 ${vegOnly ? 'border-green-700 bg-green-50' : 'border-gray-300 bg-white'}`}>
            <FoodMark type="veg" size={16} /> {t.veg}
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 flex border-t border-gray-200">
        {sections.length > 1 && (
          <nav ref={rail} aria-label={t.menu} className="w-[92px] flex-shrink-0 bg-gray-100 overflow-y-auto no-scrollbar pt-2 pb-28">
            {sections.map((s) => {
              const on = !searching && s.id === now?.id;
              return (
                <button key={s.id} type="button" aria-pressed={on} onClick={() => pickCat(s.id)}
                  className={`w-[92px] px-1 pt-2 pb-2.5 flex flex-col items-center gap-1.5 ${on ? 'bg-white' : ''}`} style={{ color: on ? brand : '#3f464c' }}>
                  <span className="w-[58px] h-[58px] rounded-full border-[3px] p-0.5 bg-white block" style={{ borderColor: on ? brand : '#c6ccd1' }}>
                    <Photo src={s.photo} tint={brand} icon={20} className="w-full h-full rounded-full" />
                  </span>
                  <span className={`w-full text-sm leading-[1.2] text-center break-words ${on ? 'font-bold' : 'font-medium'}`} style={{ fontStretch: '84%' }}>{s.title}</span>
                </button>
              );
            })}
          </nav>
        )}

        <div ref={pane} className="flex-1 min-w-0 overflow-y-auto px-3.5 pt-3.5 pb-32">
          {(searching || now) && (
            <div className="flex items-baseline justify-between gap-2 mb-3">
              <h2 className="text-2xl font-extrabold text-gray-900 leading-[1.15] break-words min-w-0">{searching ? query.trim() : now.title}</h2>
              <span className="text-sm text-gray-600 flex-shrink-0">{items.length} {items.length === 1 ? t.dish1 : t.dishN}</span>
            </div>
          )}
          {items.length === 0 && <p className="py-10 text-center text-base text-gray-600">{t.noMatch}</p>}
          {lead && <DishTile p={lead} big tag={tagOf(lead)} qty={qtyOf(lead)} {...tile} />}
          {grid.length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-[18px]">
              {grid.map((p) => <DishTile key={p.id} p={p} tag={tagOf(p)} qty={qtyOf(p)} {...tile} />)}
            </div>
          )}
          {plain.length > 0 && <div className={shown.length ? 'mt-3' : ''}>{plain.map((p) => <DishRow key={p.id} p={p} qty={qtyOf(p)} {...tile} />)}</div>}
          {!searching && next && (
            <button type="button" onClick={() => pickCat(next.id)} className="mt-6 w-full min-h-[52px] rounded-[16px] border-[1.5px] border-gray-300 bg-white px-4 py-2 text-[17px] font-bold text-gray-900 flex items-center justify-between gap-2 text-left">
              <span className="min-w-0 break-words">{next.title}</span> <ArrowRight size={20} className="flex-shrink-0" style={{ color: brand }} />
            </button>
          )}
          <p className="pt-5 text-sm text-gray-600 leading-snug">{data.settings?.gstOn ? `${fill(t.gstBefore, { n: data.settings.gstRate })} ` : ''}{t.allergy}</p>
        </div>
      </div>

      {cart.length > 0 && (
        <div className="absolute left-3.5 right-3.5" style={{ bottom: 'max(18px, env(safe-area-inset-bottom))' }}>
          <OrderBar cart={cart} t={t} brand={brand} edit={edit} onClick={() => go('review')} />
        </div>
      )}
    </div>
  );
}

function OrderBar({ cart, t, brand, edit, onClick }) {
  const { count, subtotal } = cartTotals(cart);
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[62px] rounded-[20px] text-white px-[18px] flex items-center justify-between gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.28)]" style={{ backgroundColor: brand }}>
      <span className="text-lg font-bold whitespace-nowrap">{count} {count === 1 ? t.dish1 : t.dishN} · {inr(subtotal)}</span>
      <span className="text-lg font-bold flex items-center gap-1.5 text-right leading-tight">{edit ? t.editTitle : t.seeOrder} <ChevronRight size={20} strokeWidth={2.6} /></span>
    </button>
  );
}

function AddCircle({ onClick, label, brand, big }) {
  return (
    <button type="button" onClick={onClick} aria-label={label}
      className={`absolute rounded-full bg-white grid place-items-center shadow-[0_3px_12px_rgba(0,0,0,0.28)] active:scale-95 ${big ? 'right-2.5 bottom-2.5 w-[50px] h-[50px]' : 'right-[7px] bottom-[7px] w-11 h-11'}`} style={{ color: brand }}>
      <Plus size={big ? 28 : 25} strokeWidth={2.6} />
    </button>
  );
}

/** ₹150, or "from ₹150" when the choices cost different amounts. */
function priceText(p, t) {
  const { price } = resolveSelection(p);
  const opts = (p.variants?.options || []).map((o) => Number(o?.price)).filter((n) => Number.isFinite(n) && n > 0);
  if (!opts.length || opts.every((n) => n === opts[0])) return inr(price);
  return fill(t.from, { amt: inr(Math.min(...opts)) });
}

function DishTile({ p, big = false, tag, qty, t, lang, brand, plus, less, open }) {
  const name = dishName(p, lang);
  const ok = dishAvailable(p);
  return (
    <div className={big ? 'mb-[18px]' : ''}>
      <div className="relative">
        <button type="button" onClick={() => open(p)} aria-label={name} className="block w-full">
          <Photo src={p.image} tint={brand} eager={big} className={`w-full block ${big ? 'h-[158px] rounded-[20px]' : 'h-28 rounded-2xl'} ${ok ? '' : 'opacity-50 grayscale'}`} />
        </button>
        {ok && tag && <span className={`absolute left-2 top-2 rounded-[9px] bg-[#ffd24a] text-[#3b2600] font-bold leading-tight ${big ? 'text-sm px-2.5 py-1' : 'text-xs px-2 py-0.5 max-w-[calc(100%-16px)]'}`}>{tag}</span>}
        {!ok ? (
          <span className="absolute left-2 bottom-2 h-8 px-3 rounded-[10px] bg-gray-900 text-white text-sm font-bold grid place-items-center">{t.soldOut}</span>
        ) : qty > 0 ? (
          <Stepper filled qty={qty} t={t} name={name} brand={brand} onLess={() => less(p)} onMore={() => plus(p)} className={big ? 'absolute right-2.5 bottom-2.5 w-[132px]' : 'absolute left-[7px] right-[7px] bottom-[7px]'} />
        ) : (
          <AddCircle big={big} brand={brand} label={`${t.add}: ${name}`} onClick={() => plus(p)} />
        )}
      </div>
      <div className={big ? 'flex items-start justify-between gap-3 mt-2' : 'mt-2'}>
        <NameLine p={p} name={name} size={big ? 18 : 16} weight={big ? 'font-bold' : 'font-semibold'} mark={big ? 16 : 14} />
        <p className={`font-extrabold text-gray-900 ${big ? 'text-lg leading-[1.22] flex-shrink-0' : `text-base mt-0.5 ${p.foodType ? 'ml-5' : ''}`}`}>{priceText(p, t)}</p>
      </div>
    </div>
  );
}

function DishRow({ p, qty, t, lang, brand, plus, less, open }) {
  const name = dishName(p, lang);
  const about = dishAbout(p, lang);
  const ok = dishAvailable(p);
  return (
    <div className="flex items-center gap-2 py-3 border-b border-gray-200">
      <button type="button" onClick={() => open(p)} className={`flex-1 min-w-0 text-left ${ok ? '' : 'opacity-60'}`}>
        <NameLine p={p} name={name} />
        {about && <span className={`block text-sm text-gray-600 leading-snug line-clamp-2 mt-0.5 ${p.foodType ? 'ml-5' : ''}`}>{about}</span>}
        <span className={`block text-base font-extrabold text-gray-900 mt-0.5 ${p.foodType ? 'ml-5' : ''}`}>{priceText(p, t)}</span>
      </button>
      {!ok ? <span className="text-sm font-bold text-gray-600 flex-shrink-0">{t.soldOut}</span>
        : qty > 0 ? <Stepper qty={qty} t={t} name={name} brand={brand} onLess={() => less(p)} onMore={() => plus(p)} className="flex-shrink-0" />
        : <button type="button" onClick={() => plus(p)} aria-label={`${t.add}: ${name}`} className="w-11 h-11 rounded-full border-2 grid place-items-center flex-shrink-0" style={{ borderColor: brand, color: brand }}><Plus size={22} strokeWidth={2.6} /></button>}
    </div>
  );
}

// ── One dish ─────────────────────────────────────────────────────────────────
export function DishScreen({ p, config, brand, t, lang, setCart, back }) {
  const opts = (p.variants?.options || []).filter((o) => o && o.name);
  const groups = variantExtrasOf(p);
  const [variant, setVariant] = useState(opts[0]?.name || '');
  const [extras, setExtras] = useState(() => groups.map((g) => g.options.find((o) => o && o.name)?.name || ''));
  const [spice, setSpice] = useState(1);
  const [asks, setAsks] = useState([]);
  const [qty, setQty] = useState(1);
  const offer = asksFor(p, (config.categories || []).find((c) => c.id === p.category));
  const { price, image } = resolveSelection(p, variant || undefined, extras);
  const name = dishName(p, lang);
  const about = dishAbout(p, lang);
  const ok = dishAvailable(p);
  const photo = image || p.image;
  const add = () => {
    const wish = [...asks, ...(offer.spice ? [['less_spicy'], [], ['extra_spicy']][spice] : [])];
    setCart((c) => addLine(c, p, { variant, extras: groups.length ? extras : [], asks: wish, qty }));
    back('menu');
  };
  const BackButton = (
    <button type="button" onClick={() => back('menu')} aria-label={t.back} className="w-[46px] h-[46px] rounded-full bg-white grid place-items-center text-gray-900 shadow-[0_2px_10px_rgba(0,0,0,0.18)]"><ChevronLeft size={24} strokeWidth={2.2} /></button>
  );
  return (
    <div className="fixed inset-0 z-30 flex justify-center bg-gray-100" role="dialog" aria-modal="true" aria-label={name}>
      <div className="w-full max-w-md bg-white flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto">
          {photo ? (
            <div className="relative h-[290px]">
              <Photo src={photo} tint={brand} eager icon={48} className="w-full h-full" />
              <div className="absolute left-3.5 top-3.5">{BackButton}</div>
            </div>
          ) : <div className="p-3.5">{BackButton}</div>}

          <div className="px-5 pt-[18px] pb-6 space-y-[18px]">
            <div>
              <div className="flex items-start gap-2.5">
                {p.foodType && <FoodMark type={p.foodType} size={18} className="mt-1.5" />}
                <h1 className="flex-1 min-w-0 text-[27px] font-extrabold text-gray-900 leading-[1.18] break-words">{name}</h1>
                <span className="text-[25px] font-extrabold text-gray-900 leading-[1.25]">{inr(price)}</span>
              </div>
              {about && <p className={`mt-1.5 text-base leading-snug text-gray-600 ${p.foodType ? 'ml-7' : ''}`}>{about}</p>}
            </div>

            {opts.length > 0 && (
              <Choice title={optionWord(p.variants.label || '', lang)}>
                <div className="grid grid-cols-2 gap-2">
                  {opts.map((o) => (
                    <Pick key={o.name} on={variant === o.name} brand={brand} onClick={() => setVariant(o.name)} className="min-h-[56px] rounded-[14px] px-3 py-1.5 text-left">
                      <span className="block text-[17px] leading-tight break-words">{optionWord(o.name, lang)}</span>
                      {o.price != null && o.price !== '' && <span className="block text-[15px]">{inr(o.price)}</span>}
                    </Pick>
                  ))}
                </div>
              </Choice>
            )}
            {groups.map((g, gi) => (
              <Choice key={g.label} title={optionWord(g.label, lang)}>
                <div className="flex flex-wrap gap-2">
                  {g.options.filter((o) => o && o.name).map((o) => (
                    <Pick key={o.name} on={extras[gi] === o.name} brand={brand} onClick={() => setExtras((x) => x.map((v, i) => (i === gi ? o.name : v)))} className="min-h-[46px] rounded-full px-4 text-base">
                      {optionWord(o.name, lang)}{Number(o.addPrice) > 0 ? ` +${inr(o.addPrice)}` : ''}
                    </Pick>
                  ))}
                </div>
              </Choice>
            ))}

            {offer.spice && (
              <Choice title={t.spice}>
                <div className="grid grid-cols-3 gap-2">
                  {t.spices.map((s, i) => <Pick key={s} on={spice === i} brand={brand} onClick={() => setSpice(i)} className="min-h-[50px] rounded-[14px] px-1 text-[17px] leading-tight">{s}</Pick>)}
                </div>
              </Choice>
            )}
            {offer.words.length > 0 && (
              <Choice title={t.askTitle}>
                <div className="flex flex-wrap gap-2">
                  {offer.words.map((a) => (
                    <Pick key={a} on={asks.includes(a)} brand={brand} onClick={() => setAsks((x) => (x.includes(a) ? x.filter((v) => v !== a) : [...x, a]))} className="min-h-[46px] rounded-full px-4 text-base">{t.ask[a]}</Pick>
                  ))}
                </div>
              </Choice>
            )}
          </div>
        </div>

        <div className="px-5 pt-3 border-t border-gray-200 flex items-center gap-3 flex-shrink-0" style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}>
          <Stepper tall qty={qty} t={t} name={name} brand={brand} onLess={() => setQty((q) => Math.max(1, q - 1))} onMore={() => setQty((q) => Math.min(50, q + 1))} className="flex-shrink-0 !rounded-[18px]" />
          <button type="button" onClick={add} disabled={!ok} className="flex-1 min-h-[58px] rounded-[18px] text-white text-lg font-bold leading-tight px-2 py-1 disabled:opacity-50" style={{ backgroundColor: brand }}>
            {ok ? <>{t.add} · {inr(price * qty)}</> : t.soldOut}
          </button>
        </div>
      </div>
    </div>
  );
}

function Choice({ title, children }) {
  return (
    <div role="group" aria-label={title || undefined}>
      {title && <p className="text-lg font-bold text-gray-900 mb-2">{title}</p>}
      {children}
    </div>
  );
}
