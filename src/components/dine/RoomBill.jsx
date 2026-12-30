// A hotel guest eats at a table: the bill of the table goes on the bill of the
// room. Used by the owner's Tables screen and the waiter's phone.
import { useEffect, useState } from 'react';
import { BedDouble } from 'lucide-react';
import { inr } from '../../utils/dine';

/** load(): the guests who stay here now [{ id, rooms, name }]; onPut(guest) */
export default function RoomBill({ total, load, busy, onPut, buttonStyle }) {
  const [list, setList] = useState(null);             // null: closed
  const [pick, setPick] = useState(null);
  const [err, setErr] = useState('');
  const [tries, setTries] = useState(0);
  const open = list !== null || tries > 0;
  useEffect(() => {
    if (!tries) return undefined;
    let alive = true;
    load().then((l) => { if (alive) setList(Array.isArray(l) ? l : []); }, (e) => { if (alive) { setErr(e.code ? e.message : 'No internet. Please try again.'); setTries(0); } });
    return () => { alive = false; };
  }, [tries]); // eslint-disable-line react-hooks/exhaustive-deps -- read once for every tap
  if (!open) {
    return (
      <>
        <button type="button" disabled={busy} onClick={() => { setErr(''); setTries((n) => n + 1); }} className="w-full min-h-[48px] rounded-xl border border-gray-300 bg-white text-[14.5px] font-extrabold text-gray-900 flex items-center justify-center gap-2 disabled:opacity-50"><BedDouble size={18} aria-hidden="true" /> Put it on a room bill</button>
        {err ? <p role="alert" className="text-sm font-semibold text-red-700">{err}</p> : null}
      </>
    );
  }
  const close = () => { setList(null); setPick(null); setTries(0); };
  return (
    <div className="rounded-xl border border-gray-200 p-3 space-y-2.5">
      <p className="text-[14px] font-extrabold text-gray-900">Whose room?</p>
      {list === null ? <p className="text-sm text-gray-600">Loading…</p> : list.length ? (
        <div className="flex flex-wrap gap-2">{list.map((g) => (
          <button key={g.id} type="button" aria-pressed={pick?.id === g.id} onClick={() => setPick(g)} className={`min-h-[44px] px-3.5 rounded-xl border-2 text-[14.5px] font-bold ${pick?.id === g.id ? 'border-gray-900 bg-gray-100' : 'border-gray-200 bg-white'}`}>{g.rooms.join(', ')} {g.name}</button>
        ))}</div>
      ) : <p className="text-sm text-gray-700">No guest is in the hotel now.</p>}
      <div className="flex gap-2">
        <button type="button" onClick={close} className="min-h-[48px] px-4 rounded-xl text-[14px] font-bold text-gray-700">Back</button>
        {pick ? <button type="button" disabled={busy} onClick={() => onPut(pick)} className="flex-1 min-h-[48px] rounded-xl bg-gray-900 text-white text-[14.5px] font-extrabold disabled:opacity-50" style={buttonStyle}>Put {inr(total)} on room {pick.rooms[0]}</button> : null}
      </div>
    </div>
  );
}
