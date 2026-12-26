// How customers start (home visit, at the shop, or ask for a price as before), and
// the rules of the calendar. Kept in config.booking; the database reads the same
// settings (svc_rules), with the same defaults (bookingRules).
import { useRef, useState } from 'react';
import { Home, ImagePlus, MessageCircle, Store, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { bookingRules, durText, timeText } from '../../../utils/booking';
import { compressImageFile } from '../../../utils/imageCompress';
import { isBase64Image, uploadSingleImage } from '../../../utils/imageStorage';
import { Btn, Card, Pill, Problem, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';
import { Heading } from './pieces';

const WAYS = [
  ['visit', Home, 'We go to them', 'They choose a time and give the address. AC repair, cleaning, plumber, beauty at home.'],
  ['shop', Store, 'They come to us', 'They choose a time and a person. Salon, clinic, garage, classes.'],
  ['', MessageCircle, 'They ask for a price', 'No calendar. The request comes to you and on WhatsApp, as before.'],
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HALF = Array.from({ length: 48 }, (_, i) => i * 30);

function Row({ t, d, children }) {
  return <div className="px-5 py-4 border-t border-gray-100 first:border-0"><p className="text-[15.5px] font-bold">{t}</p>{d ? <p className="text-[14px] text-gray-700">{d}</p> : null}<div className="mt-2.5 flex flex-wrap items-center gap-2">{children}</div></div>;
}

export default function RulesTab() {
  const { config, onSaveWith, saveStatus, slug, go, board } = useBook();
  const [draft, setDraft] = useState(config.booking || {});
  const [area, setArea] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const file = useRef(null);
  const saved = JSON.stringify(config.booking || {});
  const saving = saveStatus === 'saving';
  const bar = saving || JSON.stringify(draft) !== saved;
  const r = bookingRules({ ...config, booking: draft });
  const set = (p) => setDraft((d) => ({ ...d, ...p }));
  const photos = draft.photos || [];
  const online = Boolean(config.payments?.razorpay);
  const time = (k, label, list) => <select aria-label={label} value={r[k]} onChange={(e) => set({ [k]: Number(e.target.value) })} className={cx(inputCls, '!w-[134px] !px-3 font-bold')}>{[...new Set([...list, r[k]])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 1440 ? '12:00 midnight' : timeText(m)}</option>)}</select>;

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
            <button key={k || 'ask'} type="button" aria-pressed={r.mode === k} onClick={() => set({ mode: k })} className={cx('text-left rounded-2xl p-4 border-2 bg-white flex lg:block gap-3.5', r.mode === k ? 'border-[var(--bt)] shadow-md' : 'border-gray-200')}>
              <span className={cx('w-11 h-11 rounded-xl grid place-items-center shrink-0', r.mode === k ? 'bg-[var(--bt)] text-white' : 'bg-gray-100 text-gray-800')}><Icon size={20} /></span>
              <span><b className="block lg:mt-3 text-[16px]">{t}</b><span className="block text-[14px] text-gray-700 mt-0.5">{d}</span></span>
            </button>
          ))}
        </div>
      </div>
      {r.mode ? (
        <>
          <Card>
            <Row t="Working hours" d="Customers book only inside these hours.">{time('open', 'Opens at', HALF.slice(0, 47))}<span className="text-[15px]">to</span>{time('close', 'Closes at', [...HALF.slice(1), 1440])}{r.open >= (draft.close ?? 1440) ? <span className="text-[14px] text-red-700">Closing must be after opening.</span> : null}</Row>
            <Row t="Weekly off">{DAYS.map((w, i) => <Pill key={w} on={r.off.includes(i)} onClick={() => set({ off: r.off.includes(i) ? r.off.filter((x) => x !== i) : [...r.off, i] })}>{w}</Pill>)}</Row>
            <Row t="Free time between two jobs" d={r.mode === 'visit' ? 'For travel.' : 'For cleaning up.'}>{[...new Set([0, 15, 30, 60, r.gap])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.gap === t} onClick={() => set({ gap: t })}>{t ? durText(t) : 'None'}</Pill>)}</Row>
          </Card>
          <Card>
            <div className="px-5 py-3.5 flex items-center gap-3"><div className="flex-1"><p className="text-[15.5px] font-bold">Confirm bookings by itself</p><p className="text-[14px] text-gray-700">Customers see only free times, so this is safe. Off: you tap Confirm on each one.</p></div><Switch on={r.auto} label="Confirm bookings by itself" onClick={() => set({ auto: !r.auto })} /></div>
            <Row t="Advance while booking" d="Stops people who book and do not come.">
              {[...new Set([0, 100, 200, 500, r.adv])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.adv === t} disabled={!online && t > 0} onClick={() => set({ adv: t })}>{t ? formatINR(t) : 'No advance'}</Pill>)}
              {online ? null : <p className="w-full text-[14px] text-gray-700">Needs your Razorpay. <button type="button" onClick={() => go('settings')} className="font-bold text-[var(--tx)] underline underline-offset-2">Connect it in Settings</button></p>}
            </Row>
            <Row t="Customers can change or cancel until">{[...new Set([1, 3, 12, 24, r.change])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.change === t} onClick={() => set({ change: t })}>{t === 0 ? 'The start' : t === 1 ? '1 hour before' : `${t} hours before`}</Pill>)}</Row>
            <Row t="Bookings open for the next">{[...new Set([7, 15, 30, 60, r.ahead])].sort((a, b) => a - b).map((t) => <Pill key={t} on={r.ahead === t} onClick={() => set({ ahead: t })}>{t} days</Pill>)}</Row>
            {r.mode === 'visit' ? (
              <Row t="Areas you visit" d="Shown on your page.">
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
              {error ? <div className="w-full"><Problem>{error}</Problem></div> : null}
            </Row>
          </Card>
        </>
      ) : null}
      {/* Pinned to the screen: the page is long, and the choice is often far from its end. */}
      {bar ? (
        <div className="fixed inset-x-0 bottom-[74px] lg:left-64 lg:bottom-5 z-30 px-3 lg:px-8 pointer-events-none">
          <div role="status" className="pointer-events-auto mx-auto max-w-[760px] rounded-2xl bg-gray-900 text-white p-3 pl-5 flex items-center gap-3 shadow-xl">
            <span className="flex-1 text-[14.5px] leading-snug font-semibold">{saving ? 'Saving' : saveStatus === 'error' ? 'This could not be saved. Check your internet and try again.' : 'Not saved yet'}</span>
            <button type="button" disabled={saving} onClick={() => setDraft(config.booking || {})} className="min-h-[44px] px-3 text-[14.5px] font-bold text-white/85 disabled:opacity-50">Undo</button>
            <Btn busy={saving} disabled={Boolean(r.mode) && draft.close !== undefined && r.open >= draft.close} onClick={() => onSaveWith({ booking: { ...draft, mode: r.mode } })}>{saveStatus === 'error' ? 'Try again' : 'Save'}</Btn>
          </div>
        </div>
      ) : r.mode && board && !board.team.length ? <Card className="p-5 flex flex-wrap items-center gap-3"><p className="flex-1 min-w-[200px] text-[15px] font-bold">Next: who does the work?</p><Btn onClick={() => go('team')}>Add a person</Btn></Card> : null}
    </div>
  );
}
