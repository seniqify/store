// The left side of the editor: one panel for each thing in the rail. `d` is the
// design, `set(next, key)` changes it; changes with the same key are one step of undo.
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, CalendarDays, Check, GripVertical, Package, Plus, RotateCcw, Save, ShoppingCart, Shuffle, Trash2, TriangleAlert } from 'lucide-react';
import { ADD, ago, BUTTON_NAMES, CARD_NAMES, checks, CHIP_NAMES, COLOURS, HEAD_FONTS, headFont, HEADING_NAMES, canAdd, isPage, mayHave, move, order, PAIRS, PALETTES, partName, remove, surprise, takes, TEXT_FONTS, withColours, withFonts } from './studioLogic.mjs';
import { areaOf } from './pieces.mjs';
import { daysText } from './build.mjs';
import { COL_STARTS, FREE_STARTS, sectionFrom } from './starts.mjs';
import { useRows } from './made.js';
import { Colour, Field, Pics, Range, Seg, Toggle, Words } from './bits.jsx';
import { StartWire } from './wires.jsx';
import Wire from './wires.jsx';

export const Side = ({ at, title, text, children, idle }) => <section className="st-side" data-at={at} data-idle={idle || undefined} aria-label={title}><header><div><h2>{title}</h2>{text && <p>{text}</p>}</div></header><div className="st-body">{children}</div></section>;
const Panel = (p) => <Side at="panel" {...p} />;

/* ── the order of the page ─────────────────────────────────────────────── */
export function PagePanel({ d, set, sel, choose, here, shop, onOpen }) {
  const rows = order(d);
  const go = (key, to) => { const r = move(d, key, to); set(r.d); choose(r.key); };
  const at = (key) => rows.findIndex((r) => r.key === key);
  const { row, grip } = useRows(go); const whole = !isPage(d) && !d.wid;
  const fixed = (key) => <div className="st-it" data-fixed="" data-on={sel === key || (areaOf(sel) && areaOf(sel) === areaOf(key)) || undefined}><button type="button" aria-pressed={sel === key} onClick={() => choose(key, true)}><Wire k={key === 'hero' ? `hero-${d.hero.t}` : key} />{partName(d, key)}</button></div>;
  return (
    <Panel title={d.wid ? 'In the widget' : 'Page'} text="Click a part to change it. Drag to move it.">
      <div className="st-list">
        {whole && <>{fixed('header')}{fixed('hero')}</>}{isPage(d) && <div className="st-it" data-fixed=""><span className="st-cut" style={{ padding: '0 8px' }}>The top of the ready page</span></div>}
        {rows.map((r, i) => {
          const name = partName(d, r.key); const days = daysText(r.o?.b || undefined); const empty = r.o && !days && takes(r.o.t, 'edge') && !r.o.b?.on && here.length > 0 && !here.includes(r.key);
          return (
            <div key={`${r.key}${r.o?.t || ''}`} className="st-it" data-on={sel === r.key || undefined} {...row(r.key, i)}>
              <span className="st-grip" aria-hidden="true" {...grip(r.key, i)}><GripVertical size={17} /></span>
              <button type="button" aria-pressed={sel === r.key} onClick={() => choose(r.key, true)}><Wire k={r.o?.t || 'products'} /><span>{name}{empty && <small>{shop} has nothing for it</small>}{days && <small data-s="now"><CalendarDays size={13} /> {days}</small>}</span></button>
              <button type="button" className="st-ib" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => go(r.key, at(r.key) - 1)}><ArrowUp size={16} /></button>
              <button type="button" className="st-ib" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => go(r.key, at(r.key) + 1)}><ArrowDown size={16} /></button>
              {r.o ? <button type="button" className="st-ib" aria-label={`Take ${name} away`} onClick={() => { set(remove(d, r.key)); choose(''); }}><Trash2 size={16} /></button> : <span style={{ width: 30 }} />}
            </div>
          );
        })}
        {whole && fixed('footer')}
      </div>
      {d.wid && !rows.length && <p className="st-note">Nothing in it yet. Press Add, at the left.</p>}
      <p className="st-note">{isPage(d) ? 'Sections above the list come before it, the others after it. What the ready page shows by itself can be switched off at the right, when nothing is chosen.' : 'A section with nothing to show stays hidden on a shop until it has something.'}</p>
      {onOpen && <div className="st-f" role="group" aria-label="What opens from it"><h3 className="st-h3">What opens from it</h3><div className="st-two"><button type="button" className="st-b" onClick={() => onOpen('product')}><Package size={16} />Product page</button><button type="button" className="st-b" onClick={() => onOpen('cart')}><ShoppingCart size={16} />Cart</button></div></div>}
    </Panel>
  );
}

/** What can be added: to the page, or (`to`) under a product. */
export function AddPanel({ d, onAdd, to = '', onBack }) {
  const [which, setWhich] = useState(''); const full = !canAdd(d, 'cols', to); const all = which === 'cols' ? COL_STARTS : FREE_STARTS;
  const own = (
    <div className="st-f" role="group" aria-label="Build it yourself"><h3 className="st-h3">Build it yourself</h3>
      <div className="st-grid" data-n="2">{[['cols', 'Rows and columns'], ['free', 'Free canvas']].map(([t, name]) => <button key={t} type="button" disabled={full} aria-expanded={which === t} aria-pressed={which === t} onClick={() => setWhich(which === t ? '' : t)}><Wire k={t} />{name}</button>)}</div>
      {which && <div className="st-starts" role="group" aria-label="Start with">{all.map(([id, name, o]) => <button key={id} type="button" onClick={() => onAdd(which, sectionFrom(which, id))}><StartWire of={o} />{name}</button>)}</div>}</div>
  );
  return (
    <Panel title="Add" text={to ? 'It comes under the product, the same for every product.' : 'It comes after the part you chose.'}>
      {onBack && <button type="button" className="st-b" data-k="small" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={onBack}><ArrowLeft size={15} />The product page</button>}
      {own}
      {ADD.map(([group, all]) => [group, all.filter(([t]) => mayHave(d, t, to) && !['cols', 'free'].includes(t))]).filter(([, list]) => list.length).map(([group, list]) => (
        <div key={group} className="st-f" role="group" aria-label={group}><h3 className="st-h3">{group}</h3>
          <div className="st-grid" data-n="2">{list.map(([t, name, what]) => { const may = canAdd(d, t, to); return <button key={t} type="button" disabled={!may} title={what} onClick={() => onAdd(t)}><Wire k={t} />{name}{!may && <small style={{ color: 'var(--mu)', fontWeight: 500 }}>On the page</small>}</button>; })}</div></div>
      ))}
    </Panel>
  );
}

/* ── the look ───────────────────────────────────────────────────────────── */
export function ColourPanel({ d, set }) {
  const same = (c) => COLOURS.every(([k]) => c[k] === d.c[k]); const bad = checks(d).filter((x) => x.fix);
  return (
    <Panel title="Colours" text={d.dark ? 'A dark theme, all the way to the order.' : 'Used on every page, also in the cart.'}>
      <button type="button" className="st-b" data-wide="" onClick={() => set(surprise(d))}><Shuffle size={17} />Surprise me</button>
      <div className="st-list" style={{ gap: 12 }}>{COLOURS.map(([k, name, hint]) => <Colour key={k} name={name} hint={hint} value={d.c[k]} onChange={(v) => set(withColours(d, { ...d.c, [k]: v }), `c-${k}`)} />)}</div>
      {bad.map((x) => <div key={x.text} className="st-warn" role="status">{x.text}.<br /><button type="button" className="st-b" data-k="small" style={{ marginTop: 8 }} onClick={() => set(x.fix)}>Put it right</button></div>)}
      <h3 className="st-h3">Ready colours</h3>
      <div className="st-grid" data-n="2">{PALETTES.map((p) => <button key={p.name} type="button" className="st-pal" aria-pressed={same(p.c)} onClick={() => set(withColours(d, { ...p.c }))}><i aria-hidden="true">{['br', 'ac', 'bg', 'sf', 'ink'].map((k) => <u key={k} style={{ background: p.c[k] }} />)}</i>{p.name}</button>)}</div>
      <Toggle label="A shop may use its own colour" hint="The owner can choose it in the App store" on={d.shop} onChange={(v) => set({ ...d, shop: v })} />
    </Panel>
  );
}

const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,&’';
// Every kind of letter in the list, loaded once, only the letters a sample needs.
function useSamples() {
  useEffect(() => {
    if (document.getElementById('pl-studio-fonts')) return;
    const all = [...new Map([...HEAD_FONTS.flatMap(([, l]) => l), ...TEXT_FONTS].map((x) => [x.f, x])).values()].filter((x) => x.f !== 'Inter');
    const q = all.map(({ f, ws, opsz }) => { const w = ws.includes(700) ? 700 : ws[ws.length - 1]; return `family=${f.replace(/ /g, '+')}${ws.length === 1 && w === 400 ? '' : opsz ? `:opsz,wght@${opsz},${w}` : `:wght@${w}`}`; });
    for (let i = 0; i < q.length; i += 20) document.head.appendChild(Object.assign(document.createElement('link'), { id: i ? '' : 'pl-studio-fonts', rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${q.slice(i, i + 20).join('&')}&text=${encodeURIComponent(LATIN)}&display=swap` }));
  }, []);
}
export function LetterPanel({ d, set, shop }) {
  useSamples();
  const [only, setOnly] = useState(false); const name = shop || 'Your shop'; const has = headFont(d.fh) || { ws: [d.hw] }; const fit = (x) => !only || x.mr;
  return (
    <Panel title="Letters" text="One for headings, one for everything else.">
      <div className="st-list">{PAIRS.map((p) => <button key={p.name} type="button" className="st-pair" aria-pressed={p.fh === d.fh && p.fb === d.fb} onClick={() => set(withFonts(d, p))}><b style={{ fontFamily: `'${p.fh}'`, fontWeight: p.hw === 400 ? 400 : 700, fontSize: 22 * p.hs, textTransform: p.hc }}>{p.name}</b><small style={{ fontFamily: `'${p.fb}'` }}>{p.fh}, with {p.fb}</small></button>)}</div>
      <h3 className="st-h3">Or choose each one</h3>
      <Range label="Size of the headings" min={0.7} max={1.5} step={0.02} value={d.hs} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ ...d, hs: v }, 'hs')} />
      {has.ws.length > 1 && <Field label="How heavy"><Seg label="How heavy" all={has.ws.map((w) => [w, { 400: 'Thin', 500: 'Normal', 600: 'Firm', 700: 'Bold', 800: 'Heavy' }[w]])} value={d.hw} onChange={(v) => set(withFonts(d, { hw: v }))} /></Field>}
      <Toggle label="Headings in capitals" on={d.hc === 'uppercase'} onChange={(v) => set({ ...d, hc: v ? 'uppercase' : 'none' })} />
      <Toggle label="Only letters that have Marathi" on={only} onChange={setOnly} />
      {HEAD_FONTS.map(([group, list]) => list.some(fit) && <div key={group} className="st-f" role="group" aria-label={`Headings, ${group}`}><span aria-hidden="true">{group}</span><div className="st-list">{list.filter(fit).map((x) => <button key={x.f} type="button" className="st-font" aria-pressed={x.f === d.fh} onClick={() => set(withFonts(d, { fh: x.f }))}><b style={{ fontFamily: `'${x.f}'`, fontWeight: x.ws.includes(700) ? 700 : x.ws.at(-1) }}>{name}</b><small>{x.f}</small></button>)}</div></div>)}
      <div className="st-f" role="group" aria-label="All other words"><span aria-hidden="true">All other words</span><div className="st-list">{TEXT_FONTS.filter(fit).map((x) => <button key={x.f} type="button" className="st-font" aria-pressed={x.f === d.fb} onClick={() => set(withFonts(d, { fb: x.f }))}><b style={{ fontFamily: `'${x.f}'`, fontSize: 17 }}>Cash on delivery</b><small>{x.f}</small></button>)}</div></div>
    </Panel>
  );
}

export function ShapePanel({ d, set }) {
  return (
    <Panel title="Shapes" text="Corners, headings and buttons.">
      <Range label="Corners of photos" min={0} max={40} value={d.r} onChange={(v) => set({ ...d, r: v }, 'r')} />
      <Range label="Corners of buttons" min={0} max={30} value={Math.min(30, d.rb)} show={(v) => (v === 30 ? 'Round' : v)} onChange={(v) => set({ ...d, rb: v === 30 ? 99 : v }, 'rb')} />
      {!isPage(d) && <>
        <Field label="Headings of the sections"><Seg label="Headings of the sections" all={HEADING_NAMES} value={d.heads} onChange={(v) => set({ ...d, heads: v })} /></Field>
        <Field label="Buttons"><Seg label="Buttons" all={BUTTON_NAMES} value={d.btn} onChange={(v) => set({ ...d, btn: v })} /></Field>
        <Field label="Categories over the products"><Seg label="Categories over the products" all={CHIP_NAMES} value={d.chips} onChange={(v) => set({ ...d, chips: v })} /></Field>
      </>}
    </Panel>
  );
}

export function CardPanel({ d, set, onOpen }) {
  return (
    <Panel title="Products" text="How each product looks, everywhere on the page.">
      <Field label="Card"><Pics label="Card" kind="card" all={CARD_NAMES} value={d.card} onChange={(v) => set({ ...d, card: v })} /></Field>
      <Field label="Shape of the photo"><Pics label="Shape of the photo" kind="ratio" n={2} all={[['1/1', 'Square'], ['4/5', 'Tall'], ['3/4', 'Taller'], ['4/3', 'Wide']]} value={d.ratio} onChange={(v) => set({ ...d, ratio: v })} /></Field>
      {!['hard', 'box'].includes(d.card) && <Field label="Cut of the photo"><Pics label="Cut of the photo" kind="cut" all={[['', 'Straight'], ['arch', 'Arch'], ['round', 'Round']]} value={d.cut} onChange={(v) => set({ ...d, cut: v })} /></Field>}
      <Field label="Name and price"><Seg label="Name and price" all={[['left', 'At the left'], ['center', 'In the middle']]} value={d.align} onChange={(v) => set({ ...d, align: v })} /></Field>
      <Field label="Letters of the name"><Seg label="Letters of the name" all={[['', 'Like headings'], ['text', 'Like text']]} value={d.names} onChange={(v) => set({ ...d, names: v })} /></Field>
      <Field label="In one row on a computer"><Seg label="In one row on a computer" all={[[3, '3'], [4, '4'], [5, '5']]} value={d.cols} onChange={(v) => set({ ...d, cols: v })} /></Field>
      <Field label="Space between them"><Seg label="Space between them" all={[['close', 'Little'], ['', 'Normal'], ['airy', 'A lot']]} value={d.gap} onChange={(v) => set({ ...d, gap: v })} /></Field>
      <Toggle label="Photos fill their frame" hint="Off: the whole photo is seen, with space round it" on={Boolean(d.fill)} onChange={(v) => set({ ...d, fill: v })} />
      <Toggle label="Show the unit" hint="1 kg, 500 ml, 1 pair" on={d.unit} onChange={(v) => set({ ...d, unit: v })} />
      <p className="st-note">A tap on a product opens its own page.</p><button type="button" className="st-b" onClick={onOpen}><Package size={16} />Change the product page</button>
    </Panel>
  );
}

/* ── for the App store, and what was kept ──────────────────────────────── */
export function StorePanel({ doc, write }) {
  const it = doc.d.wid ? ['Size guide', 'Clothes and shoes', 'A small card under the button that helps to choose the size.', ['Fewer wrong sizes come back', 'Your own words in it', 'Only where you want it', ''], 'shirt, shoe, dress'] : ['Chandni', 'Silver and gifts', 'A quiet night sky, with your photos as the only light in it.', ['Your best photo in an arch', 'Round photos for your categories', 'Your shop name large at the end', ''], 'silver, gift, perfume'];
  const gives = [...doc.gives, '', '', '', ''].slice(0, 4);
  return (
    <Panel title="For the store" text="What an owner reads before buying it.">
      <Words label="Name" value={doc.name} max={40} placeholder={it[0]} onChange={(v) => write({ name: v }, 'name')} />
      <Words label="For which shops" value={doc.suits} max={60} placeholder={it[1]} onChange={(v) => write({ suits: v }, 'suits')} />
      <Words label="What it is" hint="in a sentence or two" rows={4} value={doc.about} max={400} placeholder={it[2]} onChange={(v) => write({ about: v }, 'about')} />
      <div className="st-f"><span>What the shop gets <small>two to four things</small></span>{gives.map((g, i) => <input key={i} type="text" aria-label={`What the shop gets, ${i + 1}`} value={g} maxLength={80} placeholder={it[3][i]} onChange={(e) => write({ gives: gives.map((x, n) => (n === i ? e.target.value : x)) }, `gives-${i}`)} />)}</div>
      <Words label="Show it first to shops with" hint="words in their name or type, with commas" value={doc.match} max={300} placeholder={it[4]} onChange={(v) => write({ match: v }, 'match')} />
    </Panel>
  );
}

export function HistoryPanel({ theme, busy, onKeep, onBring }) {
  const [label, setLabel] = useState('');
  return (
    <Panel title="Kept" text="Every version you keep, and every one that was sold.">
      <form className="st-f" onSubmit={(e) => { e.preventDefault(); onKeep(label.trim()); setLabel(''); }}><label htmlFor="st-keep">Keep the page as it is now</label><input id="st-keep" type="text" value={label} maxLength={80} placeholder="With the round photos" onChange={(e) => setLabel(e.target.value)} /><button type="submit" className="st-b" disabled={busy}><Save size={16} />Keep it</button></form>
      <div className="st-list">{(theme?.versions || []).map((v) => (
        <div key={v.id} className="st-it" style={{ padding: '8px 8px 8px 12px' }}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontWeight: 600 }}>{v.kind === 'live' ? `Sold as version ${v.version}` : v.label || 'Kept'}</b><span className="st-note" style={{ display: 'block' }}>{ago(v.at)}{v.by ? `, ${v.by}` : ''}</span></span>
          <button type="button" className="st-b" data-k="small" onClick={() => onBring(v)}><RotateCcw size={15} />Bring back</button></div>
      ))}</div>
      {!theme?.versions?.length && <p className="st-note">Nothing yet. Keep one before you try something big.</p>}
    </Panel>
  );
}

/** What the design is like, when nothing on the page is chosen. */
export function Checks({ d, set, onAdd }) {
  return (
    <>
      <div className="st-list" style={{ gap: 11 }}>{checks(d).map((x) => <div key={x.text} className="st-chk" data-bad={!x.ok || undefined}>{x.ok ? <Check size={17} /> : <TriangleAlert size={17} />}<span>{x.text}</span>{x.fix && <button type="button" className="st-b" data-k="small" onClick={() => set(x.fix)}>Put it right</button>}</div>)}</div>
      {!d.wid && <><button type="button" className="st-b" data-wide="" onClick={() => set(surprise(d))}><Shuffle size={17} />Surprise me</button>
      <p className="st-note">{isPage(d) ? 'Another set of colours, letters and corners.' : 'Another top, other colours, letters and shapes. Your sections stay.'} Undo brings the old one back.</p></>}
      {onAdd && <button type="button" className="st-b" data-wide="" onClick={onAdd}><Plus size={17} />Add a section</button>}
    </>
  );
}
