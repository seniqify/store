// The left side for what comes and goes: popups and banners, each with its days. And
// for a widget: where it stands, for which shops, and what its owner is asked.
import { useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, PanelTop, Plus, SquareStack, Trash2 } from 'lucide-react';
import { indiaDay } from '../apps/apps.mjs';
import { ICON } from '../looks/kit.js';
import { asked } from '../looks/design.mjs';
import { dayOn } from '../looks/clean.mjs';
import { addBar, addPop, barName, canAddBar, canAddPop, daysText, popName, removeThing } from './build.mjs';
import { BAR_STARTS, POP_STARTS, popFrom } from './starts.mjs';
import { FIT_NAMES, WIDGET_KINDS } from './studioLogic.mjs';
import { BarWire, StartWire } from './wires.jsx';
import { Toggle } from './bits.jsx';
import { Side } from './panels.jsx';

const WHEN = { '': (o) => (o.s === 0 ? 'at once' : `after ${o.s ?? 6} seconds`), half: () => 'half way down', leave: () => 'when somebody leaves', tap: () => 'with a button' };
const AT = { '': 'above everything', under: 'under the header', foot: 'at the foot' };
/** Shows today, is over, or comes later. */
const state = (o) => (!o.from && !o.to ? '' : dayOn(o, indiaDay()) ? 'now' : o.to && !o.yr && o.to < indiaDay() ? 'over' : 'later');

function Item({ name, what, o, on, Icon, onChoose, onRemove }) {
  const st = state(o);
  return <div className="st-it" data-on={on || undefined}><button type="button" aria-pressed={on} onClick={onChoose}><Icon size={17} aria-hidden="true" /><span className="st-cut">{name}<small data-s={st || undefined}>{[what, daysText(o)].filter(Boolean).join(', ')}{st === 'over' ? ': over' : ''}</small></span></button><button type="button" className="st-ib" aria-label={`Take ${name} away`} onClick={onRemove}><Trash2 size={16} /></button></div>;
}

/** Every popup and every banner of a theme, and new ones. */
export function PopsPanel({ d, set, sel, choose }) {
  const [more, setMore] = useState(''); const pops = d.po || [], bars = d.ba || []; const go = (r) => { if (r.key) { set(r.d); choose(r.key, true); setMore(''); } }; const away = (key) => { set(removeThing(d, key)); choose(''); };
  const pick = (kind, all, take, draw) => <div className="st-starts" role="group" aria-label={`A new ${kind}`}>{all.map(([id, name, o]) => <button key={id} type="button" onClick={() => take(id)}>{draw(o)}{name}</button>)}</div>;
  const popPick = pick('popup', POP_STARTS, (id) => go(addPop(d, popFrom(id))), (o) => <StartWire of={{ ...o, bl: o.bl }} />); const barPick = pick('banner', BAR_STARTS, (id) => go(addBar(d, BAR_STARTS.find(([k]) => k === id)[2])), (o) => <BarWire o={o} />);
  return (
    <Side at="panel" title="Popups and banners" text="They come and go by themselves, on the days you give them.">
      <h3 className="st-h3">Popups</h3>
      {pops.length > 0 && <div className="st-list">{pops.map((o, i) => { const key = `pop:${i}`; return <Item key={key} Icon={SquareStack} name={popName(o, i)} what={WHEN[o.when || ''](o)} o={o} on={sel === key} onChoose={() => choose(key, true)} onRemove={() => away(key)} />; })}</div>}
      {pops.length === 0 || more === 'pop' ? popPick : canAddPop(d) ? <button type="button" className="st-b" onClick={() => setMore('pop')}><Plus size={16} />Another popup</button> : <p className="st-note">Four popups is the most.</p>}
      <h3 className="st-h3">Banners</h3>
      {bars.length > 0 && <div className="st-list">{bars.map((o, i) => { const key = `bar:${i}`; return <Item key={key} Icon={PanelTop} name={barName(o, i)} what={AT[o.at || '']} o={o} on={sel === key} onChoose={() => choose(key, true)} onRemove={() => away(key)} />; })}</div>}
      {bars.length === 0 || more === 'bar' ? barPick : canAddBar(d) ? <button type="button" className="st-b" onClick={() => setMore('bar')}><Plus size={16} />Another banner</button> : <p className="st-note">Six banners is the most.</p>}
      <p className="st-note"><CalendarDays size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> A section of the page can have days too: choose it, then “On which days”. With “Look at a day”, above the page, you see what a customer sees then.</p>
    </Side>
  );
}

/** A widget: where it stands, for which shops, what its owner fills in. */
export function WidgetPanel({ d, set, choose }) {
  const all = asked(d); const [, name, what] = WIDGET_KINDS.find(([k]) => k === d.wid); const fit = (k, on) => { const fits = FIT_NAMES.map(([x]) => x).filter((x) => (x === k ? on : d.fits.includes(x))); if (fits.length) set({ ...d, fits }); };
  const KIND = { head: 'words', text: 'lines', list: 'lines', icon: 'words', btn: 'words', photo: 'a photo', product: 'a product', video: 'a YouTube link', clock: 'a day', bar: 'words' }; const I = ICON.tick;
  return (
    <Side at="panel" title="This widget" text={`${name}. ${what}.`}>
      <div className="st-f" role="group" aria-label="For which shops"><h3 className="st-h3">For which shops</h3>{d.wid === 'product' ? <p className="st-note">Only shops with products have a page for each product.</p> : FIT_NAMES.map(([k, n]) => <Toggle key={k} label={n} on={d.fits.includes(k)} disabled={d.fits.length === 1 && d.fits[0] === k} onChange={(v) => fit(k, v)} />)}</div>
      <Toggle label="The owner chooses the days" hint="From and until when it shows, with every festival to pick" on={Boolean(d.days)} onChange={(v) => { const rest = { ...d }; delete rest.days; set(v ? { ...rest, days: true } : rest); }} />
      <h3 className="st-h3">What the owner fills in</h3>
      {all.length > 0 && <ol className="st-asks">{all.map((a) => <li key={a.id}><I size={16} aria-hidden="true" /><span>{a.ask}<small>They give {KIND[a.p]}</small></span></li>)}</ol>}
      <p className="st-note">{all.length ? 'In the order they are asked.' : 'Nothing yet: every shop shows the same words.'} Choose a block and switch on “The owner fills this in”. Yours stays until they do.</p>
      {d.wid === 'pop' && <button type="button" className="st-b" onClick={() => choose('w-pop:0', true)}><ArrowUp size={16} />When and how it opens</button>}{d.wid === 'bar' && <button type="button" className="st-b" onClick={() => choose('w-bar:0', true)}><ArrowDown size={16} />Its words and its place</button>}
    </Side>
  );
}
