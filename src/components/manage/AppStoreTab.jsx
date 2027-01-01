import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, CheckCircle2, ExternalLink, ImageOff, Loader2, Lock, Monitor, Pencil, Play, Smartphone, Undo2, X } from 'lucide-react';
import { fetchAppStore, settleAppStore, buyTheme, wearLook } from '../../utils/appStore';
import { dressed, forShop, heroWords, lookOf, lookVars, LOOKS, photoOf, withPhoto } from '../../looks/looks.mjs';
import { LookHeader, LookTop } from '../../looks/LookParts.jsx';
import { useFont } from '../../looks/useLook.js';
import { isSoldOut } from '../../utils/stockCount';
import { formatINR } from '../../utils/currency';
import { pinColors } from '../../utils/pinGate';

/**
 * Manage > App store: themes for the shop page, each sold once (src/looks).
 *
 * The owner looks at a theme with the shop's own photos, tries it on the real
 * page, pays PocketLink through Razorpay, and then decides when customers see it.
 * Nothing here changes the shop page except "Put it on my shop", "Put it live"
 * and "Use the simple look", and each of those is the database's own step
 * (app_store_look), not the dashboard's Save.
 *
 * `onLook(look)` tells the dashboard what the shop wears now.
 */

const TONE = {
  ok:   'bg-emerald-50 text-emerald-700 border-emerald-100',
  wait: 'bg-amber-50 text-amber-700 border-amber-100',
  err:  'bg-rose-50 text-rose-700 border-rose-100',
};
const rupees = (paise) => formatINR((Number(paise) || 0) / 100);
const day = (iso) => { const t = new Date(iso); return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); };
const none = () => {};

const mainBtn = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl text-[14px] font-bold text-white transition active:scale-[0.98] disabled:opacity-60';
const lineBtn = 'inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl text-[14px] font-bold text-gray-900 bg-white border border-gray-200 hover:bg-gray-50 transition active:scale-[0.98] disabled:opacity-60';
const card = 'rounded-2xl bg-white border border-gray-200';

/* ── the shop's own page, drawn small ──────────────────────────────────── */

// `width` is the screen it is drawn for (390 a phone, 1280 a computer); it is then
// scaled to the space there is. Drawn when it comes near the screen.
function Preview({ config, look, width = 390, height = 640, className = '' }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0);
  const [near, setNear] = useState(false);
  useFont(near ? look : null);
  useEffect(() => {
    const el = box.current;
    const size = new ResizeObserver(([e]) => setScale(e.contentRect.width / width));
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); seen.disconnect(); } }, { rootMargin: '300px' });
    size.observe(el); seen.observe(el);
    return () => { size.disconnect(); seen.disconnect(); };
  }, [width]);

  const page = useMemo(() => {
    const own = dressed(config, look); const products = own.products || [];
    return {
      config: own, look, products, mostLoved: products.filter((p) => !isSoldOut(p)).slice(0, 8), salesMap: null, cart: [], waLink: '#', active: 'all', max: null,
      add: none, inc: none, dec: none, setQty: none, open: none, category: none, toProducts: none, under: none,
    };
  }, [config, look]);

  return (
    <div ref={box} inert aria-hidden="true" className={`relative overflow-hidden ${className}`} style={{ aspectRatio: `${width} / ${height}`, background: look.bg }}>
      {near && scale > 0 && (
        <div data-look={look.id} className="absolute left-0 top-0 origin-top-left" style={{ ...lookVars(look), width, transform: `scale(${scale})`, background: look.bg, color: look.ink }}>
          <LookHeader config={page.config} look={look} still onSearch={none} onCart={none} onCategory={none} />
          <LookTop s={page} short />
        </div>
      )}
    </div>
  );
}

/* ── a small window over the page ──────────────────────────────────────── */

function Sheet({ title, onClose, busy = false, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={busy ? undefined : onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
          <p className="text-[15px] font-bold text-gray-900">{title}</p>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="ml-auto text-gray-400 hover:text-gray-600 w-11 h-11 -mr-3 flex items-center justify-center disabled:opacity-40"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 space-y-4">{children}</div>
      </div>
    </div>, document.body);
}

/* ── trying a theme on, on the shop's real page ────────────────────────── */

function TryOn({ slug, name, look, action, onAction, onClose, wide, btn }) {
  const [screen, setScreen] = useState(wide ? 'computer' : 'phone');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const was = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = was; window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  const src = `/${slug}?${new URLSearchParams({ try: look.id, ...(look.title ? { title: look.title } : {}), ...(look.photo ? { photo: look.photo } : {}), ...(look.color === 'shop' ? { color: 'shop' } : {}) })}`;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-gray-200" role="dialog" aria-modal="true" aria-label={`Trying ${name}`}>
      <div className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-[#061310] text-white">
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 min-h-11 px-2.5 rounded-xl text-[14px] font-bold hover:bg-white/10"><ArrowLeft size={18} />Back</button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[14px] font-bold truncate">{name}</p>
          <p className="text-[12.5px] text-white/75 truncate">Only you can see this</p>
        </div>
        {wide && (
          <div className="flex rounded-xl bg-white/10 p-1" role="group" aria-label="Screen">
            {[['phone', Smartphone, 'Phone'], ['computer', Monitor, 'Computer']].map(([k, I, label]) => (
              <button key={k} type="button" aria-pressed={screen === k} onClick={() => setScreen(k)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px] font-semibold ${screen === k ? 'bg-white text-gray-900' : 'text-white/80 hover:text-white'}`}><I size={16} />{label}</button>
            ))}
          </div>
        )}
        {action && <button type="button" onClick={onAction} className={`${mainBtn} px-4`} style={{ backgroundColor: btn }}>{action}</button>}
      </div>
      <div className="relative flex-1 min-h-0 flex justify-center">
        {!ready && <p className="absolute inset-0 grid place-items-center text-[14px] text-gray-600">Opening your shop…</p>}
        <iframe key={src} src={src} title={`Your shop in ${name}`} onLoad={() => setReady(true)}
          className={`relative border-0 h-full bg-white ${screen === 'phone' && wide ? 'w-[400px] max-h-[860px] my-auto shadow-xl rounded-[22px]' : 'w-full'} ${ready ? '' : 'opacity-0'}`} />
      </div>
    </div>, document.body);
}

/* ── the words, photo and colour at the top of the page ────────────────── */

function EditLook({ config, look, wide, btn, themeColor, busy, onSave, onTry, onCancel }) {
  const [title, setTitle] = useState(look.title || '');
  const [photo, setPhoto] = useState(look.photo || '');
  const [color, setColor] = useState(look.color === 'shop' ? 'shop' : '');
  const draft = { id: look.id, ...(title.trim() ? { title: title.trim() } : {}), ...(photo ? { photo } : {}), ...(color ? { color } : {}) };
  const shown = lookOf(config, draft);
  const was = JSON.stringify([look.title || '', look.photo || '', look.color === 'shop' ? 'shop' : '']);
  const changed = JSON.stringify([title.trim(), photo, color]) !== was;
  const photos = [...(config.coverImage ? [{ key: 'cover', src: config.coverImage, label: 'Your cover photo' }] : []),
    ...withPhoto(config.products).slice(0, 23).map((p) => ({ key: String(p.id), src: photoOf(p), label: p.name }))];
  const own = heroWords(config, { ...shown, title: '' }).title;
  const pick = (on) => (on ? { borderColor: themeColor, boxShadow: `0 0 0 1px ${themeColor}` } : undefined);

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="space-y-4">
        <section className={`${card} p-4 sm:p-5`}>
          <label htmlFor="look-title" className="block text-[15px] font-bold text-gray-900">The big line at the top</label>
          <input id="look-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={own}
            className="mt-2.5 w-full h-12 px-3.5 rounded-xl border border-gray-200 bg-white text-[15px] text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-4 focus:ring-gray-100 focus:border-gray-400" />
          <p className="mt-2 text-[13px] text-gray-500">Short is best. Leave it empty to show your tagline.</p>
        </section>
        {photos.length > 0 && (
          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-bold text-gray-900">The photo at the top</h3>
            <div className="mt-3 grid grid-cols-4 sm:grid-cols-6 gap-2.5">
              <button type="button" aria-pressed={!photo} onClick={() => setPhoto('')} className="aspect-square rounded-xl border-2 border-gray-200 text-[12.5px] font-semibold text-gray-700 leading-tight px-1" style={pick(!photo)}>Let the theme choose</button>
              {photos.map((p) => (
                <button key={p.key} type="button" aria-pressed={photo === p.key} aria-label={p.label} title={p.label} onClick={() => setPhoto(p.key)} className="relative aspect-square rounded-xl border-2 border-gray-200 overflow-hidden bg-gray-50" style={pick(photo === p.key)}>
                  <img src={p.src} alt="" loading="lazy" className="w-full h-full object-cover" />
                  {photo === p.key && <span className="absolute right-1 top-1 w-5 h-5 rounded-full grid place-items-center text-white" style={{ backgroundColor: btn }}><Check size={13} strokeWidth={3} /></span>}
                </button>
              ))}
            </div>
          </section>
        )}
        {!LOOKS[look.id].own && config.theme?.primary && (
          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-bold text-gray-900">Colour</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[['', 'The theme’s colour', LOOKS[look.id].br], ['shop', 'My shop’s colour', config.theme.primary]].map(([k, label, c]) => (
                <button key={k || 'theme'} type="button" aria-pressed={color === k} onClick={() => setColor(k)} className="flex items-center gap-3 min-h-14 px-3.5 rounded-xl border-2 border-gray-200 text-left text-[14px] font-semibold text-gray-900" style={pick(color === k)}>
                  <span className="w-7 h-7 rounded-full shrink-0 border border-black/10" style={{ background: c }} />{label}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="flex flex-wrap gap-2.5">
          <button type="button" disabled={!changed || busy} onClick={() => onSave(draft)} className={mainBtn} style={{ backgroundColor: btn }}>{busy && <Loader2 size={16} className="animate-spin" />}Put it live</button>
          <button type="button" disabled={busy} onClick={() => onTry(draft)} className={lineBtn}><Play size={16} />See it on my shop</button>
          <button type="button" disabled={busy} onClick={onCancel} className={lineBtn}>Leave it</button>
        </div>
        <p className="text-[13px] text-gray-500">Your customers see the change only after you press Put it live.</p>
      </div>
      <div className={`${card} p-2 ${wide ? 'sticky top-24' : ''}`}><Preview config={config} look={shown} height={660} className="rounded-xl" /></div>
    </div>
  );
}

/* ── the section itself ────────────────────────────────────────────────── */

export default function AppStoreTab({ slug, pin, config, themeColor = '#0d9488', viewHref, wide = false, onLook }) {
  const btn = pinColors(themeColor).button;
  const [store, setStore] = useState(null);               // null = loading; else what fetchAppStore gave
  const [view, setView] = useState({ name: 'list' });      // list | item | mine | edit
  const [sheet, setSheet] = useState(null);                // { kind: 'pay' | 'yours' | 'done', id, before }
  const [trying, setTrying] = useState(null);              // { look, offer }: being tried on; offer = with the button to take it
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);              // { tone, text }
  const top = useRef(null);
  const tell = useRef(onLook);
  useEffect(() => { tell.current = onLook; });

  // Read the store; a payment whose answer never came back is settled first.
  const read = useCallback(async () => {
    const s = await fetchAppStore(slug, pin);
    if (!s.ok || s.waiting === 0) return { s };
    const r = await settleAppStore(slug, pin);
    return r.got.length ? { s: await fetchAppStore(slug, pin), got: r.got } : { s };
  }, [slug, pin]);
  const take = useCallback(({ s, got }) => {
    setStore(s);
    if (got?.length && s.ok) setNotice({ tone: 'ok', text: `Your payment came through. ${got.map((id) => LOOKS[id]?.name || id).join(' and ')} is yours.` });
  }, []);
  useEffect(() => {
    let alive = true;
    read().then((r) => { if (alive) take(r); });
    return () => { alive = false; };
  }, [read, take]);

  const closeTry = useCallback(() => setTrying(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const go = (name, id) => { setView({ name, id }); setNotice(null); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'instant' })); };

  const sold = useMemo(() => new Map((store?.items || []).map((i) => [i.id, i])), [store]);
  // What the database says it wears, not an old copy of the settings.
  const wears = useMemo(() => (store?.ok ? lookOf(config, store.look || { id: '' }) : null), [config, store]);
  const themes = useMemo(() => forShop(config).filter((t) => sold.has(t.id)), [config, sold]);
  const forSale = themes.filter((t) => sold.get(t.id).on_sale);
  const mine = themes.filter((t) => sold.get(t.id).bought);
  const has = (id) => Boolean(sold.get(id)?.bought);
  const looks = useMemo(() => Object.fromEntries(Object.keys(LOOKS).map((id) => [id, lookOf(config, { id })])), [config]);
  const plain = (id) => looks[id];

  async function wear(look, then) {
    setBusy(true); setNotice(null);
    const before = store.look;
    try {
      const now = await wearLook(slug, pin, look);
      setStore((s) => ({ ...s, look: now })); tell.current?.(now);
      then?.(before);
    } catch (e) {
      setSheet(null); setNotice({ tone: 'err', text: e?.message || 'Could not change your shop right now. Please try again.' });
    } finally { setBusy(false); }
  }
  const putOn = (id, extra = {}) => wear({ id, ...extra }, (before) => setSheet({ kind: 'done', id, before }));
  const takeOff = () => wear(null, () => { setSheet(null); setNotice({ tone: 'ok', text: 'Your shop has the simple look again. Your themes stay yours.' }); });
  const undo = (before) => wear(before, () => { setSheet(null); setNotice({ tone: 'ok', text: 'Your shop looks as it did before.' }); });

  async function pay(id) {
    setBusy(true); setNotice(null);
    try {
      const r = await buyTheme({ slug, pin, item: id, name: LOOKS[id].name, phone: config.whatsappNumber, themeColor });
      if (!r.paid) return;
      const s = await fetchAppStore(slug, pin);
      if (s.ok) setStore(s);
      if (r.got) setSheet({ kind: 'yours', id });
      else { setSheet(null); setNotice({ tone: 'wait', text: 'Your payment is received. Razorpay is still confirming it, so the theme comes to My things in a minute.', again: true }); }
    } catch (e) {
      setSheet(null); setNotice({ tone: 'err', text: e?.message || 'The payment did not go through. Please try again.' });
    } finally { setBusy(false); }
  }

  // The one main thing to do with a theme, in the words of its button.
  const wearing = (id) => wears?.id === id;
  const act = (id) => (wearing(id) ? null : has(id) ? 'Put it on my shop' : sold.get(id)?.on_sale ? `Buy for ${rupees(sold.get(id).price)}` : null);
  const doAct = (id) => { if (has(id)) putOn(id); else setSheet({ kind: 'pay', id }); };

  if (store === null) {
    return <div className="grid grid-cols-2 lg:grid-cols-3 gap-4" role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className={`${card} h-72 animate-pulse`} />)}</div>;
  }
  if (!store.ok) {
    return (
      <div className="rounded-2xl border border-amber-100 bg-amber-50/60 px-4 py-3.5 flex items-center gap-3">
        <ImageOff size={18} className="text-amber-500 shrink-0" />
        <div className="min-w-0 grow">
          <p className="text-sm font-bold text-gray-900">The App store couldn’t load</p>
          <p className="text-[13px] text-gray-600 mt-0.5">Your shop and your themes are safe. Check your connection.</p>
        </div>
        <button type="button" onClick={() => { setStore(null); read().then(take); }} className="shrink-0 min-h-11 px-4 rounded-xl text-[13px] font-bold text-white" style={{ backgroundColor: btn }}>Try again</button>
      </div>
    );
  }

  const tag = (id) => (wearing(id)
    ? <span className="inline-flex items-center gap-1 text-[13px] font-bold text-emerald-700"><CheckCircle2 size={15} />On your shop</span>
    : has(id) ? <span className="text-[13px] font-bold text-gray-900">Yours</span>
      : <span className="text-[15px] font-extrabold text-gray-900 tabular-nums">{rupees(sold.get(id).price)}</span>);

  const cards = (list) => (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
      {list.map((t) => (
        <div key={t.id} className={`${card} relative overflow-hidden flex flex-col transition hover:border-gray-300 hover:shadow-md focus-within:ring-4 focus-within:ring-gray-200`}>
          <Preview config={config} look={plain(t.id)} width={390} height={500} className="w-full border-b border-gray-100" />
          <div className="p-3 sm:p-4 flex flex-col gap-1 flex-1">
            {/* the whole card is this button */}
            <button type="button" onClick={() => go('item', t.id)} className="text-left text-[16px] font-extrabold text-gray-900 focus:outline-none after:absolute after:inset-0 after:content-['']">{t.name}</button>
            <p className="text-[13px] text-gray-500 leading-snug">{t.suits}</p>
            <p className="mt-auto pt-1.5">{tag(t.id)}</p>
          </div>
        </div>
      ))}
    </div>
  );

  const back = (to, label) => <button type="button" onClick={() => go(to)} className="inline-flex items-center gap-1.5 min-h-11 -ml-2 px-2 rounded-xl text-[14px] font-bold text-gray-700 hover:bg-gray-100"><ArrowLeft size={17} />{label}</button>;

  const best = forSale.find((t) => !has(t.id) && !wearing(t.id));
  const body = {
    list: () => (
      <div className="space-y-6">
        {best && (
          <section className="rounded-2xl overflow-hidden grid sm:grid-cols-[1fr_auto] gap-x-8 bg-[#061310] text-white">
            <div className="p-5 sm:p-8 self-center">
              <h2 className="text-[22px] sm:text-[28px] font-extrabold leading-tight text-balance">See your own shop in a new look</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-white/80 max-w-md">Try any theme with your own photos and products. Your customers see nothing until you say yes.</p>
              <button type="button" onClick={() => setTrying({ look: { id: best.id }, offer: true })} className={`${mainBtn} mt-5 !bg-white !text-gray-900`}><Play size={16} />Try {best.name}</button>
            </div>
            <div className="hidden sm:block w-[250px] lg:w-[290px] mr-8 pt-8 -mb-px"><Preview config={config} look={plain(best.id)} height={470} className="rounded-t-[22px]" /></div>
          </section>
        )}
        <section>
          <h2 className="text-[18px] font-extrabold text-gray-900">Themes for your shop</h2>
          <p className="text-[14px] text-gray-500 mt-0.5 mb-4">Shown with your own photos. Pay once, keep it.</p>
          {cards(forSale)}
        </section>
      </div>
    ),
    item: () => {
      const t = LOOKS[view.id]; const s = sold.get(view.id); const main = act(view.id); const look = wearing(view.id) ? wears : plain(view.id);
      return (
        <div className="space-y-5">
          {back('list', 'All themes')}
          <div className="grid lg:grid-cols-[1fr_340px] gap-5 lg:gap-8 items-start">
            <div className={`${card} p-2 sm:p-4 bg-gray-100`}>
              {wide ? (
                <div className="relative pb-10">
                  <Preview config={config} look={look} width={1280} height={900} className="rounded-xl shadow-sm w-[90%]" />
                  <Preview config={config} look={look} height={700} className="!absolute right-0 bottom-0 w-[27%] rounded-[18px] shadow-xl border-4 border-white" />
                </div>
              ) : <Preview config={config} look={look} height={400} className="rounded-xl" />}
            </div>
            <div>
              <h2 className="text-[24px] font-extrabold text-gray-900">{t.name}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600">{t.about}</p>
              {wearing(view.id) ? (
                <div className="mt-4 space-y-2.5">
                  <p className="inline-flex items-center gap-2 text-[15px] font-bold text-emerald-700"><CheckCircle2 size={19} />This is on your shop now</p>
                  <button type="button" onClick={() => go('edit')} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {has(view.id) ? <p className="text-[15px] font-bold text-gray-900">This theme is yours</p>
                    : <p className="text-[15px] text-gray-500"><b className="text-[26px] font-extrabold text-gray-900 tabular-nums mr-2">{rupees(s.price)}</b>GST included. Pay once, keep it.</p>}
                  <button type="button" onClick={() => setTrying({ look: { id: view.id }, offer: true })} className={`${lineBtn} w-full`}><Play size={16} />Try it on my shop</button>
                  {main && <button type="button" disabled={busy} onClick={() => doAct(view.id)} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}>{busy && <Loader2 size={16} className="animate-spin" />}{main}</button>}
                  <p className="text-[13px] text-gray-500">Your customers see nothing until you say yes.</p>
                </div>
              )}
              <h3 className="mt-6 text-[15px] font-bold text-gray-900">What you get</h3>
              <ul className="mt-2 space-y-1.5">{[...t.gives, 'Phone and computer, both'].map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Check size={17} className="mt-0.5 shrink-0" style={{ color: btn }} />{g}</li>)}</ul>
              <h3 className="mt-5 text-[15px] font-bold text-gray-900">What stays the same</h3>
              <ul className="mt-2 space-y-1.5">{['Your products, prices and photos', 'Orders, payments and checkout', 'Your web address'].map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Lock size={15} className="mt-0.5 shrink-0 text-gray-400" />{g}</li>)}</ul>
            </div>
          </div>
        </div>
      );
    },
    mine: () => (
      <div className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
        {wears && wide && <div className={`${card} p-2`}><Preview config={config} look={wears} height={660} className="rounded-xl" /></div>}
        <div className={`space-y-4 ${wears && wide ? '' : 'lg:col-span-2'}`}>
          <section className={`${card} p-4 sm:p-5`}>
            <p className="text-[13px] text-gray-500">Your shop wears</p>
            <h2 className="text-[20px] font-extrabold text-gray-900">{wears ? wears.name : 'The simple look'}</h2>
            <p className="text-[14px] text-gray-500 mt-0.5">{wears ? 'Your customers see this now.' : 'The look every PocketLink shop starts with.'}</p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {wears && <button type="button" onClick={() => go('edit')} className={mainBtn} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>}
              <button type="button" onClick={() => go('list')} className={wears ? lineBtn : mainBtn} style={wears ? undefined : { backgroundColor: btn }}>{wears ? 'Other themes' : 'See the themes'}</button>
              {wears && <button type="button" disabled={busy} onClick={takeOff} className={lineBtn}>Use the simple look</button>}
            </div>
          </section>
          <section className={`${card} p-4 sm:p-5`}>
            <h2 className="text-[16px] font-extrabold text-gray-900">Themes I bought</h2>
            {mine.length === 0 ? <p className="mt-1.5 text-[14px] text-gray-500">Nothing yet. A theme you buy stays here, and you can change between them any day.</p> : (
              <ul className="mt-2 divide-y divide-gray-100">
                {mine.map((t) => { const s = sold.get(t.id); return (
                  <li key={t.id} className="py-3 flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl shrink-0 border border-black/10" style={{ background: `linear-gradient(135deg, ${t.br} 0 50%, ${t.ac} 50% 72%, ${t.bg} 72%)` }} />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[15px] font-bold text-gray-900">{t.name}</b>
                      <span className="block text-[13px] text-gray-500">{rupees(s.paid)}, paid on {day(s.bought)}</span>
                    </span>
                    {wearing(t.id) ? tag(t.id) : <button type="button" disabled={busy} onClick={() => putOn(t.id)} className={lineBtn}>Use it</button>}
                  </li>
                ); })}
              </ul>
            )}
            {mine.length > 0 && <p className="mt-2 text-[13px] text-gray-500">The GST invoices are in Settings, under Billing.</p>}
          </section>
        </div>
      </div>
    ),
    edit: () => (wears ? (
      <div className="space-y-4">
        {back('mine', 'My things')}
        <h2 className="text-[20px] font-extrabold text-gray-900 !mt-1">Words and photo of {wears.name}</h2>
        <EditLook key={JSON.stringify(store.look)} config={config} look={store.look} wide={wide} btn={btn} themeColor={themeColor} busy={busy} onTry={(look) => setTrying({ look })} onCancel={() => go('mine')}
          onSave={(draft) => wear(draft, () => { go('mine'); setNotice({ tone: 'ok', text: 'Done. Your customers see it within two minutes.' }); })} />
      </div>
    ) : null),
  };
  const now = (view.name === 'item' && !sold.has(view.id)) || (view.name === 'edit' && !wears) ? 'list' : view.name;
  const named = sheet && LOOKS[sheet.id]?.name;

  return (
    <div ref={top} className="space-y-5 scroll-mt-24">
      {(now === 'list' || now === 'mine') && (
        <div className="inline-flex p-1 rounded-xl bg-gray-100" role="group" aria-label="App store">
          {[['list', 'Themes'], ['mine', mine.length ? `My things (${mine.length})` : 'My things']].map(([k, label]) => (
            <button key={k} type="button" aria-pressed={now === k} onClick={() => go(k)} className={`min-h-10 px-4 rounded-lg text-[14px] font-bold ${now === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{label}</button>
          ))}
        </div>
      )}
      {notice && (
        <div role="status" className={`flex items-center gap-3 text-[14px] font-semibold px-4 py-3 rounded-xl border ${TONE[notice.tone]}`}>
          <span className="flex-1">{notice.text}</span>
          {notice.again && <button type="button" onClick={() => read().then((r) => { setNotice(null); take(r); if (!r.got?.length) setNotice({ tone: 'wait', text: 'Still waiting for Razorpay. Your money is safe; try again in a minute.', again: true }); })} className="shrink-0 underline underline-offset-2">Check again</button>}
        </div>
      )}
      {body[now]()}

      {trying && (
        <TryOn slug={slug} name={LOOKS[trying.look.id].name} look={trying.look} wide={wide} btn={btn} onClose={closeTry}
          action={trying.offer ? act(trying.look.id) : null} onAction={() => { const { id } = trying.look; closeTry(); if (view.id !== id) go('item', id); doAct(id); }} />
      )}
      {sheet?.kind === 'pay' && (
        <Sheet title={`Buy ${named}`} busy={busy} onClose={closeSheet}>
          <p className="flex items-baseline justify-between text-[16px] text-gray-900"><span>{named} theme</span><b className="text-[22px] font-extrabold tabular-nums">{rupees(sold.get(sheet.id).price)}</b></p>
          <p className="text-[14px] text-gray-600 leading-relaxed">GST is inside this price. You pay once. It stays yours, also if you change your theme.</p>
          <button type="button" disabled={busy} onClick={() => pay(sheet.id)} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Lock size={16} />}Pay {rupees(sold.get(sheet.id).price)}</button>
          <p className="text-[13px] text-gray-500 text-center">UPI or card, through Razorpay</p>
        </Sheet>
      )}
      {sheet?.kind === 'yours' && (
        <Sheet title={`${named} is yours`} busy={busy} onClose={closeSheet}>
          <p className="text-[15px] text-gray-700 leading-relaxed">Your payment came through. Your shop still looks as before. Do you want your customers to see {named} now?</p>
          <button type="button" disabled={busy} onClick={() => putOn(sheet.id)} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}>{busy && <Loader2 size={17} className="animate-spin" />}Put it on my shop</button>
          <button type="button" disabled={busy} onClick={() => { setSheet(null); go('mine'); }} className={`${lineBtn} w-full`}>Later</button>
        </Sheet>
      )}
      {sheet?.kind === 'done' && (
        <Sheet title={`${named} is on your shop`} busy={busy} onClose={closeSheet}>
          <p className="text-[15px] text-gray-700 leading-relaxed">Your customers see it within two minutes.</p>
          <button type="button" disabled={busy} onClick={() => { setSheet(null); go('edit'); }} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>
          <a href={viewHref} target="_blank" rel="noopener noreferrer" className={`${lineBtn} w-full`}><ExternalLink size={16} />See my shop</a>
          <button type="button" disabled={busy} onClick={() => undo(sheet.before)} className="w-full min-h-11 inline-flex items-center justify-center gap-2 text-[14px] font-semibold text-gray-600 hover:text-gray-900"><Undo2 size={16} />Undo, bring the old look back</button>
        </Sheet>
      )}
    </div>
  );
}
