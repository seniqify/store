// The right side of the editor: the settings of the part that was clicked.
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { ANN_NAMES, countOf, DECO_NAMES, EDGE_NAMES, FOOTER_NAMES, HEADER_NAMES, HERO_NAMES, heroTakes, isPage, LINE_NAMES, move, order, partAt, partName, remove, sectionName, setPart, takes, TONE_NAMES } from './studioLogic.mjs';
import { Field, Pics, Range, Seg, Words } from './bits.jsx';
import { Checks, Side } from './panels.jsx';

const Insp = (p) => <Side at="insp" {...p} />;
const TITLE_OF = { loved: 'Most loved', rail: 'Most loved', budget: 'Shop by budget', top5: 'Five best sellers', saving: 'Biggest saving today', deals: 'Lower prices now', visit: 'Visit our shop', say: 'The shop’s tagline', band: 'The shop’s tagline' };

export default function Inspector({ d, set, sel, choose, onAdd }) {
  if (isPage(d)) return <Insp title="This page" idle text="A ready page for services or rooms. You change its colours, letters and corners."><Checks d={d} set={set} /></Insp>;
  const o = partAt(d, sel); const name = partName(d, sel);

  if (sel === 'header') {
    return (
      <Insp title="Header" text="It stays at the top while the page moves.">
        <Pics label="Header" kind="header" n={2} all={HEADER_NAMES} value={d.header} onChange={(v) => set({ ...d, header: v })} />
        <Field label="The strip above it"><Seg label="The strip above it" all={ANN_NAMES} value={d.ann} onChange={(v) => set({ ...d, ann: v })} /></Field>
        {d.header === 'split' && !['case', 'pages'].includes(d.hero.t) && <p className="st-note">It is see-through only over “Photo fills the screen” and “Three tall photos”.</p>}
      </Insp>
    );
  }
  if (sel === 'hero') {
    const h = d.hero; const put = (patch, key) => set({ ...d, hero: Object.fromEntries(Object.entries({ ...h, ...patch }).filter(([, v]) => v)) }, key);
    return (
      <Insp title="Top" text="The first thing a customer sees. Words and photo are the shop’s own.">
        <Pics label="Top" kind="hero" all={Object.entries(HERO_NAMES).map(([t, [n]]) => [t, n])} value={h.t} onChange={(t) => put({ t, ...Object.fromEntries(['tone', 'edge', 'deco', 'side'].filter((k) => !heroTakes(t, k)).map((k) => [k, ''])) })} />
        {heroTakes(h.t, 'tone') && <Field label="Colour"><Seg label="Colour" all={TONE_NAMES} value={h.tone || ''} onChange={(v) => put({ tone: v })} /></Field>}
        {heroTakes(h.t, 'deco') && <Field label="Pattern"><Seg label="Pattern" all={DECO_NAMES} value={h.deco || ''} onChange={(v) => put({ deco: v })} /></Field>}
        {heroTakes(h.t, 'edge') && <Field label="Edge under it"><Pics label="Edge under it" kind="edge" all={EDGE_NAMES} value={h.edge || ''} onChange={(v) => put({ edge: v })} /></Field>}
        {heroTakes(h.t, 'side') && <Field label="Photo on a computer"><Seg label="Photo on a computer" all={[['', 'At the right'], ['left', 'At the left']]} value={h.side || ''} onChange={(v) => put({ side: v })} /></Field>}
        <Words label="Words on the button" value={h.go || ''} max={28} placeholder="Shop now" onChange={(v) => put({ go: v }, 'go')} />
      </Insp>
    );
  }
  if (sel === 'products') return <Insp title="All products" text="The whole list, with the categories over it. How each product looks is under Products, at the left."><Words label="Heading" value={d.list} max={40} placeholder="All products" onChange={(v) => set({ ...d, list: v }, 'list')} /></Insp>;
  if (sel === 'footer') {
    return (
      <Insp title="Footer" text="Address, hours and links of the shop.">
        <Pics label="Footer" kind="footer" all={FOOTER_NAMES} value={d.footer} onChange={(v) => set({ ...d, footer: v })} />
        <Field label="Colour"><Seg label="Colour" all={[['', d.footer === 'bigname' ? 'Dark' : 'The page'], ...TONE_NAMES.slice(1).filter(([v]) => v !== 'dark' || d.footer !== 'bigname')]} value={d.foot} onChange={(v) => set({ ...d, foot: v })} /></Field>
      </Insp>
    );
  }
  if (o) {
    const put = (patch, key) => set(setPart(d, sel, patch), key && `${sel}-${key}`); const n = countOf(o.t); const rows = order(d); const i = rows.findIndex((r) => r.key === sel); const go = (to) => { const r = move(d, sel, to); set(r.d); choose(r.key, true); };
    return (
      <Insp title={name}>
        {takes(o.t, 'k') && <Field label="Shape"><Seg label="Shape" all={LINE_NAMES} value={o.k} onChange={(v) => put({ k: v })} /></Field>}
        {takes(o.t, 'title') && <Words label={o.t === 'say' || o.t === 'band' ? 'The words' : 'Heading'} rows={o.t === 'say' ? 3 : undefined} value={o.title || ''} max={60} placeholder={TITLE_OF[o.t] || 'Shop by category'} onChange={(v) => put({ title: v }, 'title')} />}
        {n && <Range label={o.t === 'rows' ? 'How many rows' : 'How many'} min={n[0]} max={n[1]} value={o.n || { loved: 4, rows: 3 }[o.t] || 8} onChange={(v) => put({ n: v }, 'n')} />}
        {takes(o.t, 'pill') && <Field label="Buttons"><Seg label="Buttons" all={[['', 'Boxes'], [true, 'Round']]} value={o.pill || ''} onChange={(v) => put({ pill: v })} /></Field>}
        <Field label="Colour"><Seg label="Colour" all={o.t === 'top5' ? [['', 'Second'], ...TONE_NAMES.slice(1, 4)] : o.t === 'star' ? [['', d.dark ? 'Soft' : 'Dark'], ...TONE_NAMES.slice(1).filter(([v]) => v !== (d.dark ? 'soft' : 'dark'))] : o.t === 'band' ? [['', 'Photo only'], ...TONE_NAMES.slice(1)] : o.t === 'ticker' ? [['', 'Dark'], ...TONE_NAMES.slice(1).filter(([v]) => v !== 'dark')] : TONE_NAMES} value={o.tone || ''} onChange={(v) => put({ tone: v })} /></Field>
        {takes(o.t, 'deco') && o.t !== 'band' && <Field label="Pattern"><Seg label="Pattern" all={DECO_NAMES} value={o.deco || ''} onChange={(v) => put({ deco: v })} /></Field>}
        {takes(o.t, 'edge') && <Field label="Edge under it"><Pics label="Edge under it" kind="edge" all={EDGE_NAMES} value={o.edge || ''} onChange={(v) => put({ edge: v })} /></Field>}
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
          <button type="button" className="st-b" aria-label={`Move ${sectionName(o.t)} up`} disabled={i === 0} onClick={() => go(i - 1)}><ArrowUp size={16} /></button><button type="button" className="st-b" aria-label={`Move ${sectionName(o.t)} down`} disabled={i === rows.length - 1} onClick={() => go(i + 1)}><ArrowDown size={16} /></button>
          <span style={{ flex: 1 }} /><button type="button" className="st-b" data-k="bad" onClick={() => { set(remove(d, sel)); choose(''); }}><Trash2 size={16} />Take away</button>
        </div>
      </Insp>
    );
  }
  return <Insp title="Click anything on the page" text="Its settings open here." idle><Checks d={d} set={set} onAdd={onAdd} /></Insp>;
}
