// The customer asks for a price, in three steps: what and when, what they like,
// where to send it (svc_ask). For a shop that quotes ("They ask for a price"),
// and for a single service "Customer asks" of the others. The step is in the
// address (?ask=1|2|3), so the phone's Back button goes one step back.
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { BUDGETS, addDays, customerDay, dayLong, priceText, todayIndia, weekday } from '../../utils/booking';
import { svcAsk, svcDays } from '../../utils/bookingService';
import Month from './Month';
import { PhotoPick } from './photos';
import { Btn, Field, Pill, Problem, Step } from './parts';
import { sendPhotos } from './sendPhotos';
import { cx } from './ui';

export default function AskFlow({ step, go, back, slug, rules, shop, services, guests, draft, setDraft, form, input, vars, onSent }) {
  const [got, setGot] = useState({ key: '', days: null });
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayIndia(); const quote = rules.mode === 'quote';
  const service = services.find((s) => String(s.id) === draft.service) || null;
  const at = service && (draft.d || !quote) ? step : '1';
  const set = (p) => setDraft((q) => ({ ...q, ...p }));

  // Which days are free for this work. Only a shop that quotes books whole days.
  const key = quote && service ? `${service.id}:${again}` : '';
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    svcDays(slug, { days: Math.min(400, rules.ahead + 1), service: String(service.id) }).then(
      (days) => { if (alive) setGot({ key, days }); },
      () => { if (alive) setGot({ key, days: null }); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key holds them all
  const days = got.key === key && got.days ? got.days : shop?.days;
  const look = quote ? customerDay(days, rules, today)
    : (d) => (d <= today || d > addDays(today, Math.max(60, rules.ahead)) ? { off: true, cls: 'text-gray-500' } : rules.off.includes(weekday(d)) ? { off: true, t: 'Closed', cls: 'text-gray-500' } : { cls: 'bg-gray-50 hover:bg-gray-100' });
  const gone = Boolean(quote && draft.d && key && got.key === key && look(draft.d).off);

  async function send() {
    setBusy(true); setError('');
    try {
      const q = await svcAsk(slug, { service: draft.service, d: draft.d || '', guests: guests ? draft.guests : null, wants: draft.wants, budget: draft.budget, name: form.name, phone: form.phone, area: rules.mode === 'shop' ? '' : form.addr, note: draft.note });
      const ok = await sendPhotos({ by: 'quote', key: q.token }, draft.photos);
      onSent(q.token, ok);
    } catch (e) {
      setBusy(false); setError(e.message);
      if (e.taken) { set({ d: null }); setAgain((n) => n + 1); go('1'); }
    }
  }

  if (at === '1') {
    return (
      <Step title={rules.event ? 'Your event and date' : 'Your work and date'} vars={vars} onBack={back}
        foot={<Btn size="lg" className="w-full" disabled={!service || (quote && !draft.d) || gone} onClick={() => { setError(''); go('2'); }}>{draft.d && !gone ? dayLong(draft.d) : quote ? 'Pick a date' : 'No date yet, go on'}<ArrowRight size={18} /></Btn>}>
        {error ? <div className="mb-4"><Problem>{error}</Problem></div> : null}
        <div className="grid grid-cols-2 gap-2.5">
          {services.map((s) => {
            const on = String(s.id) === draft.service;
            return (
              <button key={s.id} type="button" aria-pressed={on} onClick={() => set({ service: String(s.id) })}
                className={cx('relative rounded-2xl overflow-hidden text-left', s.image ? 'h-[104px]' : 'min-h-[76px] bg-gray-100 p-3.5 flex flex-col justify-end', on && 'ring-4 ring-[var(--bt)]')}>
                {s.image ? <><img src={s.image} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" /><span className="absolute inset-0 bg-gradient-to-t from-black/85 to-black/5" /></> : null}
                <b className={cx('text-[15px] leading-tight', s.image && 'absolute left-3 right-3 bottom-2.5 text-white')}>{s.name}</b>
              </button>
            );
          })}
        </div>
        <p className="mt-6 mb-1 text-[15.5px] font-extrabold">{rules.event ? 'The date' : quote ? 'The day' : 'A day that suits you (optional)'}</p>
        {gone ? <div className="mb-3"><Problem>This date is not free for {service.name}. Please choose another one.</Problem></div> : null}
        <Month today={today} value={gone ? null : draft.d} onPick={(d) => set({ d: draft.d === d && !quote ? null : d })} look={look} last={addDays(today, rules.ahead)} />
      </Step>
    );
  }

  if (at === '2') {
    const wants = shop?.wants || [];
    return (
      <Step title="What would you like?" vars={vars} onBack={back} foot={<Btn size="lg" className="w-full" onClick={() => go('3')}>Next<ArrowRight size={18} /></Btn>}>
        {guests ? (
          <div className="mb-6">
            <label htmlFor="ask-guests" className="flex items-baseline"><span className="flex-1 text-[15.5px] font-extrabold">How many guests?</span><b className="text-[22px]">{draft.guests === 600 ? '600 or more' : draft.guests}</b></label>
            <input id="ask-guests" type="range" min="20" max="600" step="20" value={draft.guests} onChange={(e) => set({ guests: Number(e.target.value) })} className="w-full mt-2 h-11 accent-[var(--bt)]" />
          </div>
        ) : null}
        {wants.length ? (
          <div className="mb-7">
            <p className="text-[15.5px] font-extrabold">Choose what you like</p>
            <div className="mt-3 flex flex-wrap gap-2">{wants.map((t) => <Pill key={t} on={draft.wants.includes(t)} onClick={() => set({ wants: draft.wants.includes(t) ? draft.wants.filter((x) => x !== t) : [...draft.wants, t] })}>{t}</Pill>)}</div>
          </div>
        ) : null}
        <p className="text-[15.5px] font-extrabold">Your budget</p>
        <div className="mt-3 flex flex-wrap gap-2">{BUDGETS[rules.event ? 'event' : 'work'].map((t) => <Pill key={t} on={draft.budget === t} onClick={() => set({ budget: draft.budget === t ? '' : t })}>{t}</Pill>)}</div>
      </Step>
    );
  }

  const place = rules.mode !== 'shop';
  const ready = form.name.trim().length > 1 && /^[6-9]\d{9}$/.test(form.phone) && (!place || form.addr.trim().length > 2);
  const from = priceText(service);
  return (
    <Step title="Where to send the price" vars={vars} onBack={back} foot={<Btn size="lg" className="w-full" busy={busy} disabled={!ready || busy} onClick={send}>Send my request</Btn>}>
      <div className="rounded-2xl p-4 text-white" style={{ background: 'var(--deep)' }}>
        <p className="text-[19px] font-extrabold leading-tight">{service.name}</p>
        <p className="text-[14.5px] text-white/85 mt-1">{[draft.d ? dayLong(draft.d) : 'No date yet', guests ? `${draft.guests === 600 ? '600 or more' : draft.guests} guests` : '', Number(service.price) > 0 ? from : ''].filter(Boolean).join(', ')}</p>
      </div>
      <div className="mt-5 space-y-4">
        <Problem>{error}</Problem>
        <Field id="ask-name" label="Name" autoComplete="name" maxLength={60} {...input('name')} />
        <Field id="ask-phone" label="WhatsApp number" inputMode="numeric" autoComplete="tel-national" placeholder="10 digits" {...input('phone')} />
        {place ? <Field id="ask-area" label={rules.event ? 'Hall or home' : 'Your area'} maxLength={200} autoComplete="street-address" placeholder={rules.event ? 'Name of the hall, or your area' : 'Building, area'} {...input('addr')} /> : null}
        <Field id="ask-note" label={rules.event ? 'Tell us your idea (optional)' : 'What do you need? (optional)'} area maxLength={500} placeholder={rules.event ? 'For example: jungle theme' : 'For example: 2 rooms and a hall'} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
        <PhotoPick photos={draft.photos} onChange={(photos) => set({ photos })} label={rules.event ? 'Add a photo of what you like' : 'Add a photo'} />
      </div>
    </Step>
  );
}
