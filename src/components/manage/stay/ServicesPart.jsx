// Set-up: is it a lodge or a resort, and what guests can ask for and book:
// housekeeping, the spa, activities. Part of SetupTab; kept in config.stay.
import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { tmText } from '../../../utils/stay';
import { ACT_IDEAS, HOUSE_PAID, HOUSE_START, SPA_IDEAS, halfHours, serviceRules } from '../../../utils/resort';
import { compressImageFile } from '../../../utils/imageCompress';
import { isBase64Image, uploadSingleImage } from '../../../utils/imageStorage';
import { dineBoard, dineSettingsSave } from '../../../utils/dineService';
import { Btn, Card, Field, Pill, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { num, useDesk } from './ctx';
import { Note, Rs } from './pieces';

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const label = 'block text-[13.5px] font-bold text-gray-800 mb-1.5';
const Head = ({ t, d, side }) => <div className="px-5 pt-4 pb-1 flex items-start gap-3"><div className="flex-1"><h2 className="text-[16.5px] font-extrabold">{t}</h2><p className="text-[14px] text-gray-700 mt-0.5">{d}</p></div>{side}</div>;
const Time = ({ id, name, v, set, from = 0, to = 1410, none }) => <div><label htmlFor={id} className={label}>{name}</label><select id={id} className={inputCls} value={v} onChange={(e) => set(Number(e.target.value))}>{none ? <option value={0}>{none}</option> : null}{halfHours(from, to).map(([m, t]) => <option key={m} value={m}>{t}</option>)}</select></div>;

function Photo({ url, slug, set, onBad }) {
  const file = useRef(null); const [busy, setBusy] = useState(false);
  async function add(f) {
    setBusy(true);
    try { const u = await uploadSingleImage(await compressImageFile(f, { maxDim: 1200 }), slug, 'service'); if (isBase64Image(u)) throw new Error('not stored'); set(u); } catch { onBad('The photo could not be added. Check your internet and try again.'); }
    setBusy(false);
  }
  return (
    <span className="relative shrink-0">
      {url ? <><img src={url} alt="" className="w-[104px] h-[76px] rounded-xl object-cover" /><button type="button" aria-label="Remove this photo" onClick={() => set('')} className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-gray-900 text-white grid place-items-center"><X size={15} /></button></>
        : <button type="button" disabled={busy} onClick={() => file.current?.click()} className="w-[104px] h-[76px] rounded-xl border border-dashed border-gray-400 grid place-items-center text-[13px] font-bold text-gray-700"><span className="text-center"><ImagePlus size={20} className="mx-auto mb-0.5" aria-hidden="true" />{busy ? 'Adding' : 'Photo'}</span></button>}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add(f); }} />
    </span>
  );
}

/** One treatment or activity. */
function Item({ x, change, remove, onBad, act }) {
  const { slug } = useDesk();
  const [t, setT] = useState(360);
  const times = [...(x.times || [])].sort((a, b) => a - b);
  return (
    <li className="px-5 py-4 border-t border-gray-100">
      <div className="flex gap-3">
        <Photo url={x.photo} slug={slug} onBad={onBad} set={(photo) => change({ photo })} />
        <Field id={`${x.id}-t`} className="flex-1" label="Name" maxLength={60} value={x.t} onChange={(e) => change({ t: e.target.value })} />
        <button type="button" aria-label={`Remove ${x.t || 'this line'}`} onClick={remove} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>
      </div>
      <div className="mt-3 grid gap-3 grid-cols-2">
        <Rs id={`${x.id}-p`} label={act ? 'Price for one person' : 'Price'} max={6} value={x.price || ''} placeholder={act ? 'Free' : ''} onChange={(v) => change({ price: num(v) })} />
        {act ? <Field id={`${x.id}-n`} label="Seats each time" inputMode="numeric" value={x.seats || ''} onChange={(e) => change({ seats: Math.min(500, num(e.target.value)) })} />
          : <div><label htmlFor={`${x.id}-m`} className={label}>How long?</label><select id={`${x.id}-m`} className={inputCls} value={x.mins} onChange={(e) => change({ mins: Number(e.target.value) })}>{[30, 45, 60, 75, 90, 120, 150, 180].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></div>}
        <Field id={`${x.id}-a`} className="col-span-2" label="A few words (if you like)" maxLength={160} placeholder={act ? 'One hour on the lake. Life jackets for all.' : 'With warm sesame oil.'} value={x.about || ''} onChange={(e) => change({ about: e.target.value })} />
      </div>
      {act ? (
        <div className="mt-3">
          <p className={label}>When, every day</p>
          <div className="flex flex-wrap items-center gap-2">
            {times.map((m) => <span key={m} className="inline-flex items-center gap-1 rounded-full bg-[var(--tint)] text-[var(--tx)] pl-3.5 pr-1 min-h-[40px] text-[14px] font-bold">{tmText(m)}<button type="button" aria-label={`Remove ${tmText(m)}`} onClick={() => change({ times: times.filter((y) => y !== m) })} className="w-9 h-9 grid place-items-center"><X size={14} /></button></span>)}
            <select aria-label="Another time" className={cx(inputCls, '!w-[128px]')} value={t} onChange={(e) => setT(Number(e.target.value))}>{halfHours(300, 1410).map(([m, w]) => <option key={m} value={m}>{w}</option>)}</select>
            <Btn size="sm" kind="line" icon={Plus} disabled={times.includes(t) || times.length >= 24} onClick={() => { change({ times: [...times, t].sort((a, b) => a - b) }); setT(Math.min(1410, t + 60)); }}>Add this time</Btn>
          </div>
        </div>
      ) : null}
    </li>
  );
}
const Ideas = ({ list, more, add }) => <div className="px-5 py-4 border-t border-gray-100 flex flex-wrap gap-2">{list.map(([t, f]) => <Btn key={t} size="sm" kind="line" icon={Plus} onClick={f}>{t}</Btn>)}<Btn size="sm" kind="line" icon={Plus} onClick={add}>{more}</Btn></div>;

const KINDS = [['lodge', 'Lodge', 'Rooms, check-in, housekeeping and its paid services. No restaurant.'], ['resort', 'Resort, or a hotel with a restaurant', 'Rooms, food, spa and activities. Everything goes on one bill.']];
/** Lodge or resort: which parts of PocketLink the owner and the guests see. */
export function KindCard({ draft, set }) {
  const kind = draft.kind === 'lodge' ? 'lodge' : 'resort';
  return (
    <Card className="p-5">
      <p className="text-[16px] font-extrabold">What do you have?</p>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="What do you have?">{KINDS.map(([k, t, d]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => set({ kind: k })} className={cx('rounded-xl border-2 p-4 text-left', kind === k ? 'border-[var(--bt)] bg-[var(--tint)]' : 'border-gray-200 bg-white')}><b className="block text-[15px]">{t}</b><span className="block mt-0.5 text-[14px] text-gray-700">{d}</span></button>)}</div>
      {draft.kind === 'lodge' ? <p className="mt-3 text-[14px] text-gray-700">The menu, the kitchen and the tables are not shown, to you and to guests. Your dishes stay saved: choose the other one and they are back.</p> : null}
    </Card>
  );
}

export default function ServicesPart({ draft, set, onBad }) {
  const { go, can } = useDesk();
  const lodge = draft.kind === 'lodge'; const now = serviceRules({ stay: draft });
  const house = draft.house || HOUSE_START;
  const spa = draft.spa || {}; const act = draft.act || {}; const spaItems = spa.items || []; const actItems = act.items || [];
  const putHouse = (l) => set({ house: l });
  const putSpa = (p) => set({ spa: { from: 600, to: 1140, l1: 0, l2: 0, items: [], ...spa, ...p } });
  const putAct = (p) => set({ act: { items: [], ...act, ...p } });
  const one = (l, id, p) => l.map((x) => (x.id === id ? { ...x, ...p } : x));
  const treat = (t = '', mins = 60) => putSpa({ items: [...spaItems, { id: newId(), t, mins, price: 0, on: true }] });
  const thing = (t = '') => putAct({ items: [...actItems, { id: newId(), t, price: 0, seats: 10, times: [], on: true }] });
  const has = (l, t) => l.some((x) => x.t.trim().toLowerCase() === t.toLowerCase());
  const gst = draft.sgst ?? 'room';
  return (
    <>
      <Card>
        <Head t="Housekeeping" d="What guests can ask for on their room page. With a price it goes on their bill." />
        <ul className="pt-2">{house.map((x) => (
          <li key={x.id} className="px-5 py-2 flex gap-2 items-center border-t border-gray-100 first:border-0">
            <input aria-label="Name" maxLength={60} value={x.t} onChange={(e) => putHouse(one(house, x.id, { t: e.target.value }))} className={cx(inputCls, 'flex-1 min-w-0')} />
            <div className="w-[118px] shrink-0"><Rs id={`h-${x.id}`} max={6} value={x.price || ''} placeholder="Free" onChange={(v) => putHouse(one(house, x.id, { price: num(v) }))} /></div>
            <button type="button" aria-label={`Remove ${x.t || 'this line'}`} onClick={() => putHouse(house.filter((y) => y.id !== x.id))} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>
          </li>))}</ul>
        {house.length < 40 ? <Ideas more="Something else" add={() => putHouse([...house, { id: newId(), t: '', price: 0 }])} list={HOUSE_PAID.filter(([t]) => !has(house, t)).map(([t, price]) => [`${t}, ${formatINR(price)}`, () => putHouse([...house, { id: newId(), t, price }])])} /> : null}
      </Card>

      {lodge ? null : (
        <>
          <Card>
            <Head t="Spa" d="Guests choose a treatment and a free time." side={<Switch on={spa.on === true} label="Spa" onClick={() => putSpa({ on: spa.on !== true })} />} />
            {spa.on ? (
              <>
                <div className="px-5 py-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Time id="sp-from" name="Opens" v={now.spa.from} to={1350} set={(from) => putSpa({ from, to: Math.max(from + 60, now.spa.to) })} />
                  <Time id="sp-to" name="Closes" v={now.spa.to} from={now.spa.from + 30} to={1410} set={(to) => putSpa({ to })} />
                  <Time id="sp-l1" name="Lunch from" v={now.spa.l2 > now.spa.l1 ? now.spa.l1 : 0} from={now.spa.from} to={now.spa.to} none="No lunch break" set={(l1) => putSpa(l1 ? { l1, l2: Math.max(l1 + 30, now.spa.l2) } : { l1: 0, l2: 0 })} />
                  {now.spa.l2 > now.spa.l1 ? <Time id="sp-l2" name="Lunch to" v={now.spa.l2} from={now.spa.l1 + 30} to={now.spa.to} set={(l2) => putSpa({ l2 })} /> : null}
                </div>
                <ul>{spaItems.map((x) => <Item key={x.id} x={x} onBad={onBad} change={(p) => putSpa({ items: one(spaItems, x.id, p) })} remove={() => putSpa({ items: spaItems.filter((y) => y.id !== x.id) })} />)}</ul>
                <Ideas more="Another treatment" add={() => treat()} list={SPA_IDEAS.filter(([t]) => !has(spaItems, t)).map(([t, m]) => [t, () => treat(t, m)])} />
                {can('staff') ? <div className="px-5 pb-5"><Note>Who gives the treatments? Write their names under <button type="button" onClick={() => go('staff')} className="font-bold text-[var(--tx)] underline underline-offset-2">Staff</button>. Two people means two guests at the same time.</Note></div> : null}
              </>
            ) : null}
          </Card>
          <Card>
            <Head t="Activities" d="Boat ride, bonfire, morning walk. Guests take their seats, and the money goes on their bill." side={<Switch on={act.on === true} label="Activities" onClick={() => putAct({ on: act.on !== true })} />} />
            {act.on ? (
              <>
                <ul>{actItems.map((x) => <Item key={x.id} act x={x} onBad={onBad} change={(p) => putAct({ items: one(actItems, x.id, p) })} remove={() => putAct({ items: actItems.filter((y) => y.id !== x.id) })} />)}</ul>
                <Ideas more="Another activity" add={() => thing()} list={ACT_IDEAS.filter((t) => !has(actItems, t)).map((t) => [t, () => thing(t)])} />
              </>
            ) : null}
          </Card>
        </>
      )}
      <Card className="p-5">
        <p className="text-[15.5px] font-bold">GST inside the prices of your services</p>
        <p className="text-[14px] text-gray-700">Laundry{lodge ? '' : ', spa, activities'}. Shown on the bill. Ask your accountant if you are not sure.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">{[['room', 'Same as the rooms'], [0, 'No GST'], [5, '5%'], [18, '18%'], ...(gst === 12 ? [[12, '12%']] : [])].map(([k, t]) => <Pill key={k} on={gst === k} onClick={() => set({ sgst: k === 'room' ? undefined : k })}>{t}</Pill>)}</div>
      </Card>
    </>
  );
}

/** A lodge has no Kitchen and tables section, where a restaurant writes its Wi-Fi. */
export function WifiCard() {
  const { slug, pin, run } = useDesk();
  const [f, setF] = useState(null); const [was, setWas] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { let alive = true; dineBoard(slug, pin).then((b) => { if (alive) { const v = { wifiName: b?.settings?.wifiName || '', wifiPass: b?.settings?.wifiPass || '' }; setF(v); setWas(JSON.stringify(v)); } }, () => { /* the card stays away */ }); return () => { alive = false; }; }, [slug, pin]);
  if (!f) return null;
  const save = async () => { setBusy(true); const v = { wifiName: f.wifiName.trim(), wifiPass: f.wifiPass.trim() }; if (await run(() => dineSettingsSave(slug, pin, v), 'Saved. Guests see it after check-in.')) { setF(v); setWas(JSON.stringify(v)); } setBusy(false); };
  return (
    <Card className="p-5">
      <p className="text-[15.5px] font-bold">Wi-Fi</p><p className="text-[14px] text-gray-700">A guest sees it on the room page after check-in.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field id="wf-n" label="Name" maxLength={40} value={f.wifiName} onChange={(e) => setF({ ...f, wifiName: e.target.value })} /><Field id="wf-p" label="Password" maxLength={40} autoComplete="off" value={f.wifiPass} onChange={(e) => setF({ ...f, wifiPass: e.target.value })} /></div>
      {JSON.stringify(f) === was ? null : <Btn size="sm" className="mt-3" busy={busy} onClick={save}>Save the Wi-Fi</Btn>}
    </Card>
  );
}
