// Four digits to sign in on a staff phone: the waiter's page and the hotel's
// team page. onPin(pin) answers true when it was right.
import { useEffect, useState } from 'react';
import { Delete, UserRound } from 'lucide-react';

export default function PinPad({ title, shop, words, colors, err, onPin }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const key = async (k) => {
    if (busy) return;
    const next = k === 'x' ? pin.slice(0, -1) : (pin + k).slice(0, 4);
    setPin(next);
    if (next.length < 4 || k === 'x') return;
    setBusy(true);
    const ok = await onPin(next);
    if (!ok) { setBusy(false); setPin(''); }
  };
  useEffect(() => {
    const onKey = (e) => { if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('x'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-5">
      <div className="w-full max-w-xs text-center space-y-5">
        <div>
          <span className="mx-auto w-14 h-14 rounded-2xl grid place-items-center text-white" style={{ backgroundColor: colors.button }}><UserRound size={27} /></span>
          <h1 className="mt-3 text-xl font-extrabold text-gray-900">{title}</h1>
          <p className="mt-1 text-sm text-gray-600">{shop || 'Loading…'}</p>
        </div>
        <div className="flex justify-center gap-3.5" aria-label={`${pin.length} of 4 digits`} role="status">
          {[0, 1, 2, 3].map((i) => <span key={i} className="w-4 h-4 rounded-full border-2 border-gray-900" style={{ backgroundColor: i < pin.length ? '#111827' : 'transparent' }} />)}
        </div>
        <p role="alert" className="min-h-[20px] text-sm font-bold text-red-700">{busy ? '' : err}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map((k) => (k === '' ? <span key="gap" /> : (
            <button key={k} type="button" disabled={busy} onClick={() => key(String(k))} aria-label={k === 'x' ? 'Delete' : undefined}
              className="h-16 rounded-2xl bg-gray-100 active:bg-gray-200 text-2xl font-extrabold text-gray-900 grid place-items-center disabled:opacity-50">{k === 'x' ? <Delete size={24} /> : k}</button>
          )))}
        </div>
        <p className="text-[13px] text-gray-600 leading-relaxed">{words}</p>
      </div>
    </div>
  );
}
