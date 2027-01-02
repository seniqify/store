import { useState } from 'react';
import { Check, ChevronDown, Loader2, Play } from 'lucide-react';
import { heroWords, lookOf, photoChoices } from '../../../looks/looks.mjs';
import { asks, keepOwn, ownPart } from '../../../looks/ownParts.mjs';
import { asked } from '../../../looks/design.mjs';
import AppForm, { Part } from './AppForm';
import Asked from './Asked';
import ThemePreview from './ThemePreview';
import { box, card, chosen, lineBtn, mainBtn } from './kit';

// What a theme made in Studio can show of the shop itself: [name, what it does until it is filled in].
const PARTS = {
  slider: ['Photo slider', 'Until then it shows photos from your shop.'], gallery: ['Photos', 'Until then it shows photos of your products.'], coupon: ['Coupon codes', 'Until then it stays hidden.'],
  videos: ['Videos', 'Until then it stays hidden, or shows the video of the theme.'], questions: ['Questions and answers', 'Until then it answers from your delivery and payment settings.'], 'before-after': ['Before and after', 'Until then it stays hidden.'], story: ['Our story', 'Until then it stays hidden.'],
};
function OwnPart({ id, set, look, config, slug, color, onChange, onOffers }) {
  const [open, setOpen] = useState(false); const [name, until] = PARTS[id]; const full = Boolean(ownPart(id, { mine: { [id]: set } }, { ...config, apps: undefined })); const widget = !full && Boolean(ownPart(id, look, config));
  return (
    <section className={card}>
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-4 sm:px-5 py-3.5 text-left">
        <span className="flex-1"><b className="block text-[15px] text-gray-900">{name}</b><span className="block text-[13px] font-normal text-gray-500 mt-0.5">{full ? 'Filled in' : widget ? 'Filled by your widget' : until}</span></span>
        {full && <Check size={18} className="text-emerald-600 shrink-0" />}<ChevronDown size={18} className={`text-gray-400 shrink-0 transition ${open ? 'rotate-180' : ''}`} /></button></h3>
      {open && <div className="px-3 sm:px-4 pb-4"><AppForm id={id} set={set || {}} put={(change) => onChange({ ...(set || {}), ...change })} slug={slug} config={config} color={color} onOffers={onOffers} /></div>}
    </section>
  );
}

/** The words, photo and colour at the top of the page, for the theme the shop wears (`def`: that theme as it is sold). */
export default function EditLook({ config, look, def, slug, wide, btn, themeColor, busy, onSave, onTry, onCancel, onOffers }) {
  const [title, setTitle] = useState(look.title || '');
  const [photo, setPhoto] = useState(look.photo || '');
  const [color, setColor] = useState(look.color === 'shop' ? 'shop' : '');
  const [own, setOwn] = useState(look.own || {}); const mine = keepOwn(own);
  const draft = { id: look.id, ...(title.trim() ? { title: title.trim() } : {}), ...(photo ? { photo } : {}), ...(color ? { color } : {}), own: mine };
  const shown = lookOf(config, { ...draft, d: look.d, name: look.name });
  const was = JSON.stringify([look.title || '', look.photo || '', look.color === 'shop' ? 'shop' : '', keepOwn(look.own)]);
  const changed = JSON.stringify([title.trim(), photo, color, mine]) !== was;
  const photos = photoChoices(config).slice(0, 24); const rooms = def.fits.includes('hotel');
  // Made in Studio to open with a section of its own: there is no ready top with a line and a photo.
  const top = def.hero?.t !== 'none';
  const usual = heroWords(config, { ...shown, title: '' }).title;
  const pick = (on) => chosen(on, themeColor);

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
      <div className="space-y-4">
        {top && <section className={`${card} p-4 sm:p-5`}>
          <label htmlFor="look-title" className="block text-[15px] font-bold text-gray-900">The big line at the top</label>
          <input id="look-title" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={usual}
            className={`${box} mt-2.5`} />
          <p className="mt-2 text-[13px] text-gray-500">Short is best. Leave it empty to show your {rooms ? 'name' : 'tagline'}.</p>
        </section>}
        {top && photos.length > 0 && (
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
        {look.d && asks(look.d).length + asked(look.d).length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-[16px] font-extrabold text-gray-900 pt-1">Fill in your theme</h3>
            {asked(look.d).length > 0 && <Part><Asked all={asked(look.d)} own={own.asks || {}} onChange={(asks) => setOwn((all) => ({ ...all, asks }))} slug={slug} config={config} color={themeColor} /></Part>}
            {asks(look.d).map((id) => <OwnPart key={id} id={id} set={own[id]} look={shown} config={config} slug={slug} color={themeColor} onOffers={onOffers} onChange={(v) => setOwn((all) => ({ ...all, [id]: v }))} />)}
          </div>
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
