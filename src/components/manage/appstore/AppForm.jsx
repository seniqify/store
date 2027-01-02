import { useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import { ARTS, FESTIVALS, SIZE_TABLES, dayWords, indiaDay, nextFestivals } from '../../../apps/apps.mjs';
import { couponsNow, readId, shopPhotos, sizeTable } from '../../../apps/start.mjs';
import { compressImageFile } from '../../../utils/imageCompress';
import { uploadProductImage } from '../../../utils/imageStorage';
import { describeCoupon } from '../../../utils/offers';
import { GO_NAMES } from '../../../looks/design.mjs';
import { box, card, chosen, lineBtn } from './kit';

/**
 * The settings of one widget or connector. `set` is what will be saved; `put(change)`
 * changes it. Nothing is saved here. Every form is the owner's own words: what it
 * starts with comes from src/apps/start.mjs.
 */
const HOLIDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const time = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutes = (v) => { const [h, m] = String(v).split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0; };

function Field({ label, note, children }) {
  const id = useId();
  return <div><label htmlFor={id} className="block text-[14px] font-bold text-gray-900 mb-1.5">{label}</label>{children(id)}{note && <p className="mt-1.5 text-[13px] text-gray-500">{note}</p>}</div>;
}
export const Words = ({ label, note, value, onChange, max, rows = 0, ...rest }) => (
  <Field label={label} note={note}>{(id) => (rows
    ? <textarea id={id} rows={rows} maxLength={max} value={value || ''} onChange={(e) => onChange(e.target.value)} className={`${box} py-3 leading-relaxed`} {...rest} />
    : <input id={id} maxLength={max} value={value || ''} onChange={(e) => onChange(e.target.value)} className={box} {...rest} />)}</Field>
);
export const Choose = ({ label, note, value, onChange, options }) => (
  <Field label={label} note={note}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={box}>{options.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
);
const days = (list) => list.map((n) => [n, n === 0 ? 'The same day' : n === 1 ? '1 day' : `${n} days`]);
const AGAIN = [[1, 'Every day'], [3, 'After 3 days'], [7, 'After a week'], [14, 'After 2 weeks'], [30, 'After a month'], [60, 'After 2 months']];

export const Part = ({ title, children, onRemove, name }) => (
  <section className={`${card} p-4 sm:p-5 space-y-4`}>
    {(title || onRemove) && <div className="flex items-center gap-3"><h3 className="flex-1 text-[15px] font-bold text-gray-900">{title}</h3>{onRemove && <button type="button" onClick={onRemove} aria-label={`Take out ${name || title}`} className="w-11 h-11 -my-2 -mr-2 grid place-items-center rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 size={18} /></button>}</div>}
    {children}
  </section>
);
const Add = ({ onClick, children }) => <button type="button" onClick={onClick} className={`${lineBtn} w-full sm:w-auto`}><Plus size={17} />{children}</button>;

/* ── a photo: one of the shop's own, or a new one ───────────────────────── */
export function Photo({ label, value, onChange, slug, config, color }) {
  const file = useRef(null); const [busy, setBusy] = useState(false); const [bad, setBad] = useState(''); const [open, setOpen] = useState(false);
  const mine = open ? shopPhotos(config).slice(0, 18) : [];
  const take = async (f) => {
    if (!f) return; setBusy(true); setBad('');
    try { onChange(await uploadProductImage(await compressImageFile(f, { maxDim: 1400 }), slug)); setOpen(false); } catch { setBad('This photo could not be added. Try again, or try another one.'); } finally { setBusy(false); }
  };
  return (
    <div>
      <p className="text-[14px] font-bold text-gray-900 mb-1.5">{label}</p>
      <div className="flex items-center gap-3">
        <span className="w-24 h-[72px] shrink-0 rounded-xl border border-gray-200 bg-gray-50 overflow-hidden grid place-items-center text-gray-300">{busy ? <Loader2 size={20} className="animate-spin" /> : value ? <img src={value} alt="" className="w-full h-full object-cover" /> : <ImagePlus size={22} />}</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => file.current.click()} className={`${lineBtn} px-4`}>{value ? 'New photo' : 'Add a photo'}</button>
          <button type="button" disabled={busy} aria-expanded={open} onClick={() => setOpen((o) => !o)} className={`${lineBtn} px-4`}>From my shop</button>
        </div>
        <input ref={file} type="file" accept="image/*" className="hidden" aria-label={label} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {bad && <p role="alert" className="mt-2 text-[13px] font-semibold text-rose-700">{bad}</p>}
      {open && (mine.length ? <div className="mt-3 grid grid-cols-5 sm:grid-cols-9 gap-2">{mine.map((src) => <button key={src} type="button" aria-label="Use this photo" aria-pressed={src === value} onClick={() => { onChange(src); setOpen(false); }} className="aspect-square rounded-lg overflow-hidden border-2 border-gray-200" style={chosen(src === value, color)}><img src={src} alt="" loading="lazy" className="w-full h-full object-cover" /></button>)}</div>
        : <p className="mt-2 text-[13px] text-gray-500">There are no photos in your shop yet.</p>)}
    </div>
  );
}

// Which of the shop's coupons: a tick for each. They are shown to everybody, so the owner chooses.
const Coupons = ({ all, on, most, color, onChange }) => <div className="grid sm:grid-cols-2 gap-2.5">{all.map((c) => { const yes = on.includes(c.code); return <button key={c.code} type="button" aria-pressed={yes} disabled={!yes && on.length >= most} onClick={() => onChange(yes ? on.filter((x) => x !== c.code) : [...on, c.code])} className="text-left px-4 py-3 rounded-xl border-2 border-gray-200 disabled:opacity-50" style={chosen(yes, color)}><b className="block text-[15px] text-gray-900">{c.code}</b><span className="text-[13px] text-gray-500">{describeCoupon(c).replace(/ · /g, ', ')}</span></button>; })}</div>;
// Where a tap goes: the first six categories by their own names.
const goesIn = (config) => { const cats = (config.categories || []).filter((c) => c?.id !== 'all' && c?.label); return GO_NAMES.filter(([k]) => !/^c\d$/.test(k) || cats[k.slice(1) - 1]).map(([k, t]) => [k, /^c\d$/.test(k) ? `To ${cats[k.slice(1) - 1].label}` : t]); };

/* ── the forms ──────────────────────────────────────────────────────────── */
const NoCoupon = ({ onOffers, children }) => (
  <div className="rounded-xl bg-amber-50 border border-amber-100 px-4 py-3 text-[14px] text-amber-900"><p>{children}</p>{onOffers && <button type="button" onClick={onOffers} className="mt-2 font-bold underline underline-offset-2">Go to Offers</button>}</div>
);

const FORM = {
  'offer-card': ({ set, put, config, onOffers }) => {
    const all = couponsNow(config);
    return (
      <Part>
        <Words label="The big line" value={set.title} max={60} onChange={(title) => put({ title })} />
        <Words label="Under it" value={set.text} max={160} rows={2} onChange={(text) => put({ text })} />
        <Choose label="Coupon" value={all.some((c) => c.code === set.code) ? set.code : ''} onChange={(code) => put({ code })} options={[['', 'No coupon, only the words'], ...all.map((c) => [c.code, `${c.code}, ${describeCoupon(c).replace(/ · /g, ', ')}`])]} />
        {!all.length && <NoCoupon onOffers={onOffers}>You have no coupon that works today. You can make one in Offers.</NoCoupon>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Choose label="It opens" value={set.wait} onChange={(v) => put({ wait: Number(v) })} options={[[3, 'After 3 seconds'], [6, 'After 6 seconds'], [12, 'After 12 seconds'], [30, 'After half a minute']]} />
          <Choose label="The same person sees it again" value={set.again} onChange={(v) => put({ again: Number(v) })} options={AGAIN} />
        </div>
        <Words label="Words on the button" value={set.button} max={24} placeholder="See the products" onChange={(button) => put({ button })} />
      </Part>
    );
  },
  scratch: ({ set, put, config, color, onOffers }) => {
    const all = couponsNow(config); const on = (set.codes || []).filter((x) => all.some((c) => c.code === x));
    return (
      <Part>
        <Words label="Name of the card" value={set.title} max={50} onChange={(title) => put({ title })} />
        <div>
          <p className="text-[14px] font-bold text-gray-900">Coupons inside</p><p className="text-[13px] text-gray-500 mb-2.5">Choose one, two or three. Each person gets one of them.</p>
          {all.length ? <Coupons all={all} on={on} most={3} color={color} onChange={(codes) => put({ codes })} />
            : <NoCoupon onOffers={onOffers}>The card hides one of your coupons, and you have none that works today. Make a coupon first.</NoCoupon>}
        </div>
        <Choose label="A new card for the same person" value={set.again} onChange={(v) => put({ again: Number(v) })} options={AGAIN} />
      </Part>
    );
  },
  arrival: ({ set, put, color }) => (
    <Part>
      <Words label="PIN code you send from" value={set.pin} max={6} inputMode="numeric" placeholder="411001" onChange={(v) => put({ pin: v.replace(/\D/g, '') })} />
      <div className="grid sm:grid-cols-3 gap-4">
        <Choose label="In your city" value={set.city} onChange={(v) => put({ city: Number(v) })} options={days([0, 1, 2, 3, 4, 5])} />
        <Choose label="In your state" value={set.state} onChange={(v) => put({ state: Number(v) })} options={days([1, 2, 3, 4, 5, 6, 7, 8])} />
        <Choose label="The rest of India" value={set.rest} onChange={(v) => put({ rest: Number(v) })} options={days([2, 3, 4, 5, 6, 7, 8, 10, 12, 15])} />
      </div>
      <Choose label="Orders until this time leave the same day" value={set.cut} onChange={(v) => put({ cut: Number(v) })} options={[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map((h) => [h, `${h > 12 ? h - 12 : h}:00 ${h < 12 ? 'am' : 'pm'}`])} />
      <div><p className="text-[14px] font-bold text-gray-900 mb-2">Days you do not send</p><div className="flex flex-wrap gap-2">{HOLIDAYS.map((d, i) => { const yes = (set.off || []).includes(i); return <button key={d} type="button" aria-pressed={yes} disabled={!yes && set.off?.length >= 6} onClick={() => put({ off: yes ? set.off.filter((x) => x !== i) : [...(set.off || []), i] })} className="min-h-11 min-w-14 px-3 rounded-xl border-2 border-gray-200 text-[14px] font-semibold text-gray-900 disabled:opacity-50" style={chosen(yes, color)}>{d}</button>; })}</div></div>
      <p className="text-[13px] text-gray-500">Write days you can keep. It is a promise to your customer.</p>
    </Part>
  ),
  sizes: ({ set, put, config, color }) => {
    const all = set.tables || []; const cats = (config.categories || []).filter((c) => c?.id !== 'all' && c?.label);
    const edit = (i, change) => put({ tables: all.map((t, k) => (k === i ? { ...t, ...change } : t)) });
    return (
      <>
        {all.map((t, i) => (
          <Part key={i} title={t.title || 'Size table'} onRemove={() => put({ tables: all.filter((_, k) => k !== i) })}>
            <Words label="Name" value={t.title} max={50} onChange={(title) => edit(i, { title })} />
            {cats.length > 0 && <div><p className="text-[14px] font-bold text-gray-900 mb-2">Show it on</p><div className="flex flex-wrap gap-2">{[['', 'All products'], ...cats.map((c) => [String(c.id), c.label])].map(([id, label]) => { const yes = id ? t.cats.includes(id) : !t.cats.length; return <button key={id} type="button" aria-pressed={yes} onClick={() => edit(i, { cats: !id ? [] : yes ? t.cats.filter((x) => x !== id) : [...t.cats, id] })} className="min-h-10 px-3.5 rounded-xl border-2 border-gray-200 text-[13.5px] font-semibold text-gray-900" style={chosen(yes, color)}>{label}</button>; })}</div></div>}
            <div className="overflow-x-auto -mx-1 px-1"><table className="w-full border-separate border-spacing-1.5 -m-1.5 text-[14px]">
              <thead><tr>{t.head.map((h, k) => <th key={k} className="p-0 min-w-[92px]"><input aria-label={`Heading ${k + 1}`} value={h} maxLength={24} onChange={(e) => edit(i, { head: t.head.map((x, n) => (n === k ? e.target.value : x)) })} className="w-full h-10 px-2 rounded-lg bg-gray-100 font-semibold text-[13px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-300" /></th>)}<th className="w-9" /></tr></thead>
              <tbody>{t.rows.map((r, n) => <tr key={n}>{t.head.map((h, k) => <td key={k} className="p-0"><input aria-label={`${h}, line ${n + 1}`} value={r[k] || ''} maxLength={20} onChange={(e) => edit(i, { rows: t.rows.map((x, m) => (m === n ? t.head.map((_, q) => (q === k ? e.target.value : x[q] || '')) : x)) })} className="w-full h-10 px-2 rounded-lg border border-gray-200 text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-300" /></td>)}<td className="p-0"><button type="button" aria-label={`Take out line ${n + 1}`} onClick={() => edit(i, { rows: t.rows.filter((_, m) => m !== n) })} className="w-9 h-10 grid place-items-center text-gray-400 hover:text-rose-600"><X size={16} /></button></td></tr>)}</tbody>
            </table></div>
            {t.rows.length < 16 && <button type="button" onClick={() => edit(i, { rows: [...t.rows, t.head.map(() => '')] })} className="inline-flex items-center gap-1.5 min-h-10 text-[14px] font-bold text-gray-700 hover:text-gray-900"><Plus size={16} />Add a line</button>}
            <Words label="A tip for measuring" value={t.note} max={160} onChange={(note) => edit(i, { note })} />
          </Part>
        ))}
        {all.length < 6 && <section className={`${card} p-4 sm:p-5`}><h3 className="text-[15px] font-bold text-gray-900">Add a ready table</h3><div className="mt-3 flex flex-wrap gap-2">{SIZE_TABLES.map((t) => <button key={t.key} type="button" onClick={() => put({ tables: [...all, sizeTable(t)] })} className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-xl border border-gray-200 text-[14px] font-semibold text-gray-900 hover:bg-gray-50"><Plus size={15} />{t.title}</button>)}</div></section>}
      </>
    );
  },
  festive: ({ set, put, color }) => {
    const today = indiaDay();
    return (
      <>
        <Part title="Which festival?">
          <div className="grid sm:grid-cols-2 gap-2.5">{nextFestivals(today).map(([name, from, to, art, say]) => { const yes = from ? set.from <= to && set.to >= from && set.art === art && set.to === to : FESTIVALS.every((f) => f[2] !== set.to) && set.art === art; return <button key={name} type="button" aria-pressed={yes} onClick={() => put({ art, say, from: from && from > today ? from : today, to: to || set.to })} className="text-left px-4 py-2.5 rounded-xl border-2 border-gray-200" style={chosen(yes, color)}><b className="block text-[14.5px] text-gray-900">{name}</b><span className="text-[13px] text-gray-500">{from ? `${dayWords(from, false)} to ${dayWords(to, false)}` : 'On the days you choose'}</span></button>; })}</div>
          <p className="text-[13px] text-gray-500">Dates differ a little from place to place. Change them below if yours are different.</p>
        </Part>
        <Part title="How it looks">
          <div className="flex flex-wrap gap-2">{ARTS.map(([k, label]) => <button key={k} type="button" aria-pressed={set.art === k} onClick={() => put({ art: k })} className="min-h-11 px-4 rounded-xl border-2 border-gray-200 text-[14px] font-semibold text-gray-900" style={chosen(set.art === k, color)}>{label}</button>)}</div>
          <Words label="Your greeting" value={set.say} max={70} onChange={(say) => put({ say })} />
          <div className="grid grid-cols-2 gap-4">
            <Words label="First day" type="date" value={set.from} onChange={(from) => put({ from })} />
            <Words label="Last day" type="date" value={set.to} min={set.from} onChange={(to) => put({ to })} />
          </div>
          {set.from && set.to && set.from > set.to && <p role="alert" className="text-[13px] font-semibold text-rose-700">The last day is before the first day.</p>}
        </Part>
      </>
    );
  },
  videos: ({ set, put }) => {
    const all = set.list || []; const edit = (i, change) => put({ list: all.map((x, k) => (k === i ? { ...x, ...change } : x)) });
    return (
      <>
        <Part><Words label="Heading" value={set.title} max={50} onChange={(title) => put({ title })} /></Part>
        {all.map((v, i) => <Part key={i} title={`Video ${i + 1}`} onRemove={all.length > 1 ? () => put({ list: all.filter((_, k) => k !== i) }) : null}>
          <Words label="YouTube link" value={v.u} max={200} inputMode="url" placeholder="https://youtu.be/…" onChange={(u) => edit(i, { u: u.trim() })} />
          <Words label="Words under it" value={v.t} max={70} placeholder="You can leave this empty" onChange={(t) => edit(i, { t })} />
        </Part>)}
        {all.length < 8 && <Add onClick={() => put({ list: [...all, { u: '', t: '' }] })}>Add a video</Add>}
      </>
    );
  },
  questions: ({ set, put }) => {
    const all = set.list || []; const edit = (i, change) => put({ list: all.map((x, k) => (k === i ? { ...x, ...change } : x)) });
    return (
      <>
        {all.map((x, i) => <Part key={i} title={`Question ${i + 1}`} onRemove={() => put({ list: all.filter((_, k) => k !== i) })}>
          <Words label="Question" value={x.q} max={120} onChange={(q) => edit(i, { q })} /><Words label="Answer" value={x.a} max={500} rows={2} onChange={(a) => edit(i, { a })} />
        </Part>)}
        {all.length < 12 && <Add onClick={() => put({ list: [...all, { q: '', a: '' }] })}>Add a question</Add>}
      </>
    );
  },
  'before-after': ({ set, put, slug, config, color }) => {
    const all = set.list || []; const edit = (i, change) => put({ list: all.map((x, k) => (k === i ? { ...x, ...change } : x)) });
    return (
      <>
        <Part><Words label="Heading" value={set.title} max={50} onChange={(title) => put({ title })} /></Part>
        {all.map((x, i) => <Part key={i} title={`Job ${i + 1}`} onRemove={all.length > 1 ? () => put({ list: all.filter((_, k) => k !== i) }) : null}>
          <div className="grid sm:grid-cols-2 gap-4"><Photo label="Before" value={x.a} onChange={(a) => edit(i, { a })} slug={slug} config={config} color={color} /><Photo label="After" value={x.b} onChange={(b) => edit(i, { b })} slug={slug} config={config} color={color} /></div>
          <Words label="What you did" value={x.t} max={80} placeholder="Kitchen cleaning in Kothrud, 2 hours" onChange={(t) => edit(i, { t })} />
        </Part>)}
        <p className="text-[13px] text-gray-500">Take both photos from the same spot. Then the slide looks best.</p>
        {all.length < 6 && <Add onClick={() => put({ list: [...all, { a: '', b: '', t: '' }] })}>Add a job</Add>}
      </>
    );
  },
  'day-plan': ({ set, put }) => {
    const all = set.list || []; const edit = (i, change) => put({ list: all.map((x, k) => (k === i ? { ...x, ...change } : x)) });
    return (
      <>
        <Part><Words label="Heading" value={set.title} max={50} onChange={(title) => put({ title })} /></Part>
        <Part title="The day">{all.map((x, i) => <div key={i} className="grid grid-cols-[116px_1fr_44px] sm:grid-cols-[124px_1fr_1.4fr_44px] gap-2 items-center">
          <input type="time" aria-label={`Time ${i + 1}`} value={time(x.m)} onChange={(e) => edit(i, { m: minutes(e.target.value) })} className={`${box} px-2.5`} />
          <input aria-label={`What ${i + 1}`} value={x.t} maxLength={50} placeholder="Breakfast" onChange={(e) => edit(i, { t: e.target.value })} className={box} />
          <input aria-label={`More about ${x.t || i + 1}`} value={x.d} maxLength={140} placeholder="A few words, or nothing" onChange={(e) => edit(i, { d: e.target.value })} className={`${box} max-sm:col-span-2 max-sm:row-start-2`} />
          <button type="button" aria-label={`Take out ${x.t || `line ${i + 1}`}`} onClick={() => put({ list: all.filter((_, k) => k !== i) })} className="w-11 h-11 grid place-items-center rounded-xl text-gray-400 hover:text-rose-600 max-sm:row-start-1 max-sm:col-start-3"><Trash2 size={18} /></button>
        </div>)}</Part>
        {all.length < 12 && <Add onClick={() => put({ list: [...all, { m: Math.min(1439, (all.at(-1)?.m ?? 420) + 60), t: '', d: '' }] })}>Add a moment</Add>}
      </>
    );
  },
  // The next three belong to a theme, not to a widget (Words and photo of the theme).
  slider: ({ set, put, slug, config, color }) => {
    const all = set.list || []; const edit = (i, change) => put({ list: all.map((x, k) => (k === i ? { ...x, ...change } : x)) });
    return (
      <>
        {all.map((x, i) => <Part key={i} title={`Photo ${i + 1}`} onRemove={() => put({ list: all.filter((_, k) => k !== i) })}>
          <Photo label="Photo" value={x.src} onChange={(src) => edit(i, { src })} slug={slug} config={config} color={color} />
          <Words label="Big words on it" value={x.t} max={60} placeholder="You can leave this empty" onChange={(t) => edit(i, { t })} /><Words label="Small words" value={x.s} max={120} placeholder="You can leave this empty" onChange={(s) => edit(i, { s })} />
          <Choose label="A tap goes" value={x.to || ''} onChange={(to) => edit(i, { to })} options={goesIn(config)} />
        </Part>)}
        <p className="text-[13px] text-gray-500">{all.length === 1 ? 'Add one more: it needs two photos or more.' : 'Wide photos look best. Keep words away from the edges.'}</p>
        {all.length < 8 && <Add onClick={() => put({ list: [...all, { src: '', t: '', s: '', to: '' }] })}>Add a photo</Add>}
      </>
    );
  },
  gallery: ({ set, put, slug, config, color }) => {
    const all = set.list || [];
    return (
      <Part>
        {all.map((src, i) => <div key={i} className="flex items-end gap-2"><div className="flex-1"><Photo label={`Photo ${i + 1}`} value={src} onChange={(v) => put({ list: all.map((x, k) => (k === i ? v : x)) })} slug={slug} config={config} color={color} /></div><button type="button" aria-label={`Take out photo ${i + 1}`} onClick={() => put({ list: all.filter((_, k) => k !== i) })} className="w-11 h-11 grid place-items-center rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 size={18} /></button></div>)}
        <p className="text-[13px] text-gray-500">Three photos or more: your shop, your work, happy customers who said yes.</p>
        {all.length < 12 && <Add onClick={() => put({ list: [...all, ''] })}>Add a photo</Add>}
      </Part>
    );
  },
  coupon: ({ set, put, config, color, onOffers }) => {
    const all = couponsNow(config); const on = (set.codes || []).filter((x) => all.some((c) => c.code === x));
    return (
      <Part>
        <p className="text-[13px] text-gray-500">Everybody who opens your shop sees these codes. Leave out a code you give only to some people.</p>
        {all.length ? <Coupons all={all} on={on} most={4} color={color} onChange={(codes) => put({ codes })} /> : <NoCoupon onOffers={onOffers}>You have no coupon that works today. You can make one in Offers.</NoCoupon>}
      </Part>
    );
  },
  story: ({ set, put, slug, config, color }) => (
    <Part>
      <Words label="Heading" value={set.title} max={60} onChange={(title) => put({ title })} />
      <Words label="Your story" value={set.text} max={900} rows={6} placeholder="Who started it, since when, and what you care about. Write as you would tell it to a customer." onChange={(text) => put({ text })} />
      <Photo label="Photo" value={set.photo} onChange={(photo) => put({ photo })} slug={slug} config={config} color={color} />
      <div className="grid grid-cols-2 gap-4"><Words label="Since (year)" value={set.since} max={4} inputMode="numeric" placeholder="2009" onChange={(v) => put({ since: v.replace(/\D/g, '') })} /><Words label="Name at the end" value={set.sign} max={50} onChange={(sign) => put({ sign })} /></div>
    </Part>
  ),
};

const PASTE = {
  'google-analytics': ['id', 'Measurement ID', 'G-AB12CD34EF', 'It starts with G-. You can also paste the whole code Google gives you.'],
  'google-ads': ['id', 'Conversion ID and label', 'AW-123456789/AbCdEfGhIjK', 'It starts with AW- and has a / in it. You can also paste the whole code Google gives you.'],
  clarity: ['id', 'Project ID', 'abcd1234ef', 'Ten small letters and numbers. You can also paste the whole code.'],
  'google-search': ['token', 'The line from Google', '<meta name="google-site-verification" …>', 'Paste the whole line, as Google shows it.'],
  'orders-sheet': ['url', 'Web app address', 'https://script.google.com/macros/s/…/exec', 'It ends with /exec. Only you can see this address.'],
  'orders-zapier': ['url', 'Webhook address', 'https://hooks.zapier.com/hooks/catch/…', 'From Zapier, Make, Pabbly Connect, n8n or Integrately. Only you can see this address.'],
};

export default function AppForm({ id, set, put, slug, config, color, onOffers }) {
  const Form = FORM[id];
  if (Form) return <div className="space-y-4"><Form set={set} put={put} slug={slug} config={config} color={color} onOffers={onOffers} /></div>;
  const p = PASTE[id]; if (!p) return null;
  const [key, label, like, note] = p;
  const value = id === 'google-ads' && set.label && set.id && !String(set.id).includes('/') ? `${set.id}/${set.label}` : set[key];
  return <Part><Words label={label} note={note} value={value} placeholder={like} max={4000} spellCheck={false} autoComplete="off" onChange={(v) => put(id === 'google-ads' ? { id: readId(id, v), label: '' } : { [key]: readId(id, v) })} /></Part>;
}
