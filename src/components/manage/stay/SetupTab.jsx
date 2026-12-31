// Room types, numbers, prices and rules of a hotel, and what its page shows.
// Kept in config.stay; the database reads the same settings (stay_rules).
import { useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Plus, QrCode, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { GST, LOOKS, addDays, many, nightPrice, people, readRooms, roomsInUse, roomsText, setupProblem, stayFaq, stayRules, staySetUp } from '../../../utils/stay';
import { cleanServices, serviceProblem } from '../../../utils/resort';
import { compressImageFile } from '../../../utils/imageCompress';
import { isBase64Image, uploadSingleImage } from '../../../utils/imageStorage';
import { Btn, Card, Field, Pill, Problem, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { Questions } from '../booking/ShopLists';
import { num, useDesk } from './ctx';
import ServicesPart, { KindCard, WifiCard } from './ServicesPart';
import { DateIn, Note, Rs } from './pieces';

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const START = { on: true, types: [] };
const SAMPLES = ['Standard room', 'Deluxe AC room', 'Family room', 'Suite', 'Dormitory bed'];
const FACTS = [['Hot water', '6 to 11 am'], ['Parking', 'Free, inside'], ['Food', 'Vegetarian kitchen, 8 am to 10 pm'], ['Wi-Fi', 'In all rooms'], ['Power backup', 'Lights and fans run in a power cut'], ['Lift', 'To all floors'], ['Couples', 'Welcome with ID'], ['Pets', 'Please ask first']];
const IN = ['Any time', '8 am', '10 am', '11 am', '12 noon', '1 pm', '2 pm', '3 pm']; const OUT = ['8 am', '9 am', '10 am', '11 am', '12 noon', '1 pm'];

function Row({ t, d, children, side }) {
  return <div className="px-5 py-4 border-t border-gray-100 first:border-0"><div className="flex items-start gap-3"><div className="flex-1"><p className="text-[15.5px] font-bold">{t}</p>{d ? <p className="text-[14px] text-gray-700">{d}</p> : null}</div>{side}</div>{children ? <div className="mt-2.5 flex flex-wrap items-center gap-2">{children}</div> : null}</div>;
}
const Choose = ({ list, on, pick }) => list.map(([v, t]) => <Pill key={String(v)} on={on === v} onClick={() => pick(v)}>{t}</Pill>);
const Del = ({ label, onClick }) => <button type="button" aria-label={label} onClick={onClick} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>;

/** One kind of room: words, photos, prices and the room numbers. */
function TypeCard({ t, n, change, remove, slug, onBad }) {
  const [rooms, setRooms] = useState((t.rooms || []).join(', '));
  const [adding, setAdding] = useState(false);
  const [sure, setSure] = useState(false);
  const file = useRef(null);
  const photos = t.photos || []; const base = t.base || 2; const max = Math.max(base, t.max || base);
  async function addPhotos(files) {
    setAdding(true);
    const urls = [];
    for (const f of [...files].slice(0, 8 - photos.length)) {
      try {
        const url = await uploadSingleImage(await compressImageFile(f, { maxDim: 1400 }), slug, 'room');
        if (isBase64Image(url)) throw new Error('not stored');
        urls.push(url);
      } catch { onBad('A photo could not be added. Check your internet and try again.'); }
    }
    change((x) => ({ photos: [...(x.photos || []), ...urls] }));
    setAdding(false);
  }
  const pick = (label, v, lo, hi, set) => <div><label htmlFor={`${t.id}-${label}`} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">{label}</label><select id={`${t.id}-${label}`} className={inputCls} value={v} onChange={(e) => set(Number(e.target.value))}>{Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((k) => <option key={k} value={k}>{people(k)}</option>)}</select></div>;
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2"><h2 className="flex-1 text-[16.5px] font-extrabold">{t.name || `Room type ${n}`}</h2>{sure ? <><Btn size="sm" kind="red" onClick={remove}>Yes, remove</Btn><Btn size="sm" kind="plain" onClick={() => setSure(false)}>No</Btn></> : <Btn size="sm" kind="plain" onClick={() => setSure(true)}>Remove</Btn>}</div>
      <div className="mt-3 grid gap-3.5 lg:grid-cols-2">
        <Field id={`${t.id}-name`} label="Name" placeholder="Deluxe AC room" maxLength={60} value={t.name || ''} onChange={(e) => change({ name: e.target.value })} />
        <Field id={`${t.id}-rooms`} label="Room numbers" placeholder="101-106, 201" value={rooms} onChange={(e) => { setRooms(e.target.value); change({ rooms: readRooms(e.target.value) }); }} hint={(t.rooms || []).length ? `${many(t.rooms.length, 'room')}: ${t.rooms.slice(0, 14).join(', ')}${t.rooms.length > 14 ? '…' : ''}` : 'You can write 101-106 for six rooms.'} />
        <Field id={`${t.id}-about`} className="lg:col-span-2" area label="What is in the room" placeholder="Double bed. AC. TV. Attached bathroom with hot water." maxLength={200} value={t.about || ''} onChange={(e) => change({ about: e.target.value })} />
        <div className="grid grid-cols-2 gap-3"><Rs id={`${t.id}-price`} label="Sunday to Thursday" max={6} value={t.price || ''} onChange={(v) => change({ price: num(v) })} /><Rs id={`${t.id}-wknd`} label="Friday, Saturday" max={6} value={t.wknd || ''} placeholder={t.price ? String(t.price) : ''} onChange={(v) => change({ wknd: num(v) })} /></div>
        <div className="grid grid-cols-2 gap-3">{pick('Made for', base, 1, 12, (v) => change({ base: v, max: Math.max(v, max) }))}{pick('Most people', max, base, 20, (v) => change({ max: v }))}</div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {photos.map((u) => <span key={u} className="relative"><img src={u} alt="" className="w-[128px] h-[92px] rounded-xl object-cover" /><button type="button" aria-label="Remove this photo" onClick={() => change({ photos: photos.filter((x) => x !== u) })} className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-gray-900 text-white grid place-items-center"><X size={15} /></button></span>)}
        {photos.length < 8 ? <button type="button" disabled={adding} onClick={() => file.current?.click()} className="w-[128px] h-[92px] rounded-xl border border-dashed border-gray-400 grid place-items-center text-[13px] font-bold text-gray-700"><span className="text-center"><ImagePlus size={22} className="mx-auto mb-1" aria-hidden="true" />{adding ? 'Adding' : photos.length ? 'Add photos' : 'Photos of the room'}</span></button> : null}
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) addPhotos(l); }} />
      </div>
    </Card>
  );
}

export default function SetupTab() {
  const { config, onSaveWith, saveStatus, slug, go, board, say, pageUrl, stay, run, today, part: want } = useDesk();
  const first = config.stay || START;
  const [draft, setDraft] = useState(first);
  const [part, setPart] = useState(want === 'serv' ? 'serv' : 'rooms');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = busy || saveStatus === 'saving';
  const bar = saving || JSON.stringify(draft) !== JSON.stringify(first);
  const r = stayRules({ ...config, stay: draft }); const live = stayRules(config).on; const ready = staySetUp(config);
  const set = (p) => { setError(''); setDraft((d) => ({ ...d, ...p })); };
  const types = draft.types || []; const special = draft.special || []; const facts = draft.facts || []; const far = draft.far || [];
  const putType = (id, p) => { setError(''); setDraft((d) => ({ ...d, types: (d.types || []).map((x) => (x.id === id ? { ...x, ...(typeof p === 'function' ? p(x) : p) } : x)) })); };
  const put = (k, i, p) => set({ [k]: (draft[k] || []).map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const drop = (k, i) => set({ [k]: (draft[k] || []).filter((_, j) => j !== i) });
  const addType = (name = '') => set({ types: [...types, { id: newId(), name, about: '', photos: [], price: 0, wknd: 0, base: 2, max: 3, rooms: [] }] });
  const online = Boolean(config.payments?.razorpay); const day = today || new Date().toISOString().slice(0, 10);

  async function save() {
    const on = draft.on !== false; const m = on ? setupProblem(types) : '';
    if (m) { setError(m); setPart('rooms'); return; }
    const m2 = serviceProblem(draft);
    if (m2) { setError(m2); setPart('serv'); return; }
    const used = roomsInUse(board, types);
    if (used.length) { setError(`${roomsText(used)} ${used.length > 1 ? 'have' : 'has'} a guest or a booking. Change their room first, then take the number off.`); setPart('rooms'); return; }
    const badDay = special.find((x) => !x.from || !x.to || x.to < x.from);
    if (badDay) { setError(`Choose both days of ${badDay.name || 'the special days'}.`); setPart('rooms'); return; }
    const words = (l, ...k) => (l || []).filter((x) => k.every((y) => String(x[y] ?? '').trim() !== ''));
    const next = { ...draft, ...cleanServices(draft), on, types: types.map((t) => ({ ...t, name: t.name.trim(), base: t.base || 2, max: Math.max(t.base || 2, t.max || 2) })), facts: words(facts, 't', 'd'), far: words(far, 't', 'km').map((x) => ({ t: x.t, km: Number(x.km) || 0 })), ...(draft.faq ? { faq: words(draft.faq, 'q', 'a') } : {}) };
    setBusy(true); setError('');
    const ok = await onSaveWith({ stay: next });
    setBusy(false);
    if (!ok) return;
    setDraft(next);
    say(on && !live ? 'Your page takes room bookings now.' : 'Saved.');
    if (on && !live) go('desk');
  }
  const cards = async () => { const x = await run(() => stay.cards()); if (x) { say(x.made ? `${many(x.made, 'menu card')} made. Print them from here.` : 'Every room has its card.'); go('tables'); } };

  return (
    <div className={cx('space-y-5', bar && 'pb-20')}>
      <Card className="p-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex-1 min-w-[230px]"><p className="text-[16px] font-extrabold">{!ready ? 'Let guests book a room on your page' : draft.on === false ? (live ? 'Room bookings will be off' : 'Room bookings are off') : live ? 'Your page takes room bookings' : 'Room bookings will be on'}</p>
          <p className="text-[14px] text-gray-700 mt-0.5">{live ? 'Off: your page shows the food menu, as before. Bookings you have stay.' : ready ? 'Your rooms and prices are kept. Switch this on and tap Save, and guests can book a room on your page.' : 'Write your kinds of rooms, their numbers and prices, then tap Save. You get a front desk, a calendar and a guest register.'}</p></div>
        {live ? <Btn size="sm" kind="line" icon={ExternalLink} href={pageUrl}>See your page</Btn> : null}
        {ready ? <Switch on={draft.on !== false} label="Take room bookings" onClick={() => set({ on: draft.on === false })} /> : null}
      </Card>
      <div className="flex gap-2 overflow-x-auto scrollbar-hide" role="tablist">{[['rooms', 'Rooms and prices'], ['serv', 'Services'], ['rules', 'Rules'], ['page', 'Your page']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={part === k} onClick={() => setPart(k)} className={cx('shrink-0 min-h-[46px] px-4 rounded-xl text-[15px] font-bold', part === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-800')}>{t}</button>)}</div>

      {part === 'rooms' ? (
        <>
          <KindCard draft={draft} set={set} />
          {types.map((t, i) => <TypeCard key={t.id} t={t} n={i + 1} slug={slug} onBad={setError} change={(p) => putType(t.id, p)} remove={() => set({ types: types.filter((x) => x.id !== t.id) })} />)}
          <Card className="p-5">
            <p className="text-[15.5px] font-bold">{types.length ? 'Another kind of room' : 'What kinds of rooms do you have?'}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">{SAMPLES.filter((s) => !types.some((t) => t.name === s)).map((s) => <Btn key={s} size="sm" kind="line" icon={Plus} onClick={() => addType(s)}>{s}</Btn>)}<Btn size="sm" kind="line" icon={Plus} onClick={() => addType()}>Another name</Btn></div>
          </Card>
          <Card>
            <Row t="Extra bed" d="When more people come than the room is made for. For one night.">
              <div className="w-[170px]"><Rs id="su-bed" max={5} value={draft.bed || ''} placeholder="Free" onChange={(v) => set({ bed: num(v) })} /></div>
            </Row>
            <Row t="Breakfast" d="For one person, every morning.">
              <Choose list={[['no', 'We do not give'], ['free', 'Inside the price'], ['pay', 'Costs extra']]} on={draft.bf === undefined || draft.bf === null ? 'no' : draft.bf === 0 ? 'free' : 'pay'} pick={(v) => set({ bf: v === 'no' ? null : v === 'free' ? 0 : draft.bf || 100 })} />
              {draft.bf > 0 ? <div className="w-[150px]"><Rs id="su-bf" max={4} value={draft.bf} onChange={(v) => set({ bf: num(v) || 1 })} /></div> : null}
            </Row>
            <Row t="Pick up" d="Do you bring guests from the station or the ST stand?" side={<Switch on={Boolean(draft.pick)} label="Pick up" onClick={() => set({ pick: draft.pick ? null : { from: 'the station', price: 0 } })} />}>
              {draft.pick ? <><input aria-label="From where" placeholder="the station" maxLength={60} value={draft.pick.from} onChange={(e) => set({ pick: { ...draft.pick, from: e.target.value } })} className={cx(inputCls, '!w-[220px]')} /><div className="w-[150px]"><Rs id="su-pick" max={5} value={draft.pick.price || ''} placeholder="Free" onChange={(v) => set({ pick: { ...draft.pick, price: num(v) } })} /></div></> : null}
            </Row>
          </Card>
          <Card>
            <div className="px-5 pt-4"><h2 className="text-[16.5px] font-extrabold">Busy days and quiet days</h2><p className="text-[14px] text-gray-700 mt-0.5">All rooms cost more, or less, on these nights. For example Diwali, New Year or the rains.</p></div>
            {special.map((x, i) => (
              <div key={i} className="px-5 py-4 border-t border-gray-100 mt-3 first:border-0">
                <div className="flex items-end gap-2"><div className="flex-1"><Field id={`sp-n${i}`} label="Name" placeholder="New Year" maxLength={60} value={x.name || ''} onChange={(e) => put('special', i, { name: e.target.value })} /></div><Del label={`Remove ${x.name || 'these days'}`} onClick={() => drop('special', i)} /></div>
                <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3"><DateIn id={`sp-a${i}`} label="First night" value={x.from || ''} onChange={(e) => put('special', i, { from: e.target.value, ...(x.to && x.to >= e.target.value ? {} : { to: e.target.value }) })} /><DateIn id={`sp-z${i}`} label="Last night" min={x.from} value={x.to || ''} onChange={(e) => put('special', i, { to: e.target.value })} />
                  <div><label htmlFor={`sp-w${i}`} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">Price</label><select id={`sp-w${i}`} className={inputCls} value={x.pct < 0 ? 'less' : 'more'} onChange={(e) => put('special', i, { pct: Math.abs(x.pct || 0) * (e.target.value === 'less' ? -1 : 1) })}><option value="more">More</option><option value="less">Less</option></select></div>
                  <Field id={`sp-p${i}`} label="Percent" inputMode="numeric" value={Math.abs(x.pct || 0) || ''} onChange={(e) => put('special', i, { pct: Math.min(num(e.target.value), x.pct < 0 ? 90 : 500) * (x.pct < 0 ? -1 : 1) })} /></div>
                {r.types[0] && x.from && x.to && x.pct ? <p className="mt-2 text-[14px] text-gray-700">{r.types[0].name}: {formatINR(nightPrice({ ...r, special: [] }, r.types[0], x.from))} becomes {formatINR(nightPrice({ ...r, special: [{ from: x.from, to: x.to, pct: x.pct }] }, r.types[0], x.from))}.</p> : null}
              </div>
            ))}
            <div className="px-5 pb-4 pt-3"><Btn size="sm" kind="line" icon={Plus} onClick={() => set({ special: [...special, { name: '', from: addDays(day, 7), to: addDays(day, 8), pct: 20 }] })}>Add days</Btn></div>
          </Card>
        </>
      ) : part === 'serv' ? <ServicesPart draft={draft} set={set} onBad={setError} /> : part === 'rules' ? (
        <>
          <Card>
            <Row t="Guests choose the room number" d="Yes: they see the keys and take one. No: they choose the kind of room, and the system gives them a free number." side={<Switch on={r.pickKey} label="Guests choose the room number" onClick={() => set({ pickKey: !r.pickKey })} />} />
            <Row t="Paid while booking" d="The first part keeps the room."><Choose list={[[0, 'Nothing'], [10, '10%'], [20, '20%'], [30, '30%'], [50, '50%'], [100, 'All']]} on={r.adv} pick={(v) => set({ adv: v })} />
              {online || !r.adv ? null : <div className="w-full"><Note>Your Razorpay is not connected, so rooms are kept without payment. Guests can send the first part to your UPI, and you tap It came. <button type="button" onClick={() => go('settings')} className="font-bold text-[var(--tx)] underline underline-offset-2">Connect Razorpay in Settings</button></Note></div>}</Row>
            {online && r.adv > 0 ? <Row t="Also let them pay at the hotel" d="Off: a room is kept only after the first part is paid." side={<Switch on={r.atHotel} label="Also let them pay at the hotel" onClick={() => set({ atHotel: !r.atHotel })} />} /> : null}
            <Row t="Free to cancel until" d="After that the first part stays with you."><Choose list={[[0, 'They come'], [1, '1 day before'], [2, '2 days before'], [3, '3 days before'], [7, '7 days before'], ...([0, 1, 2, 3, 7].includes(r.cancel) ? [] : [[r.cancel, `${r.cancel} days before`]])]} on={r.cancel} pick={(v) => set({ cancel: v })} /></Row>
          </Card>
          <Card>
            <Row t="When do guests leave?" d="Many lodges count 24 hours from the time a guest comes."><Choose list={[[false, 'At a fixed time'], [true, '24 hours after they come']]} on={r.out24} pick={(v) => set({ out24: v })} /></Row>
            {r.out24 ? null : <Row t="Times"><span className="text-[15px]">Come after</span><select aria-label="Come after" value={r.inAt} onChange={(e) => set({ inAt: e.target.value })} className={cx(inputCls, '!w-[130px]')}>{[...new Set([...IN.slice(1), r.inAt])].map((x) => <option key={x}>{x}</option>)}</select><span className="text-[15px]">and leave before</span><select aria-label="Leave before" value={r.outAt} onChange={(e) => set({ outAt: e.target.value })} className={cx(inputCls, '!w-[130px]')}>{[...new Set([...OUT, r.outAt])].map((x) => <option key={x}>{x}</option>)}</select></Row>}
            <Row t="Bookings open for the next"><Choose list={[[30, '30 days'], [60, '60 days'], [150, '5 months'], [365, '1 year'], ...([30, 60, 150, 365].includes(r.ahead) ? [] : [[r.ahead, `${r.ahead} days`]])]} on={r.ahead} pick={(v) => set({ ahead: v })} /></Row>
            <Row t="GST inside your prices" d="Shown on the bill. Rooms up to ₹7,500 a night are 5%, above that 18%. Ask your accountant if you are not sure."><Choose list={GST.filter((g) => g !== 12 || r.gst === 12).map((g) => [g, g ? `${g}%` : 'No GST'])} on={r.gst} pick={(v) => set({ gst: v })} />{r.gst && !config.gst ? <p className="w-full text-[14px] text-amber-800">Your GST number is missing. <button type="button" onClick={() => go('setup')} className="font-bold underline underline-offset-2">Write it in Shop setup</button></p> : null}</Row>
          </Card>
        </>
      ) : (
        <>
          <Card>
            <Row t="Colours of your page"><div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 w-full">{Object.entries(LOOKS).map(([k, l]) => <button key={k} type="button" aria-pressed={(draft.look || 'peacock') === k} onClick={() => set({ look: k })} className={cx('rounded-xl border-2 p-2 text-left', (draft.look || 'peacock') === k ? 'border-gray-900' : 'border-gray-200')}><span className="h-12 rounded-lg flex items-end justify-end p-2" style={{ background: l.board }}><i className="w-5 h-7 rounded" style={{ background: l.fob }} /></span><span className="block mt-1.5 px-1 text-[13.5px] font-bold">{l.name}</span></button>)}</div></Row>
            <Row t="Big photo, name and one line about you" d="They come from Settings, as before."><Btn size="sm" kind="line" onClick={() => go('settings')}>Open Settings</Btn></Row>
            {draft.kind === 'lodge' ? null : <Row t="Show your food on the page" d="Five dishes and a button to the menu." side={<Switch on={draft.food !== false} label="Show your food on the page" onClick={() => set({ food: draft.food === false })} />} />}
          </Card>
          <Card>
            <div className="px-5 pt-4"><h2 className="text-[16.5px] font-extrabold">In the hotel</h2><p className="text-[14px] text-gray-700 mt-0.5">What guests ask on the phone before they book.</p></div>
            <ul className="px-5 pt-2">{facts.map((x, i) => <li key={i} className="py-2 flex gap-2 items-start border-t border-gray-100 first:border-0"><div className="flex-1 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"><input aria-label={`Name ${i + 1}`} placeholder="Parking" maxLength={40} value={x.t || ''} onChange={(e) => put('facts', i, { t: e.target.value })} className={cx(inputCls, 'font-bold')} /><input aria-label={`Words ${i + 1}`} placeholder="10 cars, free" maxLength={120} value={x.d || ''} onChange={(e) => put('facts', i, { d: e.target.value })} className={inputCls} /></div><Del label={`Remove ${x.t || 'this line'}`} onClick={() => drop('facts', i)} /></li>)}</ul>
            <div className="px-5 pb-4 pt-2 flex flex-wrap gap-2">{facts.length < 12 ? <>{FACTS.filter(([t]) => !facts.some((x) => x.t === t)).map(([t, d]) => <Btn key={t} size="sm" kind="line" icon={Plus} onClick={() => set({ facts: [...facts, { t, d }] })}>{t}</Btn>)}<Btn size="sm" kind="line" icon={Plus} onClick={() => set({ facts: [...facts, { t: '', d: '' }] })}>Something else</Btn></> : <p className="text-[14px] text-gray-700">12 lines is the most.</p>}</div>
          </Card>
          <Card>
            <div className="px-5 pt-4"><h2 className="text-[16.5px] font-extrabold">How far is it?</h2><p className="text-[14px] text-gray-700 mt-0.5">The station, the temple, the lake. In kilometres; 0.6 is 600 metres.</p></div>
            <ul className="px-5 pt-2">{far.map((x, i) => <li key={i} className="py-2 flex gap-2 items-center border-t border-gray-100 first:border-0"><input aria-label={`Place ${i + 1}`} placeholder="Railway station" maxLength={40} value={x.t || ''} onChange={(e) => put('far', i, { t: e.target.value })} className={cx(inputCls, 'flex-1')} /><span className="relative w-[112px] shrink-0"><input aria-label={`Kilometres to ${x.t || `place ${i + 1}`}`} inputMode="decimal" value={x.km ?? ''} onChange={(e) => put('far', i, { km: e.target.value.replace(/[^\d.]/g, '').slice(0, 6) })} className={cx(inputCls, 'pr-10')} /><span className="absolute right-3.5 top-[12px] text-[14px] text-gray-600">km</span></span><Del label={`Remove ${x.t || 'this place'}`} onClick={() => drop('far', i)} /></li>)}</ul>
            <div className="px-5 pb-4 pt-2">{far.length < 8 ? <Btn size="sm" kind="line" icon={Plus} onClick={() => set({ far: [...far, { t: '', km: '' }] })}>Add a place</Btn> : null}</div>
            <Row t="Your place on Google Maps" d="Open your hotel in Google Maps, tap Share, copy the link and paste it here. Empty: we search for your address."><input aria-label="Google Maps link" type="url" placeholder="https://maps.app.goo.gl/…" value={draft.map || ''} onChange={(e) => set({ map: e.target.value.trim().slice(0, 400) })} className={inputCls} />{draft.map && !/^https:\/\//.test(draft.map) ? <p className="text-[14px] text-red-700">The link must start with https://</p> : null}</Row>
          </Card>
          <Questions items={draft.faq || []} onChange={(v) => set({ faq: v.length ? v : undefined })} />
          {draft.faq?.length ? null : <p className="px-1 -mt-3 text-[14px] text-gray-700">Without your own questions your page answers these: {stayFaq({ stay: draft }, r).map((x) => x.q.replace(/\?$/, '')).join('; ')}.</p>}
          {live && draft.kind === 'lodge' ? <WifiCard /> : null}
          {live && draft.kind !== 'lodge' ? <Card><Row t="Food from the room" d="Every room can have a card with a QR code: guests scan it and order. Guests who booked on your page do not need it, their room page has the menu."><Btn size="sm" kind="line" icon={QrCode} onClick={cards}>Make a card for every room</Btn></Row><Row t="Wi-Fi name and password" d="A guest sees them on the room page after check-in. Write them in Kitchen and tables, Set up."><Btn size="sm" kind="line" onClick={() => go('tables')}>Open Kitchen and tables</Btn></Row></Card> : null}
        </>
      )}
      {error ? <Problem>{error}</Problem> : null}
      {bar ? (
        <div className="fixed inset-x-0 bottom-[74px] lg:left-64 lg:bottom-5 z-30 px-3 lg:px-8 pointer-events-none">
          <div role="status" className="pointer-events-auto mx-auto max-w-[760px] rounded-2xl bg-gray-900 text-white p-3 pl-5 flex items-center gap-3 shadow-xl">
            <span className="flex-1 text-[14.5px] leading-snug font-semibold">{saving ? 'Saving' : saveStatus === 'error' ? 'This could not be saved. Check your internet and try again.' : error || 'Not saved yet'}</span>
            <button type="button" disabled={saving} onClick={() => { setDraft(first); setError(''); }} className="min-h-[44px] px-3 text-[14.5px] font-bold text-white/85 disabled:opacity-50">Undo</button>
            <Btn busy={saving} onClick={save}>{saveStatus === 'error' ? 'Try again' : 'Save'}</Btn>
          </div>
        </div>
      ) : null}
    </div>
  );
}
