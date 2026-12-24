// Manage › Tables › Settings › Waiters: each waiter's own name and PIN for
// pocketlink.store/<shop>/waiter. Every change saves at once.
import { useState } from 'react';
import { BellRing, Check, Copy, ExternalLink, UserRound } from 'lucide-react';
import { dineStaffSave } from '../../utils/dineService';
import { agoLabel } from '../../utils/dine';

const digits = (v) => v.replace(/\D/g, '').slice(0, 4);
const input = 'w-full h-11 border border-gray-300 rounded-xl px-3 text-base bg-white focus:outline-none focus:ring-2 focus:ring-gray-200';

export default function DineWaiters({ slug, pin, waiters, colors, onSettings }) {
  const [name, setName] = useState('');
  const [wpin, setWpin] = useState('');
  const [edit, setEdit] = useState(null);           // { id, pin }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/${slug}/waiter`;

  const save = async (action, args, words) => {
    setBusy(true); setErr(''); setNote('');
    try {
      onSettings(await dineStaffSave(slug, pin, action, args));
      setNote(words);
      return true;
    } catch (e) { setErr(e.message); return false; } finally { setBusy(false); }
  };
  const add = async (e) => {
    e.preventDefault();
    if (!name.trim() || wpin.length !== 4) { setErr('Type the waiter’s name and a 4-digit PIN.'); return; }
    if (await save('add', { name: name.trim(), pin: wpin }, `${name.trim()} can sign in now.`)) { setName(''); setWpin(''); }
  };
  const newPin = async (w) => {
    if (edit.pin.length !== 4) { setErr('A PIN has 4 digits.'); return; }
    if (await save('set', { id: w.id, pin: edit.pin }, `${w.name} has a new PIN. The old one stopped working.`)) setEdit(null);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* not allowed */ } };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
      <div className="flex items-center gap-2"><UserRound size={18} className="text-gray-800" /><p className="text-sm font-extrabold text-gray-900">Waiters</p></div>
      <p className="text-[13px] text-gray-700 leading-relaxed">Each waiter opens this link on their own phone with their own PIN. They see orders to check, dishes to serve and the tables. They do not see your sales, guests’ numbers or settings.</p>
      <div className="flex items-center gap-2">
        <span className="flex-1 min-w-0 h-11 rounded-xl bg-gray-100 px-3 flex items-center text-[13px] font-semibold text-gray-800 truncate">{url.replace(/^https?:\/\/(www\.)?/, '')}</span>
        <button type="button" onClick={copy} aria-label="Copy the waiter link" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center">{copied ? <Check size={17} /> : <Copy size={17} />}</button>
        <a href={`/${slug}/waiter`} target="_blank" rel="noopener noreferrer" aria-label="Open the waiter page" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center"><ExternalLink size={17} /></a>
      </div>

      {waiters.length > 0 && (
        <ul className="list-none m-0 p-0 divide-y divide-gray-100 border-y border-gray-100">
          {waiters.map((w) => (
            <li key={w.id} className="py-3 space-y-2">
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-bold text-gray-900 truncate">{w.name}</p>
                  <p className="text-xs text-gray-600 flex items-center gap-1 flex-wrap">
                    {!w.active ? 'Switched off' : w.seenAt ? `Last seen ${agoLabel(w.seenAt) === 'just now' ? 'just now' : `${agoLabel(w.seenAt)} ago`}` : 'Not signed in'}
                    {w.active && w.rings && <span className="inline-flex items-center gap-1 text-emerald-700 font-bold"><BellRing size={12} /> phone rings when locked</span>}
                  </p>
                </div>
                <button type="button" role="switch" aria-checked={w.active} aria-label={`${w.name} can sign in`} disabled={busy}
                  onClick={() => save('set', { id: w.id, active: !w.active }, w.active ? `${w.name} is switched off and signed out.` : `${w.name} can sign in again.`)}
                  className={`relative w-[50px] h-[30px] rounded-full flex-shrink-0 transition-colors ${w.active ? 'bg-green-700' : 'bg-gray-400'}`}>
                  <span className={`absolute top-[3px] w-6 h-6 rounded-full bg-white shadow transition-all ${w.active ? 'left-[23px]' : 'left-[3px]'}`} />
                </button>
              </div>
              {edit?.id === w.id ? (
                <div className="flex items-end gap-2">
                  <div className="w-32">
                    <label htmlFor={`pin-${w.id}`} className="block text-[12.5px] font-bold text-gray-700 mb-1">New PIN</label>
                    <input id={`pin-${w.id}`} inputMode="numeric" autoComplete="off" value={edit.pin} onChange={(e) => setEdit({ id: w.id, pin: digits(e.target.value) })} className={input} />
                  </div>
                  <button type="button" disabled={busy} onClick={() => newPin(w)} className="h-11 px-4 rounded-xl text-white text-sm font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>Save</button>
                  <button type="button" onClick={() => setEdit(null)} className="h-11 px-2 text-sm font-semibold text-gray-600">Cancel</button>
                </div>
              ) : (
                <div className="flex gap-4">
                  <button type="button" onClick={() => { setErr(''); setEdit({ id: w.id, pin: '' }); }} className="min-h-[44px] text-[13px] font-bold underline underline-offset-2" style={{ color: colors.button }}>New PIN</button>
                  <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Remove ${w.name}? Their PIN stops working.`)) save('remove', { id: w.id }, `${w.name} is removed.`); }} className="min-h-[44px] text-[13px] font-semibold text-gray-600 underline underline-offset-2">Remove</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="grid grid-cols-[1fr_96px_auto] gap-2 items-end">
        <div>
          <label htmlFor="waiter-name" className="block text-[12.5px] font-bold text-gray-700 mb-1">Waiter’s name</label>
          <input id="waiter-name" value={name} maxLength={20} autoComplete="off" onChange={(e) => setName(e.target.value)} className={input} />
        </div>
        <div>
          <label htmlFor="waiter-pin" className="block text-[12.5px] font-bold text-gray-700 mb-1">4-digit PIN</label>
          <input id="waiter-pin" inputMode="numeric" autoComplete="off" value={wpin} onChange={(e) => setWpin(digits(e.target.value))} className={input} />
        </div>
        <button type="submit" disabled={busy} className="h-11 px-4 rounded-xl text-white text-sm font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>Add</button>
      </form>
      {err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
      {note && <p role="status" className="text-sm font-semibold text-emerald-700">{note}</p>}
      {waiters.length === 0 && <p className="text-xs text-gray-600 leading-relaxed">No waiters yet: every order and call rings on your own phone.</p>}
    </div>
  );
}
