import { useState } from 'react';
import { Check, Loader2, Play } from 'lucide-react';
import { heroWords, lookOf, photoChoices } from '../../../looks/looks.mjs';
import ThemePreview from './ThemePreview';
import { box, card, chosen, lineBtn, mainBtn } from './kit';

/** The words, photo and colour at the top of the page, for the theme the shop wears (`def`: that theme as it is sold). */
export default function EditLook({ config, look, def, wide, btn, themeColor, busy, onSave, onTry, onCancel }) {
  const [title, setTitle] = useState(look.title || '');
  const [photo, setPhoto] = useState(look.photo || '');
  const [color, setColor] = useState(look.color === 'shop' ? 'shop' : '');
  const draft = { id: look.id, ...(title.trim() ? { title: title.trim() } : {}), ...(photo ? { photo } : {}), ...(color ? { color } : {}) };
  const shown = lookOf(config, { ...draft, d: look.d, name: look.name });
  const was = JSON.stringify([look.title || '', look.photo || '', look.color === 'shop' ? 'shop' : '']);
  const changed = JSON.stringify([title.trim(), photo, color]) !== was;
  const photos = photoChoices(config).slice(0, 24); const rooms = def.fits.includes('hotel');
  const own = heroWords(config, { ...shown, title: '' }).title;
  const pick = (on) => chosen(on, themeColor);

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="space-y-4">
        <section className={`${card} p-4 sm:p-5`}>
          <label htmlFor="look-title" className="block text-[15px] font-bold text-gray-900">The big line at the top</label>
          <input id="look-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={own}
            className={`${box} mt-2.5`} />
          <p className="mt-2 text-[13px] text-gray-500">Short is best. Leave it empty to show your {rooms ? 'name' : 'tagline'}.</p>
        </section>
        {photos.length > 0 && (
          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-bold text-gray-900">The photo at the top</h3>
            <div className="mt-3 grid grid-cols-4 sm:grid-cols-6 gap-2.5">
              <button type="button" aria-pressed={!photo} onClick={() => setPhoto('')} className="aspect-square rounded-xl border-2 border-gray-200 text-[12.5px] font-semibold text-gray-700 leading-tight px-1" style={pick(!photo)}>Let the theme choose</button>
              {photos.map((p) => (
                <button key={p.id} type="button" aria-pressed={photo === p.id} aria-label={p.label} title={p.label} onClick={() => setPhoto(p.id)} className="relative aspect-square rounded-xl border-2 border-gray-200 overflow-hidden bg-gray-50" style={pick(photo === p.id)}>
                  <img src={p.src} alt="" loading="lazy" className="w-full h-full object-cover" />
                  {photo === p.id && <span className="absolute right-1 top-1 w-5 h-5 rounded-full grid place-items-center text-white" style={{ backgroundColor: btn }}><Check size={13} strokeWidth={3} /></span>}
                </button>
              ))}
            </div>
          </section>
        )}
        {!def.own && config.theme?.primary && (
          <section className={`${card} p-4 sm:p-5`}>
            <h3 className="text-[15px] font-bold text-gray-900">Colour</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[['', 'The theme’s colour', def.br], ['shop', 'My shop’s colour', config.theme.primary]].map(([k, label, c]) => (
                <button key={k || 'theme'} type="button" aria-pressed={color === k} onClick={() => setColor(k)} className="flex items-center gap-3 min-h-14 px-3.5 rounded-xl border-2 border-gray-200 text-left text-[14px] font-semibold text-gray-900" style={pick(color === k)}>
                  <span className="w-7 h-7 rounded-full shrink-0 border border-black/10" style={{ background: c }} />{label}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="flex flex-wrap gap-2.5">
          <button type="button" disabled={!changed || busy} onClick={() => onSave(draft)} className={mainBtn} style={{ backgroundColor: btn }}>{busy && <Loader2 size={16} className="animate-spin" />}Put it live</button>
          <button type="button" disabled={busy} onClick={() => onTry(draft)} className={lineBtn}><Play size={16} />See it on my page</button>
          <button type="button" disabled={busy} onClick={onCancel} className={lineBtn}>Leave it</button>
        </div>
        <p className="text-[13px] text-gray-500">Your customers see the change only after you press Put it live.</p>
      </div>
      <div className={`${card} p-2 ${wide ? 'sticky top-24' : ''}`}><ThemePreview config={config} look={shown} height={660} className="rounded-xl" /></div>
    </div>
  );
}
