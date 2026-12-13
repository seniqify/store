// The page an NFC card (or QR sticker) on a restaurant table opens:
// pocketlink.store/<shop>/t/<table>-<code>. Built from the approved mockup
// (design canvas 5yw2Es7tPSeB4goUchbGTB, 2026-11-30): welcome, menu, send to
// the kitchen, live status, pay, paid. Prices and totals come from the
// database (dine_* functions); this page only shows them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, Utensils, BellRing, Receipt, Star, Wifi, Plus, Minus, Search, X,
  Check, Clock, ChefHat, ExternalLink, Truck, Lock,
} from 'lucide-react';
import FoodMark from '../components/product/FoodMark';
import HeroBanner from '../components/store/HeroBanner';
import InstagramGlyph from '../components/dine/InstagramGlyph';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors, shopInitial, isImageSrc } from '../utils/pinGate';
import { resolveSelection, variantExtrasOf, hasAnyOptions } from '../utils/variants';
import { payOnline } from '../utils/onlinePayment';
import {
  codeFromKey, inr, gstHalves, cleanPhone, clock, menuSections, dishAvailable, lineKey, cartTotals,
  orderPayload, ROUND_LOOK, instagramUrl, mergedLines, placeName,
} from '../utils/dine';
import { dineTable, dineOrder, dineCall, dinePayStart } from '../utils/dineService';
import { planPaused } from '../../shared/plan-stage.mjs';

const GUEST_KEY = 'pl_dine_guest';
// The table bills this phone ordered on or paid. A paid bill is shown only to
// those phones: the next party at a table nobody cleared yet sees a fresh page.
const MINE_KEY = 'pl_dine_mine';
const cartKey = (slug, code) => `pl_dine_cart_${slug}_${code}`;
const readJson = (store, key, fallback) => {
  try { const v = JSON.parse(store.getItem(key)); return v ?? fallback; } catch { return fallback; }
};
const writeJson = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
const readMine = () => { const v = readJson(localStorage, MINE_KEY, []); return Array.isArray(v) ? v : []; };

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" />
    </div>
  );
}

function Problem({ title, text }) {
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-extrabold text-gray-900 mb-2">{title}</h1>
      <p className="text-sm text-gray-600 max-w-xs leading-relaxed">{text}</p>
    </div>
  );
}

function TopBar({ title, sub, onBack, right }) {
  return (
    <div className="sticky top-0 z-20 bg-white border-b border-gray-200 h-[58px] px-1.5 flex items-center gap-1">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back" className="w-11 h-11 grid place-items-center text-gray-900">
          <ChevronLeft size={22} />
        </button>
      )}
      <div className={`flex-1 min-w-0 ${onBack ? '' : 'pl-3'}`}>
        <p className="text-[17px] font-extrabold text-gray-900 leading-tight truncate">{title}</p>
        {sub && <p className="text-xs text-gray-600 truncate">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Sticky bottom bar. */
function BottomBar({ children }) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-20">
      <div className="max-w-md mx-auto bg-white border-t border-gray-200 px-3 pt-2.5 pb-4 shadow-[0_-6px_18px_rgba(0,0,0,0.06)] space-y-2"
           style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        {children}
      </div>
    </div>
  );
}

export default function TablePage() {
  const { businessSlug, tableKey: key } = useParams();
  const slug = String(businessSlug || '').toLowerCase();
  const code = codeFromKey(key);

  const [config, setConfig] = useState(null);
  const [configMissing, setConfigMissing] = useState(false);
  const [data, setData] = useState(undefined);   // undefined: loading, null: link not valid
  const [view, setView] = useState('home');
  const [cart, setCart] = useState(() => (code ? readJson(sessionStorage, cartKey(slug, code), []) : []));
  const [mine, setMine] = useState(readMine);
  const remember = useCallback((sessionId) => {
    if (!sessionId) return;
    setMine((m) => {
      if (m.includes(sessionId)) return m;
      const next = [...m, sessionId].slice(-20);
      writeJson(localStorage, MINE_KEY, next);
      return next;
    });
  }, []);

  // The shop: menu, colours, cover.
  useEffect(() => {
    let alive = true;
    loadBusiness(slug, { onFresh: (c) => { if (alive && c) setConfig(c); } }).then((c) => {
      if (!alive) return;
      if (c) setConfig(c); else setConfigMissing(true);
    });
    return () => { alive = false; };
  }, [slug]);

  // The table: refreshed every 10 seconds while the page is on screen.
  const refresh = useCallback(async () => {
    if (!code) return null;
    try {
      const d = await dineTable(slug, code);
      setData(d ?? null);
      return d;
    } catch {
      setData((prev) => (prev === undefined ? null : prev));
      return null;
    }
  }, [slug, code]);

  useEffect(() => {
    if (!code) return undefined;
    let alive = true;
    const tick = () => { if (alive && !document.hidden) refresh(); };
    tick();
    const id = setInterval(tick, 10000);
    const onShow = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
  }, [code, refresh]);

  useEffect(() => { if (code) writeJson(sessionStorage, cartKey(slug, code), cart); }, [cart, slug, code]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view]);

  const colors = useMemo(() => pinColors(config?.theme?.primary, '#c2410c'), [config?.theme?.primary]);

  if (!code) return <Problem title="This table link is not complete" text="Tap the card on your table again, or ask a waiter for the menu." />;
  if (configMissing) return <Problem title="Restaurant not found" text="This link does not open a restaurant on PocketLink. Please ask a waiter." />;
  if (!config || data === undefined) return <Spinner />;
  if (config.adminStatus === 'paused' || config.adminStatus === 'deleted' || planPaused(config) || data === null) {
    return <Problem title="This table link is not working" text="Please ask a waiter. They can take your order or give you a new card." />;
  }

  const session = data.session;
  const liveSession = session && session.status === 'open' ? session : null;
  const paidSession = session && session.status === 'paid' && mine.includes(session.id) ? session : null;
  const products = config.products || [];
  const where = `${placeName(data.table)}${data.table.area ? ` · ${data.table.area}` : ''}`;

  const ctx = {
    slug, code, config, data, colors, where, products, cart, setCart, refresh, setData,
    go: setView, liveSession, paidSession, remember,
  };

  const screen =
    view === 'menu'   ? <MenuScreen {...ctx} /> :
    view === 'review' ? <ReviewScreen {...ctx} /> :
    view === 'status' ? <StatusScreen {...ctx} /> :
    view === 'pay'    ? <PayScreen {...ctx} /> :
    view === 'done'   ? <DoneScreen {...ctx} /> :
                        <HomeScreen {...ctx} />;

  return (
    <div className="min-h-screen bg-gray-100">
      <div className="max-w-md mx-auto min-h-screen bg-gray-100 relative">{screen}</div>
    </div>
  );
}

// ── 1. Welcome ───────────────────────────────────────────────────────────────
function HomeScreen({ slug, code, config, data, colors, where, go, liveSession, paidSession, setData }) {
  const [busy, setBusy] = useState('');
  const s = data.settings || {};
  const primary = config.theme?.primary || colors.accent;
  const call = async (kind) => {
    setBusy(kind);
    try { setData(await dineCall(slug, code, kind)); } catch { /* the button stays */ } finally { setBusy(''); }
  };
  const logo = config.logo;
  return (
    <div className="pb-8">
      <div className="relative h-[210px] bg-gray-800 overflow-hidden">
        {config.coverImage
          ? <img src={config.coverImage} alt="" className="w-full h-full object-cover" />
          : <HeroBanner style={config.theme?.banner} primary={primary} primaryDark={config.theme?.primaryDark || colors.button} />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-transparent to-black/50" />
        <span className="absolute left-3.5 top-3.5 inline-flex items-center h-8 px-3 rounded-full bg-white text-[13px] font-extrabold text-gray-900">
          {where}
        </span>
      </div>

      <div className="-mt-9 mx-3 relative bg-white rounded-[20px] p-4 flex gap-3.5 items-center shadow-[0_6px_20px_rgba(0,0,0,0.08)]">
        {isImageSrc(logo)
          ? <img src={logo} alt="" className="w-[58px] h-[58px] rounded-2xl object-cover flex-shrink-0 bg-white" />
          : <span className="w-[58px] h-[58px] rounded-2xl grid place-items-center text-white text-2xl font-extrabold flex-shrink-0" style={{ backgroundColor: colors.button }}>
              {config.logoEmoji || shopInitial(config.businessName)}
            </span>}
        <div className="min-w-0">
          <h1 className="text-[19px] font-extrabold text-gray-900 leading-tight">{config.businessName}</h1>
          {(config.tagline || config.city) && <p className="text-[12.5px] text-gray-600 mt-0.5 line-clamp-2">{config.tagline || config.city}</p>}
        </div>
      </div>

      <div className="px-3 pt-3.5 space-y-3">
        {paidSession && (
          <button type="button" onClick={() => go('done')}
            className="w-full text-left rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 flex items-center gap-3">
            <Check size={20} className="text-emerald-700 flex-shrink-0" />
            <span className="flex-1 text-sm font-bold text-emerald-900">Paid {inr(paidSession.total)}. See your bill.</span>
            <ChevronRight size={18} className="text-emerald-800" />
          </button>
        )}

        <div className="rounded-[18px] p-4 space-y-3 border" style={{ backgroundColor: `${colors.accent}12`, borderColor: `${colors.accent}33` }}>
          <div>
            <p className="text-[22px] font-extrabold" style={{ color: colors.button }}>You're at {placeName(data.table)}</p>
            <p className="text-[13.5px] text-gray-700 leading-relaxed mt-1">Order from your phone. It goes straight to the kitchen, and you pay at the end.</p>
          </div>
          <button type="button" onClick={() => go('menu')}
            className="w-full h-[54px] rounded-[14px] text-white text-base font-extrabold flex items-center justify-center gap-2.5 active:scale-[0.99]"
            style={{ backgroundColor: colors.button }}>
            <Utensils size={20} /> See the menu and order
          </button>
          {liveSession && (
            <button type="button" onClick={() => go('status')}
              className="w-full rounded-xl bg-white border border-gray-200 px-3.5 py-3 flex items-center gap-3 text-left">
              <ChefHat size={20} className="text-gray-800 flex-shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-extrabold text-gray-900">Your table's orders</span>
                <span className="block text-xs text-gray-600">{liveSession.rounds.filter((r) => r.status !== 'cancelled').length} sent · {inr(liveSession.total)} so far</span>
              </span>
              <ChevronRight size={18} className="text-gray-500" />
            </button>
          )}
          <div className={`grid gap-2 ${liveSession ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button type="button" onClick={() => call('waiter')} disabled={busy === 'waiter'}
              className={`h-12 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 ${data.waiterCalled ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-900'}`}>
              <BellRing size={17} /> {data.waiterCalled ? 'Waiter called' : 'Call a waiter'}
            </button>
            {liveSession && (
              <button type="button" onClick={() => go('pay')}
                className="h-12 rounded-xl border border-gray-300 bg-white text-gray-900 text-sm font-bold flex items-center justify-center gap-2">
                <Receipt size={17} /> See the bill
              </button>
            )}
          </div>
          {data.waiterCalled && <p className="text-[13px] font-bold text-emerald-800 flex items-center gap-1.5"><Check size={16} /> A waiter is coming to {placeName(data.table)}.</p>}
        </div>

        <ExtrasCard settings={s} />
        <p className="text-center text-[11.5px] text-gray-600 pt-1">Table ordering by PocketLink</p>
      </div>
    </div>
  );
}

function ExtrasCard({ settings: s, compact = false }) {
  const rows = [];
  if (s.googleReviewUrl) rows.push(
    <a key="g" href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-3 min-h-[56px]">
      <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 grid place-items-center flex-shrink-0"><Star size={20} fill="currentColor" /></span>
      <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold text-gray-900">Rate us on Google</span><span className="block text-xs text-gray-600">Opens our Google review page</span></span>
      <ChevronRight size={18} className="text-gray-500" />
    </a>,
  );
  if (s.instagram) rows.push(
    <a key="i" href={instagramUrl(s.instagram)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-3 min-h-[56px]">
      <span className="w-10 h-10 rounded-xl bg-pink-100 text-pink-700 grid place-items-center flex-shrink-0"><InstagramGlyph /></span>
      <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold text-gray-900">Follow @{s.instagram}</span><span className="block text-xs text-gray-600">New dishes and offers on Instagram</span></span>
      <ChevronRight size={18} className="text-gray-500" />
    </a>,
  );
  if (!compact && s.wifiName) rows.push(
    <div key="w" className="flex items-center gap-3 px-4 py-3 min-h-[56px]">
      <span className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 grid place-items-center flex-shrink-0"><Wifi size={20} /></span>
      <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold text-gray-900">Free Wi-Fi: {s.wifiName}</span>{s.wifiPass && <span className="block text-xs text-gray-600">Password: {s.wifiPass}</span>}</span>
    </div>,
  );
  if (!rows.length) return null;
  return (
    <div className="bg-white border border-gray-200 rounded-[18px] overflow-hidden divide-y divide-gray-100">
      {!compact && <p className="px-4 pt-3.5 pb-1 text-[11px] font-extrabold tracking-wider uppercase text-gray-600">Enjoying your meal?</p>}
      {rows}
    </div>
  );
}

// ── 2. Menu ──────────────────────────────────────────────────────────────────
function MenuScreen({ config, data, colors, where, products, cart, setCart, go }) {
  const [cat, setCat] = useState('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [picking, setPicking] = useState(null);
  const sections = menuSections(products, config.categories, { cat, vegOnly, query });
  const cats = [{ id: 'all', label: 'All' }, ...(config.categories || []).filter((c) => c.id !== 'all' && products.some((p) => p.category === c.id))];
  const { count, subtotal } = cartTotals(cart);
  const hasVeg = products.some((p) => p.foodType);

  const qtyOf = (id) => cart.filter((l) => String(l.id) === String(id)).reduce((a, l) => a + l.qty, 0);
  const add = (p, variant = '', extras = []) => {
    const { price } = resolveSelection(p, variant || undefined, extras);
    const k = lineKey(p.id, variant, extras);
    setCart((c) => {
      const hit = c.find((l) => l.key === k);
      if (hit) return c.map((l) => (l.key === k ? { ...l, qty: Math.min(50, l.qty + 1) } : l));
      return [...c, { key: k, id: p.id, name: p.name, price, qty: 1, variant, extras, foodType: p.foodType || '' }];
    });
  };
  const removeOne = (p) => setCart((c) => {
    const lines = c.filter((l) => String(l.id) === String(p.id));
    const last = lines[lines.length - 1];
    if (!last) return c;
    return last.qty > 1 ? c.map((l) => (l.key === last.key ? { ...l, qty: l.qty - 1 } : l)) : c.filter((l) => l.key !== last.key);
  });
  const tapAdd = (p) => (hasAnyOptions(p) ? setPicking(p) : add(p));

  return (
    <div className="pb-32">
      <div className="sticky top-0 z-20 bg-white border-b border-gray-200">
        <div className="h-[58px] px-1.5 flex items-center gap-1">
          <button type="button" onClick={() => go('home')} aria-label="Back" className="w-11 h-11 grid place-items-center text-gray-900"><ChevronLeft size={22} /></button>
          {searching ? (
            <label className="flex-1 flex items-center gap-2 h-10 px-3 rounded-xl bg-gray-100">
              <Search size={17} className="text-gray-500" />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes" aria-label="Search dishes"
                className="flex-1 min-w-0 bg-transparent outline-none text-[15px]" />
            </label>
          ) : (
            <div className="flex-1 min-w-0">
              <p className="text-[17px] font-extrabold text-gray-900 leading-tight">Menu</p>
              <p className="text-xs text-gray-600 truncate">{config.businessName} · {where}</p>
            </div>
          )}
          <button type="button" onClick={() => { setSearching((v) => !v); setQuery(''); }} aria-label={searching ? 'Close search' : 'Search dishes'}
            className="w-11 h-11 grid place-items-center text-gray-900">
            {searching ? <X size={20} /> : <Search size={20} />}
          </button>
        </div>
        <div className="flex gap-2 px-3 pb-3 pt-1 overflow-x-auto no-scrollbar">
          {hasVeg && (
            <button type="button" aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}
              className={`flex-shrink-0 h-[38px] pl-2 pr-3 rounded-full border text-[13.5px] font-bold flex items-center gap-2 ${vegOnly ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-300 bg-white text-gray-700'}`}>
              <span className={`relative w-8 h-5 rounded-full ${vegOnly ? 'bg-green-700' : 'bg-gray-400'}`}>
                <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${vegOnly ? 'left-3.5' : 'left-0.5'}`} />
              </span>
              Veg only
            </button>
          )}
          {cats.length > 2 && cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}
              className={`flex-shrink-0 h-[38px] px-3.5 rounded-full border text-[13.5px] font-bold whitespace-nowrap ${cat === c.id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>
              {c.label || c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white px-4 min-h-[60vh]">
        {sections.length === 0 && <p className="py-10 text-center text-sm text-gray-600">No dishes match.</p>}
        {sections.map((sec) => (
          <section key={sec.id} className="pt-4">
            <h2 className="text-base font-extrabold text-gray-900 flex items-baseline gap-2">{sec.name} <span className="text-xs font-semibold text-gray-600">{sec.items.length} {sec.items.length === 1 ? 'dish' : 'dishes'}</span></h2>
            {sec.items.map((p) => {
              const q = qtyOf(p.id);
              const ok = dishAvailable(p);
              const { price } = resolveSelection(p);
              return (
                <div key={p.id} className="flex gap-3 py-3.5 border-b border-gray-100 items-start">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      {p.foodType && <FoodMark type={p.foodType} size={14} />}
                      {p.badge && <span className="text-[11px] font-extrabold text-orange-800 bg-orange-100 rounded-md px-1.5 py-0.5">{p.badge}</span>}
                    </div>
                    <p className="text-[15.5px] font-bold text-gray-900 leading-snug">{p.name}</p>
                    <p className="text-[15px] font-extrabold text-gray-900">{inr(price)}{hasAnyOptions(p) && <span className="text-xs font-semibold text-gray-500"> onwards</span>}</p>
                    {p.description && <p className="text-[12.5px] text-gray-600 leading-snug line-clamp-2">{p.description}</p>}
                  </div>
                  <div className={p.image ? 'w-28 flex-shrink-0 flex flex-col items-center' : 'flex-shrink-0 self-center'}>
                    {p.image && <img src={p.image} alt="" loading="lazy" className="w-28 h-[104px] rounded-[14px] object-cover bg-gray-100" />}
                    {!ok ? (
                      <span className={`${p.image ? '-mt-4' : ''} relative h-9 px-3 rounded-[10px] bg-gray-900 text-white text-xs font-bold grid place-items-center`}>Sold out</span>
                    ) : q === 0 ? (
                      <button type="button" onClick={() => tapAdd(p)} aria-label={`Add ${p.name}`}
                        className={`${p.image ? '-mt-[19px]' : ''} relative w-[92px] h-[38px] rounded-[10px] border bg-white text-sm font-extrabold tracking-wide shadow-[0_2px_8px_rgba(0,0,0,0.10)]`}
                        style={{ borderColor: colors.button, color: colors.button }}>ADD</button>
                    ) : (
                      <div className={`${p.image ? '-mt-[19px]' : ''} relative w-[92px] h-[38px] rounded-[10px] text-white flex items-center justify-between shadow-[0_2px_8px_rgba(0,0,0,0.14)]`}
                           style={{ backgroundColor: colors.button }}>
                        <button type="button" onClick={() => removeOne(p)} aria-label={`One less ${p.name}`} className="w-9 h-[38px] grid place-items-center"><Minus size={16} strokeWidth={3} /></button>
                        <span className="text-[15px] font-extrabold">{q}</span>
                        <button type="button" onClick={() => tapAdd(p)} aria-label={`One more ${p.name}`} className="w-9 h-[38px] grid place-items-center"><Plus size={16} strokeWidth={3} /></button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        ))}
        <p className="py-5 text-[11.5px] text-gray-600">{data.settings?.gstOn ? `Prices are before ${data.settings.gstRate}% GST. ` : ''}Ask your waiter about allergies.</p>
      </div>

      {count > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-20">
          <div className="max-w-md mx-auto px-3 pt-2.5" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))', background: 'linear-gradient(180deg, rgba(255,255,255,0), #fff 30%)' }}>
            <button type="button" onClick={() => go('review')}
              className="w-full h-[60px] rounded-2xl text-white px-4 flex items-center justify-between shadow-[0_8px_22px_rgba(0,0,0,0.18)]"
              style={{ backgroundColor: colors.button }}>
              <span className="text-left">
                <span className="block text-[15px] font-extrabold">{count} {count === 1 ? 'item' : 'items'} · {inr(subtotal)}</span>
                <span className="block text-xs font-semibold opacity-90">Not sent to the kitchen yet</span>
              </span>
              <span className="flex items-center gap-1 text-[15px] font-extrabold">Review order <ChevronRight size={18} strokeWidth={2.6} /></span>
            </button>
          </div>
        </div>
      )}

      {picking && <OptionSheet product={picking} colors={colors} onClose={() => setPicking(null)}
        onAdd={(variant, extras) => { add(picking, variant, extras); setPicking(null); }} />}
    </div>
  );
}

function OptionSheet({ product, colors, onClose, onAdd }) {
  const opts = product.variants?.options || [];
  const groups = variantExtrasOf(product);
  const [variant, setVariant] = useState(opts[0]?.name || '');
  const [extras, setExtras] = useState(() => groups.map((g) => g.options.find((o) => o && o.name)?.name || ''));
  const { price } = resolveSelection(product, variant || undefined, extras);
  const radio = (on) => `flex items-center gap-3 min-h-[48px] px-3 rounded-xl border cursor-pointer ${on ? 'bg-gray-50' : 'border-gray-200'}`;
  return (
    <div className="fixed inset-0 z-40 bg-black/45 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={`Choose ${product.name}`}>
      <div className="w-full max-w-md bg-white rounded-t-[22px] p-4 pb-6 space-y-3 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start gap-3">
          <p className="flex-1 text-lg font-extrabold text-gray-900">{product.name}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -mt-1 rounded-xl bg-gray-100 grid place-items-center"><X size={18} /></button>
        </div>
        {opts.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-extrabold text-gray-900 mb-1">{product.variants.label || 'Options'}</legend>
            {opts.map((o) => (
              <label key={o.name} className={radio(variant === o.name)} style={variant === o.name ? { borderColor: colors.button } : undefined}>
                <input type="radio" name="dine-variant" checked={variant === o.name} onChange={() => setVariant(o.name)} style={{ accentColor: colors.button }} className="w-[18px] h-[18px]" />
                <span className="flex-1 text-sm font-bold text-gray-900">{o.name}</span>
                {o.price != null && <span className="text-sm font-bold text-gray-700">{inr(o.price)}</span>}
              </label>
            ))}
          </fieldset>
        )}
        {groups.map((g, gi) => (
          <fieldset key={g.label} className="space-y-2">
            <legend className="text-sm font-extrabold text-gray-900 mb-1">{g.label}</legend>
            {g.options.filter((o) => o && o.name).map((o) => (
              <label key={o.name} className={radio(extras[gi] === o.name)} style={extras[gi] === o.name ? { borderColor: colors.button } : undefined}>
                <input type="radio" name={`dine-extra-${gi}`} checked={extras[gi] === o.name}
                  onChange={() => setExtras((x) => x.map((v, i) => (i === gi ? o.name : v)))} style={{ accentColor: colors.button }} className="w-[18px] h-[18px]" />
                <span className="flex-1 text-sm font-bold text-gray-900">{o.name}</span>
                {Number(o.addPrice) > 0 && <span className="text-sm font-bold text-gray-700">+{inr(o.addPrice)}</span>}
              </label>
            ))}
          </fieldset>
        ))}
        <button type="button" onClick={() => onAdd(variant, groups.length ? extras : [])}
          className="w-full h-[52px] rounded-[14px] text-white text-[15px] font-extrabold" style={{ backgroundColor: colors.button }}>
          Add · {inr(price)}
        </button>
      </div>
    </div>
  );
}

// ── 3. Check and send ────────────────────────────────────────────────────────
function ReviewScreen({ slug, code, data, colors, where, cart, setCart, go, liveSession, setData, remember }) {
  const saved = readJson(localStorage, GUEST_KEY, {});
  const [note, setNote] = useState('');
  const [name, setName] = useState(saved.name || '');
  const [phone, setPhone] = useState(saved.phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { count, subtotal } = cartTotals(cart);
  const needGuest = !liveSession;
  const step = (k, d) => setCart((c) => c.map((l) => (l.key === k ? { ...l, qty: Math.max(0, Math.min(50, l.qty + d)) } : l)).filter((l) => l.qty > 0));

  const send = async () => {
    setErr('');
    if (needGuest && !name.trim()) { setErr('Please type your name.'); return; }
    if (needGuest && !cleanPhone(phone)) { setErr('Please type a 10-digit WhatsApp number.'); return; }
    setBusy(true);
    try {
      const d = await dineOrder(slug, code, orderPayload(cart), note.trim(), name.trim(), cleanPhone(phone));
      if (needGuest) writeJson(localStorage, GUEST_KEY, { name: name.trim(), phone: cleanPhone(phone) });
      remember(d?.session?.id);
      setData(d);
      setCart([]);
      go('status');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (count === 0) {
    return (
      <div>
        <TopBar title="Your order" sub={`Dine-in · ${where}`} onBack={() => go('menu')} />
        <div className="p-6 text-center space-y-3">
          <p className="text-sm text-gray-600">Nothing added yet.</p>
          <button type="button" onClick={() => go('menu')} className="h-12 px-5 rounded-xl text-white font-bold" style={{ backgroundColor: colors.button }}>See the menu</button>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-40">
      <TopBar title="Your order" sub={`Dine-in · ${where}`} onBack={() => go('menu')} />
      <div className="p-3 space-y-3">
        <div className="bg-white border border-gray-200 rounded-[18px] px-3.5">
          {cart.map((l) => (
            <div key={l.key} className="flex items-center gap-2.5 py-3 border-b border-gray-100">
              {l.foodType && <FoodMark type={l.foodType} size={14} />}
              <div className="flex-1 min-w-0">
                <p className="text-[14.5px] font-bold text-gray-900 leading-snug">{l.name}</p>
                <p className="text-[12.5px] text-gray-600">{[l.variant, ...(l.extras || [])].filter(Boolean).join(', ')}{l.variant || l.extras?.length ? ' · ' : ''}{inr(l.price)} each</p>
              </div>
              <div className="w-24 h-[38px] rounded-[10px] border flex items-center justify-between flex-shrink-0"
                   style={{ borderColor: `${colors.accent}55`, backgroundColor: `${colors.accent}0f`, color: colors.button }}>
                <button type="button" onClick={() => step(l.key, -1)} aria-label={`One less ${l.name}`} className="w-[34px] h-9 grid place-items-center"><Minus size={15} strokeWidth={3} /></button>
                <span className="text-[15px] font-extrabold">{l.qty}</span>
                <button type="button" onClick={() => step(l.key, 1)} aria-label={`One more ${l.name}`} className="w-[34px] h-9 grid place-items-center"><Plus size={15} strokeWidth={3} /></button>
              </div>
              <p className="w-16 text-right text-[14.5px] font-extrabold text-gray-900">{inr(l.qty * l.price)}</p>
            </div>
          ))}
          <button type="button" onClick={() => go('menu')} className="flex items-center gap-2 min-h-[48px] text-sm font-bold" style={{ color: colors.button }}>
            <Plus size={16} strokeWidth={2.6} /> Add more dishes
          </button>
        </div>

        <div className="bg-white border border-gray-200 rounded-[18px] p-3.5 space-y-1.5">
          <label htmlFor="dine-note" className="text-[13px] font-extrabold text-gray-900">Note for the kitchen <span className="font-medium text-gray-600">optional</span></label>
          <textarea id="dine-note" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. less spicy, no onion, Jain"
            className="w-full resize-none border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-200" />
        </div>

        {needGuest && (
          <div className="bg-white border border-gray-200 rounded-[18px] p-3.5 space-y-2.5">
            <div>
              <p className="text-sm font-extrabold text-gray-900">Your bill comes on WhatsApp</p>
              <p className="text-[12.5px] text-gray-600 leading-relaxed mt-0.5">Asked only once for this table. Everyone at the table can order more; it all goes on one bill.</p>
            </div>
            <div>
              <label htmlFor="dine-name" className="block text-[12.5px] font-bold text-gray-700 mb-1">Your name</label>
              <input id="dine-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="name"
                className="w-full h-[46px] border border-gray-300 rounded-xl px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-gray-200" />
            </div>
            <div>
              <label htmlFor="dine-phone" className="block text-[12.5px] font-bold text-gray-700 mb-1">WhatsApp number</label>
              <div className="flex items-center h-[46px] border border-gray-300 rounded-xl overflow-hidden">
                <span className="px-2.5 h-full flex items-center bg-gray-50 border-r border-gray-200 text-sm font-bold text-gray-700">+91</span>
                <input id="dine-phone" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 12))}
                  className="flex-1 min-w-0 h-full px-3 text-[15px] focus:outline-none" />
              </div>
            </div>
          </div>
        )}

        <p className="mx-1 text-[12.5px] text-gray-600 leading-relaxed flex gap-2">
          <Clock size={16} className="flex-shrink-0 mt-0.5" /> The kitchen starts as soon as you send. You pay at the end, from this phone or at the counter.
        </p>
      </div>

      <BottomBar>
        {err && <p role="alert" className="text-[13px] font-semibold text-red-700">{err}</p>}
        <div className="flex justify-between text-[13.5px] text-gray-700"><span>{count} {count === 1 ? 'item' : 'items'}{data.settings?.gstOn ? ' · before GST' : ''}</span><b className="text-gray-900">{inr(subtotal)}</b></div>
        <button type="button" onClick={send} disabled={busy}
          className="w-full h-14 rounded-2xl text-white text-base font-extrabold flex items-center justify-center gap-2.5 disabled:opacity-60" style={{ backgroundColor: colors.button }}>
          <ChefHat size={19} /> {busy ? 'Sending…' : 'Send to the kitchen'}
        </button>
      </BottomBar>
    </div>
  );
}

// ── 4. Status and bill so far ────────────────────────────────────────────────
function StatusScreen({ slug, code, data, colors, where, go, liveSession, paidSession, setData }) {
  const [calling, setCalling] = useState(false);
  const session = liveSession || paidSession;
  if (!session) {
    return (
      <div>
        <TopBar title={where} onBack={() => go('home')} />
        <div className="p-6 text-center space-y-3">
          <p className="text-sm text-gray-600">No orders at this table yet.</p>
          <button type="button" onClick={() => go('menu')} className="h-12 px-5 rounded-xl text-white font-bold" style={{ backgroundColor: colors.button }}>See the menu</button>
        </div>
      </div>
    );
  }
  const rounds = session.rounds;
  const last = [...session.rounds].reverse().find((r) => r.status !== 'cancelled');
  const allServed = session.rounds.every((r) => r.status === 'served' || r.status === 'cancelled');
  const held = session.rounds.some((r) => r.status === 'held');
  const callWaiter = async () => { setCalling(true); try { setData(await dineCall(slug, code, 'waiter')); } catch { /* stays */ } finally { setCalling(false); } };
  const count = session.rounds.filter((r) => r.status !== 'cancelled' && r.status !== 'held').reduce((a, r) => a + r.items.reduce((b, i) => b + i.qty, 0), 0);

  return (
    <div className="pb-44">
      <TopBar title={where} sub={`Updates by itself · since ${clock(session.openedAt)}`} onBack={() => go('home')}
        right={(
          <button type="button" onClick={callWaiter} disabled={calling} aria-label={data.waiterCalled ? 'Waiter called' : 'Call a waiter'}
            className={`w-11 h-11 rounded-xl border grid place-items-center mr-1.5 ${data.waiterCalled ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-gray-200 bg-white text-gray-900'}`}>
            <BellRing size={20} />
          </button>
        )} />
      <div className="p-3 space-y-3">
        <div className={`rounded-2xl border px-3.5 py-3 flex gap-2.5 items-center ${held ? 'bg-sky-50 border-sky-300' : 'bg-emerald-50 border-emerald-300'}`}>
          <span className={`w-[34px] h-[34px] rounded-full grid place-items-center text-white flex-shrink-0 ${held ? 'bg-sky-700' : 'bg-emerald-700'}`}>
            {held ? <Clock size={18} /> : <Check size={18} strokeWidth={3} />}
          </span>
          <div>
            <p className={`text-[14.5px] font-extrabold ${held ? 'text-sky-900' : 'text-emerald-900'}`}>
              {held ? 'A waiter will confirm your order' : allServed ? 'Everything is served' : `Order ${last?.no ?? ''} sent to the kitchen`}
            </p>
            <p className={`text-[12.5px] ${held ? 'text-sky-900' : 'text-emerald-900'}`}>
              {held ? 'It goes to the kitchen in a moment.' : allServed ? 'Enjoy your meal. Pay whenever you are ready.' : `The kitchen got it at ${clock(last?.createdAt)}. This page updates by itself.`}
            </p>
          </div>
        </div>

        {rounds.map((r) => {
          const look = ROUND_LOOK[r.status] || ROUND_LOOK.new;
          return (
            <div key={r.id} className={`bg-white border border-gray-200 rounded-[18px] p-3.5 ${r.status === 'cancelled' ? 'opacity-60' : ''}`}>
              <div className="flex justify-between items-baseline gap-2">
                <p className="text-sm font-extrabold text-gray-900">Order {r.no}{r.byStaff ? ' · by the waiter' : ''}</p>
                <p className="text-xs text-gray-600">{clock(r.createdAt)}</p>
              </div>
              {r.items.map((i, n) => (
                <div key={n} className="flex items-center gap-2.5 pt-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-[14.5px] font-bold text-gray-900">{i.qty} × {i.name}{i.variant ? <span className="font-medium text-gray-600"> ({i.variant})</span> : null}</p>
                  </div>
                  <span className={`flex-shrink-0 h-7 px-2.5 rounded-full border inline-flex items-center text-xs font-extrabold ${look.chip}`}>{look.label}</span>
                </div>
              ))}
              {r.note && <p className="text-xs text-amber-800 mt-1.5">Note: {r.note}</p>}
            </div>
          );
        })}

        {session.status === 'open' && (
          <button type="button" onClick={() => go('menu')} className="w-full h-[50px] rounded-[14px] border border-gray-300 bg-white text-gray-900 text-[14.5px] font-bold flex items-center justify-center gap-2">
            <Plus size={17} strokeWidth={2.6} /> Order more dishes
          </button>
        )}
        {data.waiterCalled && <p className="text-center text-[13px] font-bold text-emerald-800">A waiter is coming to {where.split(' · ')[0]}.</p>}
      </div>

      <BottomBar>
        <div className="flex justify-between items-baseline">
          <span className="text-[13.5px] text-gray-700">Bill so far · {count} {count === 1 ? 'item' : 'items'}</span>
          <span className="text-[13.5px] text-gray-700">{session.gstOn ? `${inr(session.subtotal)} + GST = ` : ''}<b className="text-base text-gray-900">{inr(session.total - (Number(session.tip) || 0))}</b></span>
        </div>
        {session.status === 'paid' ? (
          <button type="button" onClick={() => go('done')} className="w-full h-14 rounded-2xl bg-emerald-700 text-white text-base font-extrabold">Paid · see your bill</button>
        ) : (
          <button type="button" onClick={() => go('pay')} disabled={count === 0}
            className="w-full h-14 rounded-2xl text-white text-base font-extrabold flex items-center justify-center gap-2.5 disabled:opacity-50" style={{ backgroundColor: colors.button }}>
            <Receipt size={19} /> See the bill and pay
          </button>
        )}
      </BottomBar>
    </div>
  );
}

// ── 5. Pay ───────────────────────────────────────────────────────────────────
function PayScreen({ slug, code, config, data, colors, where, go, liveSession, paidSession, setData, remember, refresh }) {
  const s = data.settings || {};
  const [tip, setTip] = useState(0);
  const [method, setMethod] = useState(data.payOnline ? 'online' : 'counter');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [told, setTold] = useState(Boolean(data.billAsked));
  const session = liveSession || paidSession;
  const doneRef = useRef(false);

  useEffect(() => {
    if (paidSession && !doneRef.current) { doneRef.current = true; go('done'); }
  }, [paidSession, go]);

  if (!session) {
    return (
      <div>
        <TopBar title="Bill" sub={where} onBack={() => go('home')} />
        <p className="p-6 text-center text-sm text-gray-600">No bill at this table yet.</p>
      </div>
    );
  }
  const lines = mergedLines(session.rounds);
  const tipNow = s.tipOn ? tip : 0;
  const base = Number(session.total) - (Number(session.tip) || 0) - (Number(session.roundOff) || 0);
  const total = Math.round(base + tipNow);
  const [cgst, sgst] = gstHalves(session.gst);
  const held = session.rounds.some((r) => r.status === 'held');

  const payNow = async () => {
    setBusy(true); setErr('');
    try {
      remember(session.id);
      const start = await dinePayStart(slug, code, tipNow);
      const res = await payOnline({
        slug, orderRowId: start.orderId,
        customer: { name: session.guestName || '', phone: '' },
        storeName: config.businessName, themeColor: colors.button,
      });
      if (res?.paid) {
        await refresh();
        go('done');
      }
    } catch (e) {
      setErr(e.message || 'Could not start the payment.');
    } finally {
      setBusy(false);
    }
  };
  const tellCounter = async () => {
    setBusy(true); setErr('');
    try { remember(session.id); setData(await dineCall(slug, code, 'bill')); setTold(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="pb-40">
      <TopBar title={`Bill · ${placeName(data.table)}`} sub={session.billNo ? `Bill no. ${session.billNo}` : config.businessName} onBack={() => go('status')} />
      <div className="p-3 space-y-3">
        <div className="bg-white border border-gray-200 rounded-[18px] p-3.5 space-y-2">
          {lines.map((l) => (
            <div key={l.key} className="flex justify-between gap-2.5 text-sm">
              <span className="min-w-0 text-gray-900">{l.name}{l.variant ? ` (${l.variant})` : ''} <span className="text-gray-600">· {l.qty} × {inr(l.price)}</span></span>
              <b className="text-gray-900">{inr(l.qty * l.price)}</b>
            </div>
          ))}
          <div className="h-px bg-gray-200 my-1" />
          <Row label="Subtotal" value={inr(session.subtotal)} />
          {session.gstOn && <Row label={`CGST ${session.gstRate / 2}%`} value={inr(cgst)} />}
          {session.gstOn && <Row label={`SGST ${session.gstRate / 2}%`} value={inr(sgst)} />}
          {tipNow > 0 && <Row label="Tip for the staff" value={inr(tipNow)} />}
          <div className="flex justify-between items-baseline pt-1"><span className="text-[15px] font-extrabold text-gray-900">Total</span><span className="text-[22px] font-extrabold text-gray-900">{inr(total)}</span></div>
        </div>

        {s.tipOn && (
          <div className="bg-white border border-gray-200 rounded-[18px] p-3.5 space-y-2.5">
            <p className="text-sm font-extrabold text-gray-900">Tip for the staff <span className="font-medium text-gray-600">optional</span></p>
            <div className="grid grid-cols-4 gap-2">
              {[0, 20, 50, 100].map((v) => (
                <button key={v} type="button" aria-pressed={tip === v} onClick={() => setTip(v)}
                  className={`h-11 rounded-xl text-sm font-bold ${tip === v ? 'border-2' : 'border border-gray-300 text-gray-700 bg-white'}`}
                  style={tip === v ? { borderColor: colors.button, color: colors.button, backgroundColor: `${colors.accent}12` } : undefined}>
                  {v === 0 ? 'No tip' : inr(v)}
                </button>
              ))}
            </div>
          </div>
        )}

        <fieldset className="bg-white border border-gray-200 rounded-[18px] p-3.5 space-y-2">
          <legend className="sr-only">Pay with</legend>
          <p className="text-sm font-extrabold text-gray-900 mb-1">Pay with</p>
          {data.payOnline && (
            <PayOption on={method === 'online'} onPick={() => setMethod('online')} colors={colors}
              title="Pay now from this phone" sub="UPI app (Google Pay, PhonePe, Paytm) or card" />
          )}
          <PayOption on={method === 'counter'} onPick={() => setMethod('counter')} colors={colors}
            title="Pay at the counter" sub="Cash or UPI to the cashier" />
          {data.payOnline && <p className="text-xs text-gray-600 leading-relaxed pt-0.5">Online payments go straight to {config.businessName}'s own account, through Razorpay.</p>}
        </fieldset>
      </div>

      <BottomBar>
        {err && <p role="alert" className="text-[13px] font-semibold text-red-700">{err}</p>}
        {held && <p className="text-[13px] font-semibold text-sky-900">A waiter has not confirmed your last order yet. Please wait a moment.</p>}
        {method === 'online' ? (
          <button type="button" onClick={payNow} disabled={busy || held}
            className="w-full h-14 rounded-2xl text-white text-base font-extrabold flex items-center justify-center gap-2.5 disabled:opacity-50" style={{ backgroundColor: colors.button }}>
            <Lock size={18} /> {busy ? 'Opening…' : `Pay ${inr(total)}`}
          </button>
        ) : (
          <>
            {told && <p className="rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-2.5 text-[13px] text-emerald-900 leading-relaxed"><b>The counter knows: {placeName(data.table)}, {inr(total - tipNow)}.</b> Your bill link comes here once they mark it paid.</p>}
            <button type="button" onClick={tellCounter} disabled={busy || told}
              className="w-full h-14 rounded-2xl text-white text-base font-extrabold disabled:opacity-60" style={{ backgroundColor: colors.button }}>
              {told ? 'Waiting for the counter…' : 'I will pay at the counter'}
            </button>
          </>
        )}
      </BottomBar>
    </div>
  );
}

function Row({ label, value }) {
  return <div className="flex justify-between text-[13.5px] text-gray-700"><span>{label}</span><span>{value}</span></div>;
}

function PayOption({ on, onPick, title, sub, colors }) {
  return (
    <label className={`flex items-center gap-3 min-h-[58px] px-3 py-2 rounded-[14px] cursor-pointer ${on ? 'border-2' : 'border border-gray-200'}`}
           style={on ? { borderColor: colors.button, backgroundColor: `${colors.accent}0d` } : undefined}>
      <input type="radio" name="dine-pay" checked={on} onChange={onPick} className="w-[18px] h-[18px]" style={{ accentColor: colors.button }} />
      <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold text-gray-900">{title}</span><span className="block text-xs text-gray-600">{sub}</span></span>
    </label>
  );
}

// ── 6. Paid ──────────────────────────────────────────────────────────────────
function DoneScreen({ slug, data, config, colors, go, paidSession }) {
  const s = data.settings || {};
  const [rating, setRating] = useState(0);
  if (!paidSession) {
    return (
      <div>
        <TopBar title="Bill" onBack={() => go('home')} />
        <div className="p-6 text-center space-y-2">
          <p className="text-base font-extrabold text-gray-900">Waiting for the counter</p>
          <p className="text-sm text-gray-600">Once they mark your bill paid, your bill link shows here. This page updates by itself.</p>
        </div>
      </div>
    );
  }
  const billHref = `/bill/${paidSession.billToken}`;
  const paidWith = { online: 'Paid online', cash: 'Cash', upi: 'UPI', card: 'Card' }[paidSession.paidBy] || 'Paid';
  return (
    <div className="px-3 pt-7 pb-8 space-y-3">
      <div className="flex flex-col items-center text-center gap-2 pb-1">
        <span className="w-16 h-16 rounded-full bg-emerald-700 text-white grid place-items-center"><Check size={32} strokeWidth={3} /></span>
        <h1 className="text-2xl font-extrabold text-gray-900 mt-1">Paid {inr(paidSession.total)}</h1>
        <p className="text-sm text-gray-700">Thank you{paidSession.guestName ? `, ${paidSession.guestName}` : ''}. See you again at {config.businessName}.</p>
        <p className="text-[12.5px] text-gray-600">{paidWith} · {placeName(data.table)}{paidSession.billNo ? ` · Bill no. ${paidSession.billNo}` : ''}</p>
      </div>

      <a href={billHref} className="bg-white border border-gray-200 rounded-[18px] p-3.5 flex gap-3 items-center">
        <span className="w-[42px] h-[42px] rounded-xl bg-gray-100 text-gray-800 grid place-items-center flex-shrink-0"><Receipt size={21} /></span>
        <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-extrabold text-gray-900">Your bill</span><span className="block text-[12.5px] text-gray-600">Open, save or print it</span></span>
        <span className="h-10 px-3 rounded-[10px] border border-gray-300 text-gray-900 flex items-center text-[13px] font-bold">View bill</span>
      </a>

      {s.googleReviewUrl && (
        <div className="bg-white border border-gray-200 rounded-[18px] p-4 flex flex-col items-center gap-2.5 text-center">
          <p className="text-base font-extrabold text-gray-900">How was your meal?</p>
          <p className="text-[13px] text-gray-600">Your Google review helps a small restaurant a lot.</p>
          {/* Every star opens the same Google page: Google does not allow sending only happy guests there. */}
          <div className="flex gap-1.5" role="group" aria-label="Rate on Google">
            {[1, 2, 3, 4, 5].map((n) => (
              <a key={n} href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer" onClick={() => setRating(n)}
                 aria-label={`${n} ${n === 1 ? 'star' : 'stars'} on Google`} className="w-12 h-12 grid place-items-center"
                 style={{ color: n <= rating ? '#d97706' : '#9ca3af' }}>
                <Star size={34} strokeWidth={1.6} fill={n <= rating ? '#f59e0b' : 'none'} />
              </a>
            ))}
          </div>
          <a href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer"
             className="w-full h-[50px] rounded-[14px] bg-gray-900 text-white flex items-center justify-center gap-2 text-[15px] font-extrabold">
            Write a Google review <ExternalLink size={16} />
          </a>
        </div>
      )}

      {s.instagram && <ExtrasCard settings={{ instagram: s.instagram }} compact />}

      <a href={`/${slug}`} className="flex items-center gap-3 p-3.5 rounded-[18px] border" style={{ backgroundColor: `${colors.accent}12`, borderColor: `${colors.accent}33` }}>
        <Truck size={22} style={{ color: colors.button }} className="flex-shrink-0" />
        <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-extrabold text-gray-900">Craving it at home?</span><span className="block text-[12.5px] text-gray-700">Order delivery or takeaway: pocketlink.store/{slug}</span></span>
        <ChevronRight size={18} className="text-gray-600" />
      </a>
    </div>
  );
}
