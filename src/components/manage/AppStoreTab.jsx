import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, ExternalLink, ImageOff, Loader2, Lock, Pencil, Play, Undo2 } from 'lucide-react';
import { fetchAppStore, settleAppStore, buyItem, wearLook, setApp, testOut } from '../../utils/appStore';
import { forShop, lookOf, LOOKS, storeLooks } from '../../looks/looks.mjs';
import { APPS, appsFor, cleanApp } from '../../apps/apps.mjs';
import { helpOf, keepMade, madeApp, madeFits } from '../../apps/made.mjs';
import { pinColors } from '../../utils/pinGate';
import AppPage, { StateText } from './appstore/AppPage';
import AppPicture, { AppSign } from './appstore/AppPicture';
import EditLook from './appstore/EditLook';
import MadePicture, { MadeSign } from './appstore/MadePicture';
import PagePreview from './appstore/PagePreview';
import Sheet from './appstore/Sheet';
import ThemePreview from './appstore/ThemePreview';
import TryOn from './appstore/TryOn';
import { card, dayOf, lineBtn, mainBtn, rupees, TONE } from './appstore/kit';

/**
 * Manage > App store: themes for the shop page (src/looks), widgets on it and
 * connectors to other tools (src/apps), each sold once.
 *
 * The owner looks at a thing with the shop's own photos, tries it on the real page,
 * pays PocketLink through Razorpay, and then decides when customers see it. Nothing
 * here changes the shop page except the buttons that say so, and each of those is the
 * database's own step (app_store_look, app_store_app), not the dashboard's Save.
 *
 * `onLook(look)` and `onApps(apps)` tell the dashboard what the shop has on now.
 */
// What the owner chose for a theme; the rest of a saved look is the database's.
const said = ({ id, title, photo, color, own }) => ({ id, ...(title ? { title } : {}), ...(photo ? { photo } : {}), ...(color ? { color } : {}), ...(own ? { own } : {}) });
// On a phone the row of sections is wider than the screen: the chosen one is always in it.
const inSight = (el) => { const row = el?.parentElement; if (row) row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2; };
const putOnNow = () => ({ at: Date.now() });
const ID_ONLY = new Set(['google-analytics', 'google-ads', 'clarity', 'google-search']);

export default function AppStoreTab({ slug, pin, config, themeColor = '#0d9488', viewHref, wide = false, onLook, onApps, onOffers }) {
  const btn = pinColors(themeColor).button;
  const [store, setStore] = useState(null);               // null = loading; else what fetchAppStore gave
  const [view, setView] = useState({ name: '' });          // themes | pages | widgets | connectors | mine | item | edit | app
  const [sheet, setSheet] = useState(null);                // { kind: 'pay' | 'yours' | 'done', id, before }
  const [trying, setTrying] = useState(null);              // { look | app, offer }: being tried on; offer = with the button to take it
  const [drafts, setDrafts] = useState({});                // what was written for a widget and not saved yet
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);              // { tone, text, again, see }
  const top = useRef(null);
  const tell = useRef({});
  useEffect(() => { tell.current = { onLook, onApps }; });

  // Read the store; a payment whose answer never came back is settled first.
  const read = useCallback(async () => {
    const s = await fetchAppStore(slug, pin);
    if (!s.ok || s.waiting === 0) return { s };
    const r = await settleAppStore(slug, pin);
    return r.got.length ? { s: await fetchAppStore(slug, pin), got: r.got } : { s };
  }, [slug, pin]);
  const take = useCallback(({ s, got }) => {
    setStore(s);
    if (got?.length && s.ok) setNotice({ tone: 'ok', text: `Your payment came through. ${got.map((id) => LOOKS[id]?.name || APPS[id]?.name || s.items.find((i) => i.id === id)?.name || id).join(' and ')} is yours.` });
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
  const has = (id) => Boolean(sold.get(id)?.bought);
  const mineOrSold = (x) => sold.has(x.id); const onSale = (x) => sold.get(x.id).on_sale;

  /* ── themes ── */
  // What the database says it wears, not an old copy of the settings.
  const wears = useMemo(() => (store?.ok ? lookOf(config, store.look || { id: '' }) : null), [config, store]);
  // The ready ones, and those the PocketLink team made in Studio: their design comes with the item.
  const studio = useMemo(() => storeLooks(store?.items), [store]);
  const all = useMemo(() => ({ ...LOOKS, ...Object.fromEntries(studio.map((k) => [k.id, k])) }), [studio]);
  // Widgets made in Studio stand beside the ready ones.
  const made = useMemo(() => Object.fromEntries((store?.items || []).map(madeApp).filter(Boolean).map((a) => [a.id, a])), [store]);
  const appOf = (id) => APPS[id] || made[id]; const help = (id) => helpOf(appOf(id)); const stateFor = (id) => help(id).state(savedOf(id), config);
  const nameOf = (id) => all[id]?.name || appOf(id)?.name || id;
  const fullName = (id) => (all[id] ? `${nameOf(id)} theme` : appOf(id)?.page ? `${nameOf(id)} product page` : nameOf(id));
  const designed = (look) => { const k = look && sold.get(look.id)?.theme; return k ? { ...look, d: k.d, name: k.name } : look; };
  const themes = useMemo(() => forShop(config, studio).filter((t) => sold.has(t.id)), [config, studio, sold]);
  const forSale = themes.filter(onSale);
  const mine = themes.filter((t) => has(t.id));
  const looks = useMemo(() => Object.fromEntries(Object.keys(all).map((id) => [id, lookOf(config, { id, d: sold.get(id)?.theme?.d, name: sold.get(id)?.theme?.name })])), [config, all, sold]);
  // The shop wears an older version than the one in the store now.
  // The PocketLink team tries an unfinished Studio theme on this shop (only our own shops).
  const testing = Boolean(store?.look?.test);
  const newer = Boolean(store?.look?.v && sold.get(store.look.id)?.theme?.v > store.look.v);
  const plain = (id) => looks[id];

  async function wear(look, then) {
    setBusy(true); setNotice(null);
    const before = store.look;
    try {
      const now = await wearLook(slug, pin, look);
      setStore((s) => ({ ...s, look: now })); tell.current.onLook?.(now);
      then?.(before);
    } catch (e) {
      setSheet(null); setNotice({ tone: 'err', text: e?.message || 'Could not change your page right now. Please try again.' });
    } finally { setBusy(false); }
  }
  const undoable = (look) => (look ? said(look) : null);
  const putOn = (id, extra = {}) => wear({ id, ...extra }, (before) => setSheet({ kind: 'done', id, before }));
  const takeOff = () => wear(null, () => { setSheet(null); setNotice({ tone: 'ok', text: 'Your page has the simple look again. Your themes stay yours.' }); });
  const undo = (before) => wear(undoable(before), () => { setSheet(null); setNotice({ tone: 'ok', text: 'Your page looks as it did before.' }); });

  /* ── widgets and connectors ── */
  const widgets = useMemo(() => [...appsFor(config, 'widget').filter((a) => sold.has(a.id)), ...Object.values(made).filter((a) => madeFits(a, config))], [config, sold, made]);
  // The page of a product in another design is a widget too, with a place of its own in the store.
  const pages = widgets.filter((a) => a.page); const small = widgets.filter((a) => !a.page);
  const connectors = useMemo(() => appsFor(config, 'connector').filter((a) => sold.has(a.id)), [config, sold]);
  const myApps = [...widgets, ...connectors].filter((a) => has(a.id));
  const savedOf = (id) => store.apps[id];
  // What the form shows: what was being written, else what is saved, else a first version made from the shop.
  const draftOf = (id) => {
    if (drafts[id]) return drafts[id];
    const s = Object.fromEntries(Object.entries(savedOf(id) || {}).filter(([k]) => k !== 'on'));
    if (store.out[id]) return { ...s, url: store.out[id].url };
    return Object.keys(s).length ? s : help(id).start(config);
  };
  const setDraft = (id, d) => setDrafts((all) => ({ ...all, [id]: d }));
  const tryApp = (id, offer) => { const set = help(id).tryOn(draftOf(id), config); if (set) setTrying({ app: { id, set }, offer }); };

  async function work(id, set) {
    setBusy(true); setNotice(null);
    const app = appOf(id); const widget = app.kind === 'widget'; const keep = (s) => (app.d ? keepMade(app, s) : ID_ONLY.has(id) ? cleanApp(id, s, config) : s);
    try {
      let apps = await setApp(slug, pin, id, set ? keep(app.page ? putOnNow() : set) : set);
      // One page for the products at a time. If this step fails, the one put on last still wins (apps/pageOn.js).
      if (app.page && set) for (const other of pages) if (other.id !== id && apps[other.id]?.on) apps = await setApp(slug, pin, other.id, null).catch(() => apps);
      const s = id.startsWith('orders-') ? await fetchAppStore(slug, pin) : null;
      setStore((was) => (s?.ok ? s : { ...was, apps })); tell.current.onApps?.(apps);
      setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)));
      setSheet(null);
      const state = helpOf(app).state(apps[id], config);
      setNotice(set ? { tone: 'ok', see: widget && state.key === 'on', text: app.page ? 'Done. Your products open on this page within two minutes.' : !widget ? `${nameOf(id)} is working now.` : state.key === 'later' ? `Saved. It ${state.text.replace(/^C/, 'c')}, by itself.` : 'Done. Your customers see it within two minutes.' }
        : { tone: 'ok', text: app.page ? `Your products do not use ${nameOf(id)} now. It stays yours.` : widget ? `${nameOf(id)} is off your page. It stays yours.` : `${nameOf(id)} has stopped. It stays yours.` });
      requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    } catch (e) {
      setSheet(null); setNotice({ tone: 'err', text: e?.message || 'Could not save this right now. Please try again.' });
    } finally { setBusy(false); }
  }
  // The test goes out within seconds; then its answer is read back.
  async function test(id) {
    setNotice(null);
    try {
      await testOut(slug, pin, id);
      for (let i = 0; i < 6; i += 1) {
        await new Promise((r) => setTimeout(r, 2500));
        const s = await fetchAppStore(slug, pin);
        if (s.ok) setStore(s);
        if (!s.ok || s.out[id]?.last?.tries > 0 || s.out[id]?.last?.state !== 'waiting') return;
      }
    } catch (e) { setNotice({ tone: 'err', text: e?.message || 'Could not send the test right now. Please try again.' }); }
  }

  /* ── paying ── */
  async function pay(id) {
    setBusy(true); setNotice(null);
    try {
      const r = await buyItem({ slug, pin, item: id, name: fullName(id), phone: config.whatsappNumber, themeColor });
      if (!r.paid) return;
      const s = await fetchAppStore(slug, pin);
      if (s.ok) setStore(s);
      if (r.got) setSheet({ kind: 'yours', id });
      else { setSheet(null); setNotice({ tone: 'wait', text: 'Your payment is received. Razorpay is still confirming it, so it comes to My things in a minute.', again: true }); }
    } catch (e) {
      setSheet(null); setNotice({ tone: 'err', text: e?.message || 'The payment did not go through. Please try again.' });
    } finally { setBusy(false); }
  }

  // The one main thing to do with a thing, in the words of its button.
  const wearing = (id) => wears?.id === id;
  const act = (id) => (wearing(id) || (appOf(id) && has(id)) ? null : has(id) ? 'Put it on my page' : sold.get(id)?.on_sale ? `Buy for ${rupees(sold.get(id).price)}` : null);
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
          <p className="text-[13px] text-gray-600 mt-0.5">Your shop and what you bought are safe. Check your connection.</p>
        </div>
        <button type="button" onClick={() => { setStore(null); read().then(take); }} className="shrink-0 min-h-11 px-4 rounded-xl text-[13px] font-bold text-white" style={{ backgroundColor: btn }}>Try again</button>
      </div>
    );
  }

  const price = (id) => <span className="text-[15px] font-extrabold text-gray-900 tabular-nums">{rupees(sold.get(id).price)}</span>;
  const tag = (id) => (wearing(id)
    ? <span className="inline-flex items-center gap-1 text-[13px] font-bold text-emerald-700"><CheckCircle2 size={15} />On your page</span>
    : has(id) ? <span className="text-[13px] font-bold text-gray-900">Yours</span> : price(id));
  const appTag = (id) => (has(id) ? <StateText state={savedOf(id)?.on ? stateFor(id) : { key: 'off', text: 'Yours, not in use' }} className="text-[13px]" /> : price(id));
  const cardBox = `${card} relative overflow-hidden transition hover:border-gray-300 hover:shadow-md focus-within:ring-4 focus-within:ring-gray-200`;
  // the whole card is this button
  const Open = ({ name, to, id, children }) => <button type="button" onClick={() => go(to, id)} aria-label={name} className="text-left text-[16px] font-extrabold text-gray-900 focus:outline-none after:absolute after:inset-0 after:content-['']">{children || name}</button>;
  const back = (to, label) => <button type="button" onClick={() => go(to)} className="inline-flex items-center gap-1.5 min-h-11 -ml-2 px-2 rounded-xl text-[14px] font-bold text-gray-700 hover:bg-gray-100"><ArrowLeft size={17} />{label}</button>;
  const head = (title, text) => <><h2 className="text-[18px] font-extrabold text-gray-900">{title}</h2><p className="text-[14px] text-gray-500 mt-0.5 mb-4">{text}</p></>;

  // Only Studio themes get new versions. The shop's page changes only when the owner says so.
  const newVersion = newer && (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5">
      <p className="text-[14px] font-bold text-gray-900">There is a newer version of {wears.name}</p>
      <p className="text-[13px] text-gray-600 mt-0.5">It is yours already. Your words and photo stay.</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" onClick={() => setTrying({ look: store.look })} className={lineBtn}><Play size={16} />See it on my page</button>
        <button type="button" disabled={busy} onClick={() => wear(said(store.look), () => setNotice({ tone: 'ok', see: true, text: 'Done. Your customers see the newer version within two minutes.' }))} className={lineBtn}>Put it on</button>
      </div>
    </div>
  );

  const notYet = (t) => !has(t.id) && !wearing(t.id); const best = forSale.find((t) => t.premium && notYet(t)) || forSale.find(notYet);
  const premium = forSale.filter((t) => t.premium); const more = forSale.filter((t) => !t.premium);
  const pageNow = pages.find((a) => has(a.id) && savedOf(a.id)?.on);
  const sections = [...(themes.length || wears ? [['themes', 'Themes']] : []), ...(pages.length ? [['pages', 'Product pages']] : []), ...(small.length ? [['widgets', 'Widgets']] : []), ...(connectors.length ? [['connectors', 'Connectors']] : []),
    ['mine', mine.length + myApps.length ? `My things (${mine.length + myApps.length})` : 'My things']];

  const body = {
    themes: () => (
      <div className="space-y-6">
        {best && (
          <section className="rounded-2xl overflow-hidden grid sm:grid-cols-[1fr_auto] gap-x-8 bg-[#061310] text-white">
            <div className="p-5 sm:p-8 self-center">
              <h2 className="text-[22px] sm:text-[28px] font-extrabold leading-tight text-balance">See your own page in a new look</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-white/80 max-w-md">Try any theme with your own photos and {best.fits.includes('hotel') ? 'rooms' : best.fits.includes('service') ? 'services' : 'products'}. Your customers see nothing until you say yes.</p>
              <button type="button" onClick={() => setTrying({ look: { id: best.id }, offer: true })} className={`${mainBtn} mt-5 !bg-white !text-gray-900`}><Play size={16} />Try {best.name}</button>
            </div>
            <div className="hidden sm:block w-[250px] lg:w-[290px] mr-8 pt-8 -mb-px"><ThemePreview config={config} look={plain(best.id)} height={470} className="rounded-t-[22px]" /></div>
          </section>
        )}
        {premium.length > 0 && (
          <section>
            {head('Premium themes', 'The top, the product page, the cart and the footer are all drawn for the theme. Pay once, keep it.')}
            <div className="grid sm:grid-cols-2 gap-4 sm:gap-6">
              {premium.map((t) => (
                <div key={t.id} className={`${cardBox} flex flex-col`}>
                  <div className="relative overflow-hidden px-4 pt-4 sm:px-6 sm:pt-6 border-b border-gray-100" style={{ background: `color-mix(in srgb, ${t.br} 16%, #ffffff)` }}>
                    <ThemePreview config={config} look={plain(t.id)} width={1280} height={800} className="w-[90%] rounded-t-xl shadow-[0_10px_30px_rgba(6,19,16,.16)]" />
                    <ThemePreview config={config} look={plain(t.id)} width={390} height={720} className="!absolute right-4 sm:right-6 bottom-0 w-[25%] rounded-t-[14px] shadow-[0_10px_30px_rgba(6,19,16,.28)] ring-[3px] ring-white" />
                  </div>
                  <div className="p-4 sm:p-5 flex items-start gap-4 flex-1">
                    <div className="min-w-0 flex-1">{Open({ name: t.name, to: 'item', id: t.id, children: <span className="text-[18px]">{t.name}</span> })}<p className="text-[13.5px] text-gray-500 leading-snug mt-0.5">{t.line}</p></div>
                    <p className="shrink-0 pt-0.5">{tag(t.id)}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        {more.length > 0 && <section>
          {head(premium.length ? 'More themes' : 'Themes for your page', 'Shown with your own photos. Pay once, keep it.')}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {more.map((t) => (
              <div key={t.id} className={`${cardBox} flex flex-col`}>
                <ThemePreview config={config} look={plain(t.id)} width={390} height={500} className="w-full border-b border-gray-100" />
                <div className="p-3 sm:p-4 flex flex-col gap-1 flex-1">{Open({ name: t.name, to: 'item', id: t.id })}<p className="text-[13px] text-gray-500 leading-snug">{t.suits}</p><p className="mt-auto pt-1.5">{tag(t.id)}</p></div>
              </div>
            ))}
          </div>
        </section>}
      </div>
    ),
    pages: () => (
      <section>
        {head('The page your products open on', wears ? `Shown with your own product, in ${wears.name}. Each one works with every theme.` : 'Shown with your own product, in your colours. Each one works with every theme.')}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
          {pages.map((a) => (
            <div key={a.id} className={`${cardBox} flex flex-col`}>
              <PagePreview id={a.id} config={config} worn={wears} height={690} className="w-full border-b border-gray-100" />
              <div className="p-3 sm:p-4 flex flex-col gap-1 flex-1">{Open({ name: a.name, to: 'app', id: a.id })}<p className="text-[13px] text-gray-500 leading-snug">{a.line}</p><p className="mt-auto pt-1.5">{appTag(a.id)}</p></div>
            </div>
          ))}
        </div>
      </section>
    ),
    widgets: () => (
      <section>
        {head('Small things for your page', 'Each one works with every theme. Pay once, keep it.')}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
          {small.map((a) => (
            <div key={a.id} className={`${cardBox} flex flex-col`}>
              {a.d ? <MadePicture app={a} own={savedOf(a.id)?.own} config={config} look={wears} className="aspect-[16/10] border-b border-gray-100" /> : <AppPicture id={a.id} config={config} color={themeColor} className="aspect-[16/10] border-b border-gray-100" />}
              <div className="p-3.5 sm:p-4 flex flex-col gap-1 flex-1">{Open({ name: a.name, to: 'app', id: a.id })}<p className="text-[13.5px] text-gray-500 leading-snug">{a.line}</p><p className="mt-auto pt-1.5">{appTag(a.id)}</p></div>
            </div>
          ))}
        </div>
      </section>
    ),
    connectors: () => (
      <section>
        {head('Connect your shop to other tools', 'They work behind your page. Pay once, keep it.')}
        <div className="grid lg:grid-cols-2 gap-3 sm:gap-4">
          {connectors.map((a) => (
            <div key={a.id} className={`${cardBox} p-4 flex gap-4`}><AppSign id={a.id} />
              <div className="min-w-0 flex-1">{Open({ name: a.name, to: 'app', id: a.id })}<p className="text-[13.5px] text-gray-500 leading-snug">{a.line}</p><p className="mt-2">{appTag(a.id)}</p></div></div>
          ))}
        </div>
      </section>
    ),
    app: () => {
      const app = appOf(view.id); const d = draftOf(view.id);
      return (
        <div className="space-y-5">
          {has(view.id) ? back('mine', 'My things') : back(app.page ? 'pages' : `${app.kind}s`, app.page ? 'All product pages' : app.kind === 'widget' ? 'All widgets' : 'All connectors')}
          <AppPage key={view.id} app={app} item={sold.get(view.id)} saved={savedOf(view.id)} out={store.out[view.id]} draft={d} touched={Boolean(drafts[view.id])} onDraft={(x) => setDraft(view.id, x)} config={config} look={wears} slug={slug} color={themeColor} btn={btn} wide={wide} busy={busy}
            onTry={() => tryApp(view.id, true)} onBuy={() => setSheet({ kind: 'pay', id: view.id })} onPut={() => work(view.id, d)} onOff={() => work(view.id, null)} onTest={test} onOffers={onOffers} />
        </div>
      );
    },
    item: () => {
      const t = all[view.id]; const s = sold.get(view.id); const main = act(view.id); const look = wearing(view.id) ? wears : plain(view.id);
      const stays = t.fits.includes('hotel') ? ['Your rooms, prices and photos', 'Bookings and the front desk', 'Your web address'] : t.fits.includes('service') ? ['Your services, prices and photos', 'Bookings, times and payments', 'Your web address'] : ['Your products, prices and photos', 'Orders, payments and checkout', 'Your web address'];
      return (
        <div className="space-y-5">
          {back('themes', 'All themes')}
          <div className="grid lg:grid-cols-[1fr_340px] gap-5 lg:gap-8 items-start">
            <div className={`${card} p-2 sm:p-4 !bg-gray-100`}>
              {wide ? (
                <div className="relative pb-10">
                  <ThemePreview config={config} look={look} width={1280} height={900} className="rounded-xl shadow-sm w-[90%]" />
                  <ThemePreview config={config} look={look} height={700} className="!absolute right-0 bottom-0 w-[27%] rounded-[18px] shadow-xl border-4 border-white" />
                </div>
              ) : <ThemePreview config={config} look={look} height={400} className="rounded-xl" />}
            </div>
            <div>
              <h2 className="text-[24px] font-extrabold text-gray-900">{t.name}</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600">{t.about}</p>
              {wearing(view.id) ? (
                <div className="mt-4 space-y-2.5">
                  <p className="inline-flex items-center gap-2 text-[15px] font-bold text-emerald-700"><CheckCircle2 size={19} />This is on your page now</p>
                  {!testing && <button type="button" onClick={() => go('edit')} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>}
                  {newer && newVersion}
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {has(view.id) ? <p className="text-[15px] font-bold text-gray-900">This theme is yours</p>
                    : <p className="text-[15px] text-gray-500"><b className="text-[26px] font-extrabold text-gray-900 tabular-nums mr-2">{rupees(s.price)}</b>GST included. Pay once, keep it.</p>}
                  <button type="button" onClick={() => setTrying({ look: { id: view.id }, offer: true })} className={`${lineBtn} w-full`}><Play size={16} />Try it on my page</button>
                  {main && <button type="button" disabled={busy} onClick={() => doAct(view.id)} className={`${mainBtn} w-full`} style={{ backgroundColor: btn }}>{busy && <Loader2 size={16} className="animate-spin" />}{main}</button>}
                  <p className="text-[13px] text-gray-500">Your customers see nothing until you say yes.</p>
                </div>
              )}
              <h3 className="mt-6 text-[15px] font-bold text-gray-900">What you get</h3>
              <ul className="mt-2 space-y-1.5">{[...t.gives, 'Phone and computer, both'].map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Check size={17} className="mt-0.5 shrink-0" style={{ color: btn }} />{g}</li>)}</ul>
              <h3 className="mt-5 text-[15px] font-bold text-gray-900">What stays the same</h3>
              <ul className="mt-2 space-y-1.5">{stays.map((g) => <li key={g} className="flex gap-2 text-[14px] text-gray-700"><Lock size={15} className="mt-0.5 shrink-0 text-gray-400" />{g}</li>)}</ul>
            </div>
          </div>
        </div>
      );
    },
    mine: () => (
      <div className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
        {wears && wide && <div className={`${card} p-2`}><ThemePreview config={config} look={wears} height={660} className="rounded-xl" /></div>}
        <div className={`space-y-4 ${wears && wide ? '' : 'lg:col-span-2'}`}>
          {(themes.length > 0 || wears) && (
            <section className={`${card} p-4 sm:p-5`}>
              <p className="text-[13px] text-gray-500">Your page wears</p>
              <h2 className="text-[20px] font-extrabold text-gray-900">{wears ? wears.name : 'The simple look'}</h2>
              <p className="text-[14px] text-gray-500 mt-0.5">{testing ? 'The PocketLink team is trying a new theme here.' : wears ? 'Your customers see this now.' : 'The look every PocketLink shop starts with.'}</p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {wears && !testing && <button type="button" onClick={() => go('edit')} className={mainBtn} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>}
                <button type="button" onClick={() => go('themes')} className={wears ? lineBtn : mainBtn} style={wears ? undefined : { backgroundColor: btn }}>{wears ? 'Other themes' : 'See the themes'}</button>
                {wears && <button type="button" disabled={busy} onClick={takeOff} className={lineBtn}>Use the simple look</button>}
              </div>
              {newer && <div className="mt-4 max-w-md">{newVersion}</div>}
            </section>
          )}
          {mine.length > 0 && (
            <section className={`${card} p-4 sm:p-5`}>
              <h2 className="text-[16px] font-extrabold text-gray-900">Themes I bought</h2>
              <ul className="mt-2 divide-y divide-gray-100">
                {mine.map((t) => { const s = sold.get(t.id); return (
                  <li key={t.id} className="py-3 flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl shrink-0 border border-black/10" style={{ background: `linear-gradient(135deg, ${t.br} 0 50%, ${t.ac} 50% 72%, ${t.bg} 72%)` }} />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[15px] font-bold text-gray-900">{t.name}</b>
                      <span className="block text-[13px] text-gray-500">{rupees(s.paid)}, paid on {dayOf(s.bought)}</span>
                    </span>
                    {wearing(t.id) ? tag(t.id) : <button type="button" disabled={busy} onClick={() => putOn(t.id)} className={lineBtn}>Use it</button>}
                  </li>
                ); })}
              </ul>
            </section>
          )}
          {myApps.length > 0 && (
            <section className={`${card} p-4 sm:p-5`}>
              <h2 className="text-[16px] font-extrabold text-gray-900">{myApps.some((a) => a.page) ? 'Product pages, widgets and connectors I bought' : 'Widgets and connectors I bought'}</h2>
              <ul className="mt-2 divide-y divide-gray-100">
                {myApps.map((a) => (
                  <li key={a.id} className="py-3 flex items-center gap-3">{a.d ? <MadeSign app={a} /> : <AppSign id={a.id} />}
                    <span className="min-w-0 flex-1"><b className="block text-[15px] font-bold text-gray-900">{a.name}</b><StateText state={stateFor(a.id)} className="text-[13px]" /></span>
                    <button type="button" onClick={() => go('app', a.id)} className={lineBtn} aria-label={`Open ${a.name}`}>{a.page ? 'Open' : savedOf(a.id) ? 'Change' : 'Set up'}</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {mine.length + myApps.length === 0
            ? <section className={`${card} p-4 sm:p-5`}><h2 className="text-[16px] font-extrabold text-gray-900">Things I bought</h2><p className="mt-1.5 text-[14px] text-gray-500">Nothing yet. What you buy stays here, and you can put it on or take it off any day.</p></section>
            : <p className="px-1 text-[13px] text-gray-500">The GST invoices are in Settings, under Billing.</p>}
        </div>
      </div>
    ),
    edit: () => (wears && !testing ? (
      <div className="space-y-4">
        {back('mine', 'My things')}
        <h2 className="text-[20px] font-extrabold text-gray-900 !mt-1">Words and photo of {wears.name}</h2>
        <EditLook key={JSON.stringify(store.look)} slug={slug} onOffers={onOffers} config={config} look={designed(store.look)} def={all[store.look.id]} wide={wide} btn={btn} themeColor={themeColor} busy={busy} onTry={(look) => setTrying({ look })} onCancel={() => go('mine')}
          onSave={(draft) => wear(draft, () => { go('mine'); setNotice({ tone: 'ok', see: true, text: 'Done. Your customers see it within two minutes.' }); })} />
      </div>
    ) : null),
  };
  const first = sections[0][0];
  const lost = !view.name || (['themes', 'pages', 'widgets', 'connectors', 'mine'].includes(view.name) ? !sections.some(([k]) => k === view.name) : view.name === 'edit' ? !wears || testing : !sold.has(view.id) || (view.name === 'app' ? ![...widgets, ...connectors].some(mineOrSold) : false));
  const now = lost ? first : view.name;
  const named = sheet && nameOf(sheet.id); const isApp = Boolean(sheet && appOf(sheet.id)); const isWidget = isApp && appOf(sheet.id).kind === 'widget'; const isOwnPage = isApp && Boolean(appOf(sheet.id).page);
  // What was tried on can go live at once; a connector still needs its number.
  const canGo = isWidget && help(sheet.id).ready(draftOf(sheet.id), config);
  const tried = trying?.look && designed(trying.look);
  const t = trying && (trying.look ? { id: trying.look.id, src: `/${slug}?${new URLSearchParams({ try: trying.look.id, ...(trying.look.title ? { title: trying.look.title } : {}), ...(trying.look.photo ? { photo: trying.look.photo } : {}), ...(trying.look.color === 'shop' ? { color: 'shop' } : {}) })}` } : { id: trying.app.id, src: help(trying.app.id).path(slug, config, trying.app.set) });

  return (
    <div ref={top} className="space-y-5 scroll-mt-24">
      {sections.some(([k]) => k === now) && (
        <div className="flex sm:inline-flex p-1 rounded-xl bg-gray-100 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="App store">
          {sections.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={now === k} ref={now === k ? inSight : undefined} onClick={() => go(k)} className={`flex-1 sm:flex-none whitespace-nowrap min-h-10 px-2.5 sm:px-4 rounded-lg text-[13px] sm:text-[14px] font-bold ${now === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>{label}</button>
          ))}
        </div>
      )}
      {notice && (
        <div role="status" className={`flex items-center gap-3 text-[14px] font-semibold px-4 py-3 rounded-xl border ${TONE[notice.tone]}`}>
          <span className="flex-1">{notice.text}</span>
          {notice.see && <a href={viewHref} target="_blank" rel="noopener noreferrer" className="shrink-0 underline underline-offset-2">See my page</a>}
          {notice.again && <button type="button" onClick={() => read().then((r) => { setNotice(null); take(r); if (!r.got?.length) setNotice({ tone: 'wait', text: 'Still waiting for Razorpay. Your money is safe; try again in a minute.', again: true }); })} className="shrink-0 underline underline-offset-2">Check again</button>}
        </div>
      )}
      {body[now]()}

      {trying && (
        <TryOn key={t.src} name={nameOf(t.id)} src={t.src} app={trying.app || null} look={tried?.d ? { d: tried.d, name: tried.name, own: 'own' in tried ? tried.own : store.look?.own } : null} wide={wide} btn={btn} onClose={closeTry}
          action={trying.offer ? act(t.id) : null} onAction={() => { closeTry(); if (view.id !== t.id) go(trying.app ? 'app' : 'item', t.id); doAct(t.id); }} />
      )}
      {sheet?.kind === 'pay' && (
        <Sheet title={`Buy ${named}`} busy={busy} onClose={closeSheet}>
          <p className="flex items-baseline justify-between gap-3 text-[16px] text-gray-900"><span>{fullName(sheet.id)}</span><b className="text-[22px] font-extrabold tabular-nums">{rupees(sold.get(sheet.id).price)}</b></p>
          <p className="text-[14px] text-gray-600 leading-relaxed">GST is inside this price. You pay once. It stays yours{isApp && !isOwnPage ? '.' : ', also if you change your theme.'}</p>
          <button type="button" disabled={busy} onClick={() => pay(sheet.id)} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Lock size={16} />}Pay {rupees(sold.get(sheet.id).price)}</button>
          <p className="text-[13px] text-gray-500 text-center">UPI or card, through Razorpay</p>
        </Sheet>
      )}
      {sheet?.kind === 'yours' && !isApp && (
        <Sheet title={`${named} is yours`} busy={busy} onClose={closeSheet}>
          <p className="text-[15px] text-gray-700 leading-relaxed">Your payment came through. Your page still looks as before. Do you want your customers to see {named} now?</p>
          <button type="button" disabled={busy} onClick={() => putOn(sheet.id)} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}>{busy && <Loader2 size={17} className="animate-spin" />}Put it on my page</button>
          <button type="button" disabled={busy} onClick={() => { setSheet(null); go('mine'); }} className={`${lineBtn} w-full`}>Later</button>
        </Sheet>
      )}
      {sheet?.kind === 'yours' && isApp && (
        <Sheet title={`${named} is yours`} busy={busy} onClose={closeSheet}>
          <p className="text-[15px] text-gray-700 leading-relaxed">Your payment came through. {isOwnPage ? 'Do you want your products to open on it now?' : canGo ? 'Do you want your customers to see it now?' : 'One more step: fill in a few things, then it can start.'}</p>
          {canGo && <button type="button" disabled={busy} onClick={() => work(sheet.id, draftOf(sheet.id))} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}>{busy && <Loader2 size={17} className="animate-spin" />}{isOwnPage ? 'Use it for my products' : 'Put it on my page'}</button>}
          <button type="button" disabled={busy} onClick={() => { setSheet(null); go('app', sheet.id); }} className={canGo ? `${lineBtn} w-full` : `${mainBtn} w-full min-h-12`} style={canGo ? undefined : { backgroundColor: btn }}>{isOwnPage ? 'Later' : canGo ? 'Check the words first' : 'Set it up'}</button>
        </Sheet>
      )}
      {sheet?.kind === 'done' && (
        <Sheet title={`${named} is on your page`} busy={busy} onClose={closeSheet}>
          <p className="text-[15px] text-gray-700 leading-relaxed">Your customers see it within two minutes.{pageNow && looks[sheet.id]?.pp ? ` Your products still open on ${pageNow.name}, in the colours of ${named}. To see the product page of ${named}, stop using ${pageNow.name} in My things.` : ''}</p>
          <button type="button" disabled={busy} onClick={() => { setSheet(null); go('edit'); }} className={`${mainBtn} w-full min-h-12`} style={{ backgroundColor: btn }}><Pencil size={16} />Change words and photo</button>
          <a href={viewHref} target="_blank" rel="noopener noreferrer" className={`${lineBtn} w-full`}><ExternalLink size={16} />See my page</a>
          <button type="button" disabled={busy} onClick={() => undo(sheet.before)} className="w-full min-h-11 inline-flex items-center justify-center gap-2 text-[14px] font-semibold text-gray-600 hover:text-gray-900"><Undo2 size={16} />Undo, bring the old look back</button>
        </Sheet>
      )}
    </div>
  );
}
