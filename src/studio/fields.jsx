// The settings that many parts share: a colour, space and size, what lies behind, a
// photo, where a button goes, a small icon, YouTube links, steps.
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ImagePlus, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ICONS, isPhoto } from '../looks/design.mjs';
import { ICON, TEAM_PHOTOS } from '../looks/kit.js';
import { youtube } from '../apps/apps.mjs';
import { compressImageFile } from '../utils/imageCompress';
import { uploadProductImage } from '../utils/imageStorage';
import { supabase } from '../lib/supabase';
import { GO_NAMES, PLACE_NAMES, TONE_NAMES, UP_NAMES, WIDTH_NAMES } from './studioLogic.mjs';
import { SCREEN_NAMES } from './pieces.mjs';
import { Colour, Field, Range, Seg, Toggle, Words } from './bits.jsx';

/* ── a group that opens and closes ──────────────────────────────────────── */
// Closed once, closed for every part that is chosen after it.
const shut = new Set();
export function Fold({ title, children }) {
  const [open, setOpen] = useState(!shut.has(title)); const id = useId();
  return (
    <section className="st-fold" data-open={open || undefined}>
      <h3><button type="button" aria-expanded={open} aria-controls={id} onClick={() => { if (open) shut.add(title); else shut.delete(title); setOpen(!open); }}>{title}<ChevronDown size={17} /></button></h3>
      {open && <div id={id}>{children}</div>}
    </section>
  );
}

export function Pick({ label, hint, all, value, onChange }) {
  const id = useId();
  return <div className="st-f"><label htmlFor={id}>{label}{hint && <small> {hint}</small>}</label><select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{all.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></div>;
}
export const GoTo = ({ value, onChange, label = 'Where it goes', none }) => <Pick label={label} all={none ? [['-', none], ...GO_NAMES] : GO_NAMES} value={value} onChange={onChange} />;

/** A slider for a size that is normal until somebody moves it. */
export function Size({ label, value, usual, min = 0, max, step = 4, show, onChange }) {
  const set = value !== undefined;
  return <div className="st-size"><Range label={label} min={min} max={max} step={step} value={value ?? usual} show={(v) => (set ? (show ? show(v) : v) : 'Normal')} onChange={onChange} />{set && <button type="button" className="st-ib" aria-label={`${label}: normal again`} title="Normal again" onClick={() => onChange(undefined)}><RotateCcw size={15} /></button>}</div>;
}

/* ── photos ─────────────────────────────────────────────────────────────── */
const BUCKET = 'product-images';
const addressOf = (file) => supabase.storage.from(BUCKET).getPublicUrl(`${TEAM_PHOTOS}/${file}`).data.publicUrl;
let known = null;                                                               // the team's photos, asked for once
const readAll = async () => {
  const { data, error } = await supabase.storage.from(BUCKET).list(TEAM_PHOTOS, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw new Error('The photos of the team could not be read.');
  return data.map((x) => x.name).filter((x) => isPhoto(`f:${x}`));
};
/** A photo of the shop itself (its cover, a product), or one the team uploaded. none: what "no photo" is called. */
export function PhotoField({ label, value = '', onChange, none }) {
  const own = value.startsWith('f:'); const kind = own ? 'own' : /^p/.test(value) ? 'p' : value; const [open, setOpen] = useState(own);
  const [all, setAll] = useState(known || []); const [busy, setBusy] = useState(false); const [bad, setBad] = useState(''); const file = useRef(null); const now = open ? 'own' : kind;
  useEffect(() => { if (!open || known) return undefined; let alive = true; readAll().then((l) => { known = l; if (alive) setAll(l); }, (e) => { if (alive) setBad(e.message); }); return () => { alive = false; }; }, [open]);
  const take = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBad(''); setBusy(true);
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error('Choose a JPG, PNG or WebP photo.');
      const name = (await uploadProductImage(await compressImageFile(f, { maxDim: 1600 }), TEAM_PHOTOS)).split('/').pop().split('?')[0];
      known = [name, ...(known || [])]; setAll(known); onChange(`f:${name}`);
    } catch (err) { setBad(/upload failed|fetch/i.test(err.message) ? 'The photo could not be saved. Try again.' : err.message); } finally { setBusy(false); }
  };
  const go = (k) => { setOpen(k === 'own'); if (k === 'own') return; onChange(k === 'p' ? 'p1' : k); };
  return (
    <div className="st-f" role="group" aria-label={label}><span aria-hidden="true">{label}</span>
      <Seg label={label} all={[...(none ? [['', none]] : []), ['cover', 'Shop’s cover'], ['p', 'A product'], ['own', 'Our own']]} value={now || (none ? '' : 'cover')} onChange={go} />
      {now === 'p' && <Range label="Which product with a photo" min={1} max={12} value={Number(value.slice(1)) || 1} onChange={(n) => onChange(`p${n}`)} />}
      {now === 'own' && <>
        <div className="st-photos">{all.map((x) => <button key={x} type="button" aria-label={`Photo ${x}`} aria-pressed={value === `f:${x}`} onClick={() => onChange(`f:${x}`)}><img src={addressOf(x)} alt="" loading="lazy" /></button>)}</div>
        <button type="button" className="st-b" disabled={busy} onClick={() => file.current.click()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}{busy ? 'Saving the photo…' : 'Upload a photo'}</button><input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={take} />
        <p className="st-note">Only photos we may use. Every shop with this theme shows the same one.</p></>}
      {bad && <p className="st-warn" role="alert">{bad}</p>}
    </div>
  );
}

/* ── colour, space, background, screen ──────────────────────────────────── */
/** One of the theme's colours, or a colour of its own. tones: what there is to choose here. */
export function ToneField({ tones = TONE_NAMES, tone, col, first, onTone, onCol }) {
  return (
    <div className="st-f" role="group" aria-label="Colour"><span aria-hidden="true">Colour</span>
      <Seg label="Colour" all={onCol ? [...tones, ['own', 'Its own']] : tones} value={col ? 'own' : tone} onChange={(v) => (v === 'own' ? onCol(first) : onTone(v))} />
      {col && <Colour name="Its own colour" hint="The words choose black or white by themselves" value={col} onChange={onCol} />}
    </div>
  );
}
/** Space, height, width and place of a part. put(patch of b, key). */
export function SpaceFold({ b = {}, put, top = 46, low = 46, tall = true }) {
  return (
    <Fold title="Space and size">
      <Size label="Space above" max={240} usual={top} value={b.pt} onChange={(v) => put({ pt: v }, 'pt')} />
      <Size label="Space below" max={240} usual={low} value={b.pb} onChange={(v) => put({ pb: v }, 'pb')} />
      {tall && <Size label="Least height" max={1000} step={20} usual={0} value={b.h || undefined} onChange={(v) => put({ h: v || undefined }, 'h')} />}
      {tall && b.h > 0 && <Field label="Where it stands in that height"><Seg label="Where it stands in that height" all={UP_NAMES} value={b.va || ''} onChange={(v) => put({ va: v })} /></Field>}
      <Field label="How wide"><Seg label="How wide" all={WIDTH_NAMES} value={b.w || ''} onChange={(v) => put({ w: v })} /></Field>
      <Field label="Where the words stand"><Seg label="Where the words stand" all={PLACE_NAMES} value={b.ta || ''} onChange={(v) => put({ ta: v })} /></Field>
      <Size label="Size of the heading" min={0.6} max={1.8} step={0.05} usual={1} value={b.fs} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => put({ fs: v === 1 ? undefined : v }, 'fs')} />
    </Fold>
  );
}
/** A photo behind a part, and how much of it is covered. */
export function BehindFold({ b = {}, put }) {
  return (
    <Fold title="Photo behind it">
      <PhotoField label="Photo" none="None" value={b.bg} onChange={(v) => put({ bg: v, ...(v ? {} : { dk: undefined, light: undefined }) })} />
      {b.bg && <><Range label={b.light ? 'How white over it' : 'How dark over it'} min={0} max={90} step={5} value={b.dk ?? 50} show={(v) => `${v}%`} onChange={(v) => put({ dk: v }, 'dk')} /><Toggle label="White instead of dark" hint="The words on it turn black" on={Boolean(b.light)} onChange={(v) => put({ light: v })} /></>}
    </Fold>
  );
}
export const OnField = ({ value = '', onChange }) => <Field label="Seen on"><Seg label="Seen on" all={SCREEN_NAMES} value={value} onChange={onChange} /></Field>;

/* ── small things ───────────────────────────────────────────────────────── */
export function IconField({ value = '', none, onChange }) {
  return <div className="st-f" role="group" aria-label="Icon"><span aria-hidden="true">Icon</span><div className="st-icons">{none && <button type="button" aria-pressed={!value} onClick={() => onChange('')}>{none}</button>}{ICONS.map((k) => { const I = ICON[k]; return <button key={k} type="button" aria-label={k} title={k} aria-pressed={value === k} onClick={() => onChange(k)}><I size={18} /></button>; })}</div></div>;
}

/** YouTube links: what is pasted becomes the 11 letters of the video. */
export function VideosField({ value = [], max, onChange }) {
  const [text, setText] = useState(''); const [bad, setBad] = useState('');
  const add = (t) => { const y = youtube(t); if (!y) { setBad('That is not a YouTube link.'); return; } setBad(''); setText(''); if (!value.includes(y.id)) onChange([...value, y.id]); };
  return (
    <div className="st-f" role="group" aria-label="Videos"><span aria-hidden="true">Videos</span>
      {value.map((id) => <div key={id} className="st-vid"><img src={`https://i.ytimg.com/vi/${id}/default.jpg`} alt="" /><span>{id}</span><button type="button" className="st-ib" aria-label={`Take video ${id} away`} onClick={() => onChange(value.filter((x) => x !== id))}><Trash2 size={16} /></button></div>)}
      {value.length < max && <form onSubmit={(e) => { e.preventDefault(); add(text); }} className="st-row"><input type="text" aria-label="YouTube link" value={text} placeholder="Paste a YouTube link" onChange={(e) => { setText(e.target.value); setBad(''); }} onPaste={(e) => { const t = e.clipboardData.getData('text'); if (youtube(t)) { e.preventDefault(); add(t); } }} /><button type="submit" className="st-b" disabled={!text.trim()}>Add</button></form>}
      {bad && <p className="st-warn" role="alert">{bad}</p>}
      <p className="st-note">These show in every shop with this theme. Leave it empty and each shop puts its own.</p>
    </div>
  );
}

const FIRST = [{ i: 'heart', t: 'Choose what you like' }, { i: 'pin', t: 'Tell us who and where' }, { i: 'truck', t: 'It comes to you' }];
export function StepsField({ value, max, onChange }) {
  const [at, setAt] = useState(-1);
  if (!value) return <div className="st-f"><p className="st-note">Now it says how an order works, from the shop’s own rules.</p><button type="button" className="st-b" onClick={() => { onChange(FIRST); setAt(0); }}>Write your own steps</button></div>;
  const edit = (i, patch) => onChange(value.map((x, n) => (n === i ? { ...x, ...patch } : x)), `step-${i}-${Object.keys(patch)[0]}`); const go = (i, to) => { const l = [...value]; const [x] = l.splice(i, 1); l.splice(to, 0, x); onChange(l); setAt(to); };
  return (
    <div className="st-f" role="group" aria-label="Steps"><span aria-hidden="true">Steps</span>
      {value.map((x, i) => (
        <div key={i} className="st-step" data-open={at === i || undefined}><div className="st-row"><button type="button" aria-expanded={at === i} onClick={() => setAt(at === i ? -1 : i)}><b>{i + 1}</b><span>{x.t || 'Empty'}</span></button>
          <button type="button" className="st-ib" aria-label={`Move step ${i + 1} up`} disabled={!i} onClick={() => go(i, i - 1)}><ArrowUp size={15} /></button><button type="button" className="st-ib" aria-label={`Move step ${i + 1} down`} disabled={i === value.length - 1} onClick={() => go(i, i + 1)}><ArrowDown size={15} /></button><button type="button" className="st-ib" aria-label={`Take step ${i + 1} away`} onClick={() => { const l = value.filter((_, n) => n !== i); onChange(l.length ? l : undefined); setAt(-1); }}><Trash2 size={15} /></button></div>
          {at === i && <><Words label="What to do" value={x.t} max={40} onChange={(t) => edit(i, { t })} /><Words label="A little more" value={x.s || ''} max={120} rows={2} onChange={(s) => edit(i, { s })} /><IconField none="1, 2, 3" value={x.i} onChange={(v) => edit(i, { i: v })} /></>}
        </div>
      ))}
      {value.length < max && <button type="button" className="st-b" onClick={() => { onChange([...value, { i: 'star', t: 'Next step' }]); setAt(value.length); }}><Plus size={16} />Add a step</button>}
    </div>
  );
}
