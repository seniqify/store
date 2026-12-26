// How customers start (home visit, at the shop, or ask for a price), and the rules
// of the calendar. Kept in config.booking; the database reads the same settings
// (svc_rules), with the same defaults (bookingRules). The ready lists have prices
// only the shop may see, so they are kept apart (svc_lists).
import { useRef, useState } from 'react';
import { FileText, Home, ImagePlus, Store, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { bookingParts, bookingRules, durText, teamsText, timeText } from '../../../utils/booking';
import { compressImageFile } from '../../../utils/imageCompress';
import { isBase64Image, uploadSingleImage } from '../../../utils/imageStorage';
import { Btn, Card, Pill, Problem, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';
import { Heading } from './pieces';
import { Parts, PriceList, Questions } from './ShopLists';

const WAYS = [
  ['visit', Home, 'We go to them', 'They choose a time and give the address. AC repair, cleaning, plumber, beauty at home.'],
  ['shop', Store, 'They come to us', 'They choose a time and a person. Salon, clinic, garage, classes.'],
  ['quote', FileText, 'They ask for a price', 'Date, your price, and an advance to lock it. Decorator, caterer, photographer, interiors.'],
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HALF = Array.from({ length: 48 }, (_, i) => i * 30);

function Row({ t, d, children }) {
  return <div className="px-5 py-4 border-t border-gray-100 first:border-0"><p className="text-[15.5px] font-bold">{t}</p>{d ? <p className="text-[14px] text-gray-700">{d}</p> : null}<div className="mt-2.5 flex flex-wrap items-center gap-2">{children}</div></div>;
}

const clean = (list) => (list || []).map((x) => ({ ...x, name: x.name.trim() })).filter((x) => x.name.length > 1);

export default function RulesTab() {
  const { config, onSaveWith, saveStatus, slug, go, board, book, say, shopName } = useBook();
  const [draft, setDraft] = useState(config.booking || {});
  const [lists, setLists] = useState({});             // { picks?, extras? }: only what was changed here
  const [busy, setBusy] = useState(false);
  const [area, setArea] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const file = useRef(null);
  const saved = JSON.stringify(config.booking || {});
  const saving = busy || saveStatus === 'saving';
  const newRules = JSON.stringify(draft) !== saved; const newLists = Object.keys(lists).length > 0;
  const bar = saving || newRules || newLists;
  const next = { ...config, booking: draft };
  const r = bookingRules(next); const parts = bookingParts(next); const quote = r.mode === 'quote';
  const picks = lists.picks || board?.picks || []; const extras = lists.extras || board?.extras || [];
  const set = (p) => setDraft((d) => ({ ...d, ...p }));
  const photos = draft.photos || [];
  const online = Boolean(config.payments?.razorpay);
  const time = (k, label, list) => <select aria-label={label} value={r[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} className={cx(inputCls, '!w-[134px] !px-3 font-bold')}>{[...new Set([...list, r[k]])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 1440 ? '12:00 midnight' : timeText(m)}</option>)}</select>;

  // The first time a shop asks to quote, a date is kept for longer and can be left only days before.
  const choose = (k) => set({ mode: k, ...(k === 'quote' && r.mode !== 'quote' ? { change: 72, ahead: 180 } : {}) });
  async function save() {
    setBusy(true); setError('');
    try {
      const faq = (draft.faq || []).map((x) => ({ q: String(x.q || '').trim(), a: String(x.a || '').trim() })).filter((x) => x.q && x.a);
      const booking = { ...draft, mode: r.mode, ...(draft.faq ? { faq } : {}) };
      if (newRules) { if (!await onSaveWith({ booking })) return; setDraft(booking); }
      if (newLists) { await book.lists(Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, clean(v)]))); setLists({}); }
      // Without a Team part the shop itself is the one who does the work.
      if (!parts.team && board && !board.team.length) await book.team('add', { name: shopName.slice(0, 40), job: '', phone: '', skills: null });
      say('Saved.');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function addPhotos(files) {
    setAdding(true); setError('');
    const urls = [];
    for (const f of [...files].slice(0, 12 - photos.length)) {
      try {
        const url = await uploadSingleImage(await compressImageFile(f, { maxDim: 1000 }), slug, 'work');
        if (isBase64Image(url)) throw new Error('not stored');
        urls.push(url);
      } catch { setError('A photo could not be added. Check your internet and try again.'); }
    }
    setDraft((d) => ({ ...d, photos: [...(d.photos || []), ...urls] }));
    setAdding(false);
  }

  return (
    <div className={cx('space-y-5', bar && 'pb-20')}>
      <div>
        <Heading title="How do customers start?" sub="This one choice changes your page and your dashboard." />
        <div className="mt-3.5 grid gap-3 lg:grid-cols-3">
          {WAYS.map(([k, Icon, t, d]) => (
            <button key={k} type="button" aria-pressed={r.mode === k} onClick={() => choose(k)} className={cx('text-left rounded-2xl p-4 border-2 bg-white flex lg:block gap-3.5', r.mode === k ? 'border-[var(--bt)] shadow-md' : 'border-gray-200')}>
              <span className={cx('w-11 h-11 rounded-xl grid place-items-center shrink-0', r.mode === k ? 'bg-[var(--bt)] text-white' : 'bg-gray-100 text-gray-800')}><Icon size={20} /></span>
              <span><b className="block lg:mt-3 text-[16px]">{t}</b><span className="block text-[14px] text-gray-700 mt-0.5">{d}</span></span>
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={!r.mode} onClick={() => set({ mode: '' })} className={cx('mt-3 w-full text-left rounded-2xl px-4 py-3 border-2 text-[14.5px]', r.mode ? 'border-transparent text-gray-700' : 'border-[var(--bt)] bg-white')}><b>{r.mode ? 'Do not take bookings' : 'Bookings are off.'}</b> {r.mode ? 'Requests come to you and on WhatsApp, as before.' : 'Requests come to you and on WhatsApp. Choose one of the three above to start.'}</button>
      </div>
      {r.mode ? (
        <>
          {quote ? (
            <Card>
              <Row t="What do you do?" d="Your page and dashboard use the right words.">{[['event', 'Events: decoration, food, photos'], ['work', 'Other work: interiors, painting, repairs']].map(([k, t]) => <Pill key={k} on={r.event === (k === 'event')} onClick={() => set({ kind: k })}>{t}</Pill>)}</Row>
              <Row t="Your price is good for" d="After this the customer has to ask again.">{[...new Set([3, 7, 15, 30, r.valid])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.valid === t} onClick={() => set({ valid: t })}>{t === 1 ? '1 day' : `${t} days`}</Pill>)}</Row>
              {r.event ? <div className="px-5 py-3.5 border-t border-gray-100 flex items-center gap-3"><div className="flex-1"><p className="text-[15.5px] font-bold">Ask how many guests</p><p className="text-[14px] text-gray-700">Turn off if the number does not change your price.</p></div><Switch on={draft.guests !== false} label="Ask how many guests" onClick={() => set({ guests: draft.guests === false })} /></div> : null}
              {online ? null : <Row t="Advance online" d="Customers lock the date by paying online. Without Razorpay they pay the advance to you by UPI or cash, and you tap Received."><Btn size="sm" kind="line" onClick={() => go('settings')}>Connect Razorpay in Settings</Btn></Row>}
            </Card>
          ) : null}
          <Card>
            <Row t="Working hours" d={quote ? 'Shown on your page.' : 'Customers book only inside these hours.'}>{time('open', 'Opens at', HALF.slice(0, 47))}<span className="text-[15px]">to</span>{time('close', 'Closes at', [...HALF.slice(1), 1440])}{r.open >= (draft.close ?? 1440) ? <span className="text-[14px] text-red-700">Closing must be after opening.</span> : null}</Row>
            <Row t="Weekly off">{DAYS.map((w, i) => <Pill key={w} on={r.off.includes(i)} onClick={() => set({ off: r.off.includes(i) ? r.off.filter((x) => x !== i) : [...r.off, i] })}>{w}</Pill>)}</Row>
            {quote ? null : <Row t="Free time between two jobs" d={r.mode === 'visit' ? 'For travel.' : 'For cleaning up.'}>{[...new Set([0, 15, 30, 60, r.gap])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.gap === t} onClick={() => set({ gap: t })}>{t ? durText(t) : 'None'}</Pill>)}</Row>}
          </Card>
          <Card>
            {quote ? null : <><div className="px-5 py-3.5 flex items-center gap-3"><div className="flex-1"><p className="text-[15.5px] font-bold">Confirm bookings by itself</p><p className="text-[14px] text-gray-700">Customers see only free times, so this is safe. Off: you tap Confirm on each one.</p></div><Switch on={r.auto} label="Confirm bookings by itself" onClick={() => set({ auto: !r.auto })} /></div>
            <Row t="Advance while booking" d="Stops people who book and do not come.">
              {[...new Set([0, 100, 200, 500, r.adv])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.adv === t} disabled={!online && t > 0} onClick={() => set({ adv: t })}>{t ? formatINR(t) : 'No advance'}</Pill>)}
              {online ? null : <p className="w-full text-[14px] text-gray-700">Needs your Razorpay. <button type="button" onClick={() => go('settings')} className="font-bold text-[var(--tx)] underline underline-offset-2">Connect it in Settings</button></p>}
            </Row></>}
            <Row t={quote ? 'Customers can cancel until' : 'Customers can change or cancel until'}>{[...new Set([...(quote ? [24, 48, 72] : [1, 3, 12, 24]), r.change])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.change === t} onClick={() => set({ change: t })}>{t === 0 ? 'The start' : t === 1 ? '1 hour before' : quote && t % 24 === 0 ? `${t / 24} ${t === 24 ? 'day' : 'days'} before` : `${t} hours before`}</Pill>)}</Row>
            <Row t={quote ? 'Customers can ask for a date in the next' : 'Bookings open for the next'}>{[...new Set([...(quote ? [90, 180, 365] : [7, 15, 30, 60]), r.ahead])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.ahead === t} onClick={() => set({ ahead: t })}>{quote && t >= 90 ? (t === 365 ? '1 year' : `${Math.round(t / 30)} months`) : `${t} days`}</Pill>)}</Row>
            {r.mode !== 'shop' ? (
              <Row t={quote ? 'Areas you work in' : 'Areas you visit'} d="Shown on your page.">
                {r.areas.map((a) => <span key={a} className="inline-flex items-center rounded-full bg-gray-100 pl-4 text-[14.5px] font-bold">{a}<button type="button" aria-label={`Remove ${a}`} onClick={() => set({ areas: r.areas.filter((x) => x !== a) })} className="w-11 h-11 grid place-items-center text-gray-600"><X size={15} /></button></span>)}
                <form onSubmit={(e) => { e.preventDefault(); const a = area.trim(); if (a && !r.areas.includes(a)) set({ areas: [...r.areas, a] }); setArea(''); }} className="flex gap-2"><input aria-label="Add an area" placeholder="Add an area" maxLength={40} value={area} onChange={(e) => setArea(e.target.value)} className={cx(inputCls, '!w-[160px]')} /><button className="min-h-[46px] px-4 rounded-xl bg-[var(--tint)] text-[var(--tx)] font-bold">Add</button></form>
              </Row>
            ) : config.address ? null : <Row t="Your address is missing" d="Customers need it to come to you."><Btn size="sm" kind="line" onClick={() => go('settings')}>Add it in Settings</Btn></Row>}
          </Card>
          <Card>
            <Row t="Photos of your work" d="Shown on your page, up to 12.">
              {photos.map((u) => <span key={u} className="relative"><img src={u} alt="" className="w-[92px] h-[112px] rounded-xl object-cover" /><button type="button" aria-label="Remove this photo" onClick={() => set({ photos: photos.filter((x) => x !== u) })} className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-gray-900 text-white grid place-items-center"><X size={15} /></button></span>)}
              {photos.length < 12 ? <button type="button" disabled={adding} onClick={() => file.current?.click()} className="w-[92px] h-[112px] rounded-xl border border-dashed border-gray-400 grid place-items-center text-[13px] font-bold text-gray-700"><span className="text-center"><ImagePlus size={22} className="mx-auto mb-1" />{adding ? 'Adding' : 'Add'}</span></button> : null}
              <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) addPhotos(l); }} />
            </Row>
          </Card>
          {board && parts.quotes ? <PriceList id="pick" title="Your ready list" asks sample={r.event ? 'Balloon arch' : 'Painting, one room'} hint={`What goes into a price, with your usual rate. Add it to a quote with one tap. Customers see the names, never the rates.`} items={picks} onChange={(v) => setLists((x) => ({ ...x, picks: v }))} /> : null}
          {board ? <PriceList id="more" title="Extra work, ready" sample={r.event ? 'Extra lights' : r.mode === 'shop' ? 'Hair spa' : 'Gas top-up'} hint="What often comes up during the work. You or your worker tap it, and the customer says yes or no." items={extras} onChange={(v) => setLists((x) => ({ ...x, extras: v }))} /> : null}
          <Questions items={draft.faq || []} onChange={(v) => set({ faq: v })} />
          {board ? <Parts onChange={(k, on) => set({ parts: { ...(draft.parts || {}), [k]: on } })} list={[
            ['calendar', 'Calendar', parts.calendar],
            ['team', 'Team', parts.team, board.team.length > 1 ? `You have ${teamsText(board.team)}, so it stays on.` : ''],
            ['quotes', 'Quotes', parts.quotes, quote ? 'You work with quotes, so it stays on.' : ''],
            ['back', 'Call customers back', parts.back]]} /> : null}
        </>
      ) : null}
      {error ? <Problem>{error}</Problem> : null}
      {/* Pinned to the screen: the page is long, and the choice is often far from its end. */}
      {bar ? (
        <div className="fixed inset-x-0 bottom-[74px] lg:left-64 lg:bottom-5 z-30 px-3 lg:px-8 pointer-events-none">
          <div role="status" className="pointer-events-auto mx-auto max-w-[760px] rounded-2xl bg-gray-900 text-white p-3 pl-5 flex items-center gap-3 shadow-xl">
            <span className="flex-1 text-[14.5px] leading-snug font-semibold">{saving ? 'Saving' : saveStatus === 'error' ? 'This could not be saved. Check your internet and try again.' : 'Not saved yet'}</span>
            <button type="button" disabled={saving} onClick={() => { setDraft(config.booking || {}); setLists({}); }} className="min-h-[44px] px-3 text-[14.5px] font-bold text-white/85 disabled:opacity-50">Undo</button>
            <Btn busy={saving} disabled={Boolean(r.mode) && draft.close !== undefined && r.open >= draft.close} onClick={save}>{saveStatus === 'error' ? 'Try again' : 'Save'}</Btn>
          </div>
        </div>
      ) : r.mode && board && !board.team.length ? <Card className="p-5 flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[200px] text-[15px] font-bold">Next: who does the work?</p><Btn onClick={() => go('team')}>{quote ? 'Add a team' : 'Add a person'}</Btn></Card> : null}
    </div>
  );
}
