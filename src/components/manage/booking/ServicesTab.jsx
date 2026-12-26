// The shop's services: price, time and who does them. They are the shop's products
// (config.products) with three more fields: mins, pk (how the price is told) and
// again (months until it is due again). Everything else on a service is kept.
import { useRef, useState } from 'react';
import { Camera, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { PRICE_KINDS, asksPrice, canDo, durText, firstName, isShown, priceKind, priceText, serviceMins, skillsAfter } from '../../../utils/booking';
import { canAddProduct, effectivePlan } from '../../../utils/planLimits';
import { PRODUCT_MAX_DIM, compressImageFile } from '../../../utils/imageCompress';
import { Btn, Card, Field, Pill, Problem, Sheet, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';
import { Empty, Heading } from './pieces';

const TIMES = [15, 30, 45, 60, 90, 120, 180, 240];
const AGAIN = [[0, 'Never'], [1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '1 year']];
const Label = ({ children }) => <p className="text-[13.5px] font-bold text-gray-800 mb-1.5">{children}</p>;

export default function ServicesTab() {
  const { services, board, onSaveWith, saveStatus, saveError, locked, config, say, seed, rules, quoting, parts } = useBook();
  const [edit, setEdit] = useState(null);
  const [q, setQ] = useState('');
  const [seen, setSeen] = useState(null);
  if (seed?.q && seed !== seen) { setSeen(seed); setQ(seed.q); }
  const team = board?.team || [];
  const room = canAddProduct(effectivePlan(config), services.length);
  const list = services.filter((s) => String(s.name || '').toLowerCase().includes(q.trim().toLowerCase()));
  // True once it is really saved; a failed save shows its reason above the list.
  const save = async (products, text) => { const ok = await onSaveWith({ products }); if (ok) say(text); return ok; };
  return (
    <div>
      <Heading title={services.length === 1 ? '1 service' : `${services.length} services`} sub="This is your price list. It shows on your page.">
        <Btn icon={Plus} disabled={locked || !room} onClick={() => setEdit({ name: '', description: '', price: '', mins: 60, pk: quoting ? 's' : 'f', again: 0, image: '', category: '', inStock: true })}>Add service</Btn>
      </Heading>
      {locked ? <p className="mt-3 text-[14.5px] text-amber-900 bg-amber-50 rounded-xl px-4 py-3">Your plan has ended. Renew it to change your services.</p> : !room ? <p className="mt-3 text-[14.5px] text-amber-900 bg-amber-50 rounded-xl px-4 py-3">Your plan has no room for more services.</p> : null}
      {saveStatus === 'error' ? <div className="mt-3"><Problem>{saveError}</Problem></div> : null}
      {services.length > 8 ? <input aria-label="Find a service" placeholder="Find a service" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, 'mt-4')} /> : null}
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {list.map((s) => {
          const who = team.filter((w) => canDo(w, [String(s.id)]));
          const asks = asksPrice(s, rules.mode);
          const nobody = isShown(s) && (quoting || !asks) && team.length > 0 && !who.length;
          return (
            <li key={s.id}>
              <Card className={cx('p-3.5 flex gap-3.5', !isShown(s) && 'opacity-60')}>
                {s.image ? <img src={s.image} alt="" loading="lazy" className="w-[84px] h-[84px] rounded-xl object-cover shrink-0" /> : <span className="w-[84px] h-[84px] rounded-xl bg-gray-100 grid place-items-center text-gray-500 shrink-0"><Camera size={22} /></span>}
                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex"><p className="flex-1 text-[15.5px] font-bold leading-snug pt-1">{s.name}</p><div className="-mt-1.5 -mr-1"><Switch on={isShown(s)} disabled={locked} label={`Show ${s.name} on the page`} onClick={() => save(services.map((x) => (x.id === s.id ? { ...x, inStock: !isShown(s) } : x)), isShown(s) ? 'Hidden from your page.' : 'Shown on your page.')} /></div></div>
                  <p className="text-[14px] text-gray-800"><b>{priceText(s)}</b>{asks ? '' : `, ${durText(serviceMins(s))}`}</p>
                  <div className="mt-auto flex items-center"><p className={cx('flex-1 text-[13.5px]', nobody ? 'font-bold text-amber-800' : 'text-gray-600 truncate')}>{asks && !quoting ? (parts.quotes ? 'Customers ask, you send the price' : 'Comes under Price requests') : !team.length ? '' : nobody ? `Nobody does it, so it cannot be ${quoting ? 'given a date' : 'booked'}` : who.length === team.length ? 'Everyone does it' : who.map((w) => firstName(w.name)).join(', ')}</p>
                    <button type="button" disabled={locked} onClick={() => setEdit({ ...s, pk: priceKind(s), mins: serviceMins(s), again: Number(s.again) || 0, price: s.price ?? '' })} className="min-h-[36px] pl-3 text-[14px] font-bold text-[var(--tx)] disabled:opacity-50">Edit</button></div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {services.length ? null : <div className="mt-4"><Empty>{quoting ? 'No services yet. Add what you do and where the price starts.' : 'No services yet. Add what you do, the price and the time it takes.'}</Empty></div>}
      {edit ? <ServiceSheet first={edit} team={team} onClose={() => setEdit(null)} onSave={save} /> : null}
    </div>
  );
}

function ServiceSheet({ first, team, onClose, onSave }) {
  const { services, config, vars, book, quoting, parts } = useBook();
  const [v, setV] = useState(first);
  // A new service gets its id now, so the team can be told who does it.
  const [id] = useState(() => (first.id != null ? first.id : `s${Date.now().toString(36)}`));
  const [who, setWho] = useState(() => new Set(team.filter((w) => first.id == null || canDo(w, [String(id)])).map((w) => w.id)));
  const [pickWho] = useState(team.length > 1 || (team.length === 1 && !who.size));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const file = useRef(null);
  const set = (k, val) => setV((x) => ({ ...x, [k]: val }));
  const cats = (config.categories || []).filter((c) => c.id !== 'all');
  const need = v.pk !== 'q';                           // a price is told on the page
  const timed = need && !quoting;                      // a time is booked for it
  const kinds = quoting ? PRICE_KINDS.filter(([k]) => ['s', 'q', v.pk].includes(k)) : PRICE_KINDS;
  const ok = v.name.trim().length > 1 && (!need || Number(v.price) > 0);
  const photo = async (f) => { if (!f) return; try { set('image', await compressImageFile(f, { maxDim: PRODUCT_MAX_DIM })); } catch { setError('This photo could not be opened. Try another one.'); } };
  async function save() {
    setBusy(true); setError('');
    const s = { ...first, ...v, id, name: v.name.trim(), description: String(v.description || '').trim(), price: v.price === '' ? 0 : Number(v.price), mins: Number(v.mins), again: Number(v.again) };
    const next = services.some((x) => x.id === id) ? services.map((x) => (x.id === id ? s : x)) : [...services, s];
    const ids = next.map((x) => String(x.id));
    try {
      if (!await onSave(next, `${s.name} saved. Your page is updated.`)) throw new Error('This could not be saved. Check your internet and try again.');
      // Only the people for whom it changed.
      if (need || quoting) for (const w of team) {
        const on = who.has(w.id); const was = canDo(w, [String(id)]);
        if (on !== was) await book.team('set', { id: w.id, name: w.name, job: w.job, phone: w.phone, skills: keep(skillsAfter(w, id, on, ids)) });
      }
      onClose();
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Sheet title={first.id != null ? 'Edit service' : 'Add a service'} vars={vars} onClose={onClose} foot={<Btn className="flex-1" busy={busy} disabled={!ok} onClick={save}>Save</Btn>}>
      <div className="space-y-5">
        <Problem>{error}</Problem>
        <div className="flex gap-3.5 items-center">
          <button type="button" onClick={() => file.current?.click()} aria-label={v.image ? 'Change the photo' : 'Add a photo'} className="w-[92px] h-[92px] rounded-2xl border border-dashed border-gray-400 grid place-items-center overflow-hidden text-gray-600 shrink-0">{v.image ? <img src={v.image} alt="" className="w-full h-full object-cover" /> : <ImagePlus size={24} />}</button>
          <div className="text-[14px] text-gray-700"><p>A photo of your own work gets more bookings.</p>{v.image ? <button type="button" onClick={() => set('image', '')} className="min-h-[36px] font-bold text-red-700">Remove photo</button> : null}</div>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { photo(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <Field id="s-t" label="Name" maxLength={80} value={v.name} onChange={(e) => set('name', e.target.value)} />
        <Field id="s-d" label="One line about it" area maxLength={300} value={v.description || ''} onChange={(e) => set('description', e.target.value)} />
        <div><Label>How is the price?</Label><div className="flex flex-wrap gap-2">{kinds.map(([k, t]) => <Pill key={k} on={v.pk === k} onClick={() => set('pk', k)}>{t}</Pill>)}</div>
          {v.pk === 'q' ? <p className="mt-2 text-[14px] text-gray-700">{parts.quotes ? 'Customers send a request. You send the price from Quotes.' : 'Customers send a request. You tell them the price on WhatsApp.'}</p> : quoting ? <p className="mt-2 text-[14px] text-gray-700">Shown as “From”. The real price is in your quote.</p> : v.pk === 'v' ? <p className="mt-2 text-[14px] text-gray-700">You take this for coming and checking. The work itself is added as extra, after their yes.</p> : null}</div>
        {need ? <Field id="s-p" label={v.pk === 'v' ? 'Visit charge in ₹' : 'Price in ₹'} inputMode="numeric" value={v.price} onChange={(e) => set('price', e.target.value.replace(/\D/g, '').slice(0, 7))} /> : null}
        {timed ? <div><Label>Time it takes</Label><div className="flex flex-wrap gap-2">{[...new Set([...TIMES, serviceMins(first)])].sort((a, b) => a - b).map((m) => <Pill key={m} on={v.mins === m} onClick={() => set('mins', m)}>{durText(m)}</Pill>)}</div></div> : null}
        {(need || quoting) && pickWho ? <div><Label>Who can do it?</Label><div className="flex flex-wrap gap-2">{team.map((w) => <Pill key={w.id} on={who.has(w.id)} onClick={() => setWho((s) => { const n = new Set(s); if (n.has(w.id)) n.delete(w.id); else n.add(w.id); return n; })}>{firstName(w.name)}</Pill>)}</div>{who.size ? null : <p className="mt-2 text-[14px] text-amber-800">Choose somebody, or customers cannot book it.</p>}</div> : null}
        {cats.length ? <div><Label>Group on your page</Label><div className="flex flex-wrap gap-2">{cats.map((c) => <Pill key={c.id} on={v.category === c.id} onClick={() => set('category', v.category === c.id ? '' : c.id)}>{c.label}</Pill>)}</div></div> : null}
        {(quoting || need) && parts.back ? <div><Label>Needed again after</Label><div className="flex flex-wrap gap-2">{AGAIN.map(([m, t]) => <Pill key={m} on={v.again === m} onClick={() => set('again', m)}>{t}</Pill>)}</div><p className="mt-2 text-[14px] text-gray-700">When it is time, the customer shows in Customers, ready for a reminder.</p></div> : null}
        {first.id != null ? (ask
          ? <div className="rounded-2xl bg-red-50 p-4"><p className="text-[15px] text-red-900">Delete {first.name}? Old bookings keep it.</p><div className="mt-3 flex gap-2.5"><Btn kind="line" size="sm" onClick={() => setAsk(false)}>Keep it</Btn><Btn kind="red" size="sm" onClick={() => { onSave(services.filter((x) => x.id !== first.id), `${first.name} deleted.`); onClose(); }}>Yes, delete</Btn></div></div>
          : <Btn kind="plain" size="sm" icon={Trash2} className="text-red-700" onClick={() => setAsk(true)}>Delete this service</Btn>) : null}
      </div>
    </Sheet>
  );
}
// An empty list means "does everything" to the database: somebody who does none
// of the services keeps a mark that matches nothing.
const keep = (skills) => (Array.isArray(skills) && !skills.length ? ['none'] : skills);
