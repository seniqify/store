// Dine-in on a restaurant's / hotel's main page (founder, 2026-12-11): the guest
// picks their table or room, adds dishes and sends the order to the kitchen.
// Anyone with the shop link could pick a table, so the first order waits for the
// staff (Manage › Tables, "OK"); after the OK this phone opens the place's own
// page (/<shop>/t/<place>-<code>) and orders go straight to the kitchen from
// there, with a running bill (a room's is paid at checkout). The table card / QR
// keeps working as before. Database: supabase/hotel-dine-forward.sql. State: src/hooks/useDineIn.js.
import { useState } from 'react';
import { BedDouble, Check, Clock, Nfc, Utensils, X } from 'lucide-react';
import { dineOrderPick } from '../../utils/dineService';
import { placeName, placeWord, placeGroups, cartToDineItems, cleanPhone, inr } from '../../utils/dine';
import { GUEST_KEY, read, write } from '../../utils/dinePickStore';


/** "Where are you?" Tables by area, then rooms; or the waiting card. */
export function DinePlaces({ dine, primary }) {
  if (dine.pending) {
    const name = placeName(dine.pending);
    const off = dine.status === 'cancelled';
    return (
      <div role="status" className="rounded-2xl border p-4 flex gap-3 items-start" style={{ backgroundColor: off ? '#fef2f2' : `${primary}12`, borderColor: off ? '#fecaca' : `${primary}40` }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: off ? '#b91c1c' : primary }}>{off ? <X size={20} /> : <Clock size={20} />}</span>
        <div className="flex-1 min-w-0">
          {off ? (
            <>
              <p className="text-[15px] font-extrabold text-gray-900">The staff did not confirm the order for {name}</p>
              <p className="text-[13px] text-gray-700 leading-relaxed mt-0.5">Please ask a waiter, or tap your phone on the card on your table.</p>
              <button type="button" onClick={dine.dismiss} className="mt-2 h-10 px-4 rounded-xl border border-gray-300 bg-white text-sm font-bold text-gray-800">Pick again</button>
            </>
          ) : (
            <>
              <p className="text-[15px] font-extrabold text-gray-900">Sent · {name}</p>
              <p className="text-[13px] text-gray-700 leading-relaxed mt-0.5">The staff are confirming your order. Then it goes to the kitchen and this page opens your {placeWord(dine.pending.kind).toLowerCase()}’s bill. Keep it open.</p>
            </>
          )}
        </div>
      </div>
    );
  }
  const groups = placeGroups(dine.places || []);
  return (
    <section aria-label="Where are you?" className="rounded-2xl border p-4 space-y-3" style={{ backgroundColor: `${primary}0d`, borderColor: dine.hint ? '#dc2626' : `${primary}40` }}>
      <div>
        <p className="text-[15px] font-extrabold text-gray-900">{dine.place ? `You’re at ${placeName(dine.place)}` : 'Where are you? Pick your table or room'}</p>
        <p className={`text-[13px] leading-relaxed mt-0.5 ${dine.hint ? 'text-red-700 font-bold' : 'text-gray-700'}`}>
          {dine.hint ? 'Pick your table or room first.' : dine.place
            ? `Add dishes, then Send to kitchen. The staff confirm your first order; ${dine.place.kind === 'room' ? 'it goes on your room bill, paid at checkout' : 'you pay at the end'}.`
            : 'Then add dishes and send them to the kitchen. No address needed.'}
        </p>
      </div>
      {groups.map((g) => (
        <div key={`${g.kind}-${g.area}`} className="space-y-1.5">
          <p className="text-[12px] font-extrabold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
            {g.kind === 'room' ? <BedDouble size={14} /> : <Utensils size={14} />}{g.kind === 'room' ? 'Rooms' : 'Tables'}{g.area ? ` · ${g.area}` : ''}
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`${g.kind === 'room' ? 'Rooms' : 'Tables'}${g.area ? ` · ${g.area}` : ''}`}>
            {g.places.map((p) => {
              const on = dine.place?.id === p.id;
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} aria-label={placeName(p)} onClick={() => dine.pick(p.id)}
                  className={`min-w-[52px] h-11 px-3 rounded-xl border text-[15px] font-extrabold flex items-center justify-center gap-1 ${on ? 'text-white shadow-sm' : 'bg-white border-gray-300 text-gray-800'}`}
                  style={on ? { backgroundColor: primary, borderColor: primary } : undefined}>
                  {on && <Check size={15} strokeWidth={3} />}{p.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-[12.5px] text-gray-600 flex items-center gap-1.5"><Nfc size={14} /> A card on your table? Tap your phone on it to order straight away.</p>
    </section>
  );
}

/** Send the cart to the kitchen for the picked place: name, WhatsApp number, a note. */
export function DineSendSheet({ dine, slug, cart, products, total, onSent, primary }) {
  const saved = read(localStorage, GUEST_KEY) || {};
  const [name, setName] = useState(saved.name || '');
  const [phone, setPhone] = useState(saved.phone || '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!dine.sendOpen || !dine.place) return null;
  const lines = cart.filter((l) => l.qty > 0 && !l.free && !l.gift);
  const where = placeName(dine.place);
  const send = async () => {
    setErr('');
    if (!name.trim()) { setErr('Please type your name.'); return; }
    if (!cleanPhone(phone)) { setErr('Please type a 10-digit WhatsApp number.'); return; }
    if (!lines.length) { setErr('Add a dish first.'); return; }
    setBusy(true);
    try {
      const r = await dineOrderPick(slug, dine.place.id, cartToDineItems(lines, products), note.trim(), name.trim(), cleanPhone(phone));
      write(localStorage, GUEST_KEY, { name: name.trim(), phone: cleanPhone(phone) });
      dine.start(r);
      dine.closeSend();
      onSent();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[80] flex flex-col justify-end sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Send to the kitchen · ${where}`}>
      <div className="absolute inset-0 bg-black/45" onClick={dine.closeSend} />
      <div className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <p className="text-lg font-extrabold text-gray-900">Send to the kitchen</p>
            <p className="text-[13px] text-gray-600">{dine.place.kind === 'room' ? 'Room service' : 'Dine-in'} · {where}{dine.place.area ? ` · ${dine.place.area}` : ''}</p>
          </div>
          <button type="button" onClick={dine.closeSend} aria-label="Close" className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><X size={20} /></button>
        </div>
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-2xl px-3">
          {lines.map((l) => (
            <li key={l.id} className="py-2 flex items-center gap-2 text-[14px]">
              <span className="font-extrabold text-gray-900 w-7">{l.qty}×</span>
              <span className="flex-1 min-w-0 truncate text-gray-800">{l.name}{l.variant ? <span className="text-gray-500"> · {l.variant}</span> : null}</span>
              <span className="font-bold text-gray-900 tabular-nums">{inr(l.price * l.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-3">
          <label className="block"><span className="block text-[13px] font-bold text-gray-700 mb-1">Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" className="w-full h-12 rounded-xl border border-gray-300 px-3 text-[15px]" /></label>
          <label className="block"><span className="block text-[13px] font-bold text-gray-700 mb-1">WhatsApp number (for your bill)</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" className="w-full h-12 rounded-xl border border-gray-300 px-3 text-[15px]" /></label>
          <label className="block"><span className="block text-[13px] font-bold text-gray-700 mb-1">Note for the kitchen (optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. less spicy" className="w-full h-12 rounded-xl border border-gray-300 px-3 text-[15px]" /></label>
        </div>
        <p className="text-[12.5px] text-gray-600 leading-relaxed">The staff confirm your first order, then it goes to the kitchen. {dine.place.kind === 'room' ? 'It goes on your room bill, paid at checkout.' : 'You pay at the end.'}</p>
        {err && <p role="alert" className="text-[13px] font-bold text-red-700">{err}</p>}
        <button type="button" onClick={send} disabled={busy}
          className="w-full h-[52px] rounded-[14px] text-white text-[15px] font-extrabold disabled:opacity-60" style={{ backgroundColor: primary }}>
          {busy ? 'Sending…' : `Send to kitchen · ${inr(total)}`}
        </button>
      </div>
    </div>
  );
}
