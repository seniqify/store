// Photos on a request or a booking: chosen before it is sent (PhotoPick), added
// to one that exists (PhotoAdd), and shown (PhotoStrip). The files go through the
// edge function booking-photo; nothing here writes to storage.
import { useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { compressImageFile } from '../../utils/imageCompress';
import { addPhoto, photoUrl } from '../../utils/bookingService';
import { Problem, Sheet } from './parts';
import { cx } from './ui';

const shrink = (f) => compressImageFile(f, { maxDim: 1400, quality: 0.8 });
const BAD = 'This photo could not be opened. Please choose another one.';
const thumb = 'w-[84px] h-[84px] rounded-xl object-cover bg-gray-100';

/** Photos kept on the phone until the booking or request is sent. */
export function PhotoPick({ photos, onChange, label = 'Add a photo', max = 4 }) {
  const file = useRef(null);
  const [error, setError] = useState('');
  async function take(list) {
    setError('');
    const more = [];
    for (const f of [...list].slice(0, max - photos.length)) { try { more.push(await shrink(f)); } catch { setError(BAD); } }
    if (more.length) onChange([...photos, ...more]);
  }
  return (
    <div>
      {photos.length ? (
        <ul className="mb-2.5 flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <li key={p.slice(-40) + i} className="relative">
              <img src={p} alt={`Photo ${i + 1}`} className={thumb} />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(photos.filter((_, k) => k !== i))} className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-gray-900 text-white grid place-items-center"><X size={15} /></button>
            </li>
          ))}
        </ul>
      ) : null}
      {photos.length < max ? (
        <button type="button" onClick={() => file.current?.click()} className="w-full min-h-[54px] rounded-2xl border-2 border-dashed border-gray-300 text-[15px] font-bold text-gray-700 flex items-center justify-center gap-2"><Camera size={18} />{photos.length ? 'Add another photo' : label}</button>
      ) : null}
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; take(l); }} />
      {error ? <div className="mt-2"><Problem>{error}</Problem></div> : null}
    </div>
  );
}

/** A button that adds a photo to something that exists. `onDone` reads it again. */
export function PhotoAdd({ who, kind, onDone, onError, className, children }) {
  const file = useRef(null);
  const [busy, setBusy] = useState(false);
  async function take(list) {
    setBusy(true);
    try { for (const f of [...list].slice(0, 4)) await addPhoto(who, await shrink(f).catch(() => { throw new Error(BAD); }), kind); } catch (e) { onError?.(e.message); }
    await onDone?.();
    setBusy(false);
  }
  return (
    <>
      <button type="button" disabled={busy} onClick={() => file.current?.click()} className={cx(className, 'disabled:opacity-60')}>{busy ? 'Adding' : children}</button>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) take(l); }} />
    </>
  );
}

const KIND = { problem: 'Customer', before: 'Before', after: 'After' };
/** Stored photos; one opens large. `onRemove(photo)` shows Remove in the large view when `canRemove(photo)`. */
export function PhotoStrip({ photos, onRemove, canRemove = () => true, vars, names = false }) {
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!photos?.length) return null;
  return (
    <>
      <ul className="flex flex-wrap gap-2.5">
        {photos.map((p, i) => (
          <li key={p.u}>
            <button type="button" onClick={() => setOpen(p)} aria-label={`Open photo ${i + 1}${KIND[p.k] ? `, ${KIND[p.k].toLowerCase()}` : ''}`} className="block"><img src={photoUrl(p.u)} alt="" loading="lazy" className={thumb} /></button>
            {names && KIND[p.k] ? <span className="block mt-1 text-center text-[12.5px] text-gray-600">{KIND[p.k]}</span> : null}
          </li>
        ))}
      </ul>
      {open ? (
        <Sheet title={KIND[open.k] && names ? `Photo: ${KIND[open.k].toLowerCase()}` : 'Photo'} vars={vars} onClose={() => setOpen(null)}
          foot={onRemove && canRemove(open) ? <button type="button" disabled={busy} onClick={async () => { setBusy(true); await onRemove(open); setBusy(false); setOpen(null); }} className="flex-1 min-h-[46px] rounded-xl border border-red-200 text-red-700 text-[14.5px] font-bold disabled:opacity-60">Remove this photo</button> : null}>
          <img src={photoUrl(open.u)} alt="" className="w-full max-h-[62dvh] object-contain rounded-xl bg-gray-100" />
        </Sheet>
      ) : null}
    </>
  );
}
