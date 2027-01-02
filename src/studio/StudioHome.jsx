// Studio's first screen: every theme and every widget the team is making or has made,
// and a new one.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, LogOut, Plus, Trash2, Users } from 'lucide-react';
import ThemePreview from '../components/manage/appstore/ThemePreview.jsx';
import { adminSignOut } from '../admin/adminService.js';
import { lookOf, LOOKS } from '../looks/looks.mjs';
import { fetchStore } from '../utils/storeService.js';
import { ago, docFrom, emptyDoc, FIT_NAMES, isWidget, kindOf, newId, SHOPS, WIDGET_KINDS, widgetDoc } from './studioLogic.mjs';
import { widgetFrom, WIDGET_STARTS } from './starts.mjs';
import Wire, { BarWire, StartWire } from './wires.jsx';
import { studioDelete, studioHome, studioPeople, studioPerson, studioSave } from './studioService.js';
import { Seg, Toggle, Win } from './bits.jsx';

const KINDS = [['product', 'For shops'], ['service', 'For services'], ['hotel', 'For hotels']];
const JOB = { owner: 'Owner', admin: 'Admin', support: 'Admin app, support', finance: 'Admin app, finance', viewer: 'Admin app, viewer', manager: 'Sales manager', caller: 'Calling', field: 'Field', ads: 'Ads and leads' };

// Our sample shops, one for each kind: their photos fill the small pictures.
function useShops() {
  const [shops, setShops] = useState({});
  useEffect(() => { let alive = true; for (const [k] of KINDS) fetchStore(SHOPS[k][0][0]).then((c) => { if (alive && c) setShops((s) => ({ ...s, [k]: c.config || c })); }, () => {}); return () => { alive = false; }; }, []);
  return shops;
}
function Small({ shops, kind, look, height = 470 }) {
  const config = shops[kind]; const k = config && lookOf(config, look);
  return k ? <ThemePreview config={config} look={k} height={height} /> : <div style={{ aspectRatio: `390 / ${height}`, background: '#1a2620' }} />;
}

/** A widget as a small drawing: what is in it, and where it stands. */
function WidgetWire({ d }) { const o = d.wid === 'pop' ? d.po[0] : d.wid === 'bar' ? d.ba[0] : d.top[0]; return <div className="st-wpic">{d.wid === 'bar' ? <BarWire o={o} /> : o && (o.bl || o.rows || o.th) ? <StartWire of={o} /> : <Wire k={o?.t || 'text'} />}</div>; }
const fitText = (d) => (d.fits.length === FIT_NAMES.length ? 'Every shop' : FIT_NAMES.filter(([k]) => d.fits.includes(k)).map(([, n]) => n).join(', '));

export default function StudioHome({ me, path }) {
  const go = useNavigate(); const [query, setQuery] = useSearchParams(); const widgets = query.has('widgets'); const word = widgets ? 'widget' : 'theme'; const shops = useShops(); const [list, setList] = useState(null); const [err, setErr] = useState(''); const [win, setWin] = useState(null); const [busy, setBusy] = useState(false);
  const read = useCallback(() => studioHome().then((l) => { setErr(''); setList(l); }, (e) => { setErr(e.message); setList((l) => l || []); }), []);
  useEffect(() => { read(); }, [read]);
  const start = async (doc) => { setBusy(true); setErr(''); const id = newId(undefined, doc.d.wid ? 'sw' : 'st'); try { await studioSave(id, 0, doc); go(path(`t/${id}`)); } catch (e) { setErr(e.message); setBusy(false); setWin(null); } };
  const throwAway = async (t) => { setBusy(true); setErr(''); try { await studioDelete(t.id); await read(); } catch (e) { setErr(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`); } finally { setBusy(false); setWin(null); } };
  const shown = list && list.filter((t) => isWidget(t.draft.d) === widgets);
  const tag = (t) => (t.version === 0 ? ['', 'Draft'] : !t.on_sale ? ['', 'Out of the store'] : t.changed ? ['new', `Newer than version ${t.version}`] : ['ok', `In the store, ₹${(t.price / 100).toLocaleString('en-IN')}`]);

  return (
    <div className="plst st-home">
      <header className="st-top" style={{ height: 64 }}>
        <span className="st-logo" aria-hidden="true">PL</span><b style={{ fontSize: 17, fontWeight: 800 }}>PocketLink Studio</b><span style={{ flex: 1 }} />
        {me.people && <button type="button" className="st-b" onClick={() => setWin({ k: 'people' })}><Users size={17} />Who can use it</button>}
        <span className="st-note">{me.name}</span><button type="button" className="st-ib" aria-label="Sign out" title="Sign out" onClick={() => adminSignOut()}><LogOut size={18} /></button>
      </header>
      <main className="st-wrap">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginBottom: 22 }}>
          <div style={{ flex: 1, minWidth: 240 }}><h1 style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.2 }}>{widgets ? 'Widgets' : 'Themes'}</h1><p className="st-note">{widgets ? 'A part that a shop adds to the theme it has. ' : ''}Made here, tested on our own shops, then sold in the App store.</p></div>
          <Seg label="Show" all={[[false, 'Themes'], [true, 'Widgets']]} value={widgets} onChange={(v) => setQuery(v ? { widgets: '' } : {}, { replace: true })} />
          <button type="button" className="st-b" data-k="main" onClick={() => setWin({ k: 'new' })}><Plus size={18} />New {word}</button>
        </div>
        {err && <div className="st-warn" role="alert" style={{ marginBottom: 18 }}>{err}</div>}
        {!list && <p className="st-note" role="status">Opening…</p>}
        {shown?.length === 0 && !err && <div className="st-card" style={{ padding: 44, alignItems: 'center', textAlign: 'center', gap: 12 }}><FilePlus2 size={34} style={{ color: '#34d399' }} /><p style={{ color: 'var(--tx)', fontSize: 16, fontWeight: 600 }}>No {word} yet</p><p>{widgets ? 'A popup, a banner, something under every product, or a section of your own.' : `Start from an empty page, or from one of the ${Object.keys(LOOKS).length} ready themes.`}</p><button type="button" className="st-b" data-k="main" onClick={() => setWin({ k: 'new' })}>Make the first one</button></div>}
        <div className="st-cards">
          {(shown || []).map((t) => { const [k, text] = tag(t); const kind = kindOf(t.draft.d); return (
            <article key={t.id} className="st-card">{widgets ? <WidgetWire d={t.draft.d} /> : <Small shops={shops} kind={kind} look={{ id: t.id, d: t.draft.d }} />}
              <div><h3><Link to={path(`t/${t.id}`)} style={{ color: 'inherit', textDecoration: 'none' }}>{t.draft.name}</Link></h3>
                <p>{widgets ? `${WIDGET_KINDS.find(([k2]) => k2 === t.draft.d.wid)[1]}. ${fitText(t.draft.d)}.` : t.draft.suits || KINDS.find(([x]) => x === kind)[1]}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}><span className="st-tag" data-k={k || undefined}>{text}</span>{t.tests.map((x) => <span key={x.slug} className="st-tag" data-k="new">On {x.slug}</span>)}{t.sold > 0 && <span className="st-tag">{t.sold} sold</span>}</div>
                <p style={{ display: 'flex', alignItems: 'center' }}><span style={{ flex: 1 }}>{ago(t.at)}{t.by ? `, ${t.by}` : ''}</span><button type="button" className="st-ib" style={{ position: 'relative', zIndex: 1, margin: '-6px -8px -6px 0' }} aria-label={`Delete ${t.draft.name}`} onClick={() => setWin({ k: 'delete', t })}><Trash2 size={16} /></button></p></div>
            </article>
          ); })}
        </div>
      </main>
      {win?.k === 'new' && widgets && <NewWidget mine={shown || []} busy={busy} onStart={start} onClose={() => setWin(null)} />}
      {win?.k === 'new' && !widgets && <NewWindow shops={shops} mine={shown || []} busy={busy} onStart={start} onClose={() => setWin(null)} />}
      {win?.k === 'people' && <PeopleWindow onClose={() => setWin(null)} />}
      {win?.k === 'delete' && <Win title={`Delete ${win.t.draft.name}?`} text="The draft and everything that was kept of it goes. This cannot be undone." busy={busy} onClose={() => setWin(null)}><footer><button type="button" className="st-b" disabled={busy} onClick={() => setWin(null)}>Leave it</button><button type="button" className="st-b" data-k="bad" disabled={busy} onClick={() => throwAway(win.t)}>Delete it</button></footer></Win>}
    </div>
  );
}

function NewWindow({ shops, mine, busy, onStart, onClose }) {
  const [kind, setKind] = useState('product'); const ready = Object.values(LOOKS).filter((k) => k.fits[0] === kind); const ours = mine.filter((t) => kindOf(t.draft.d) === kind);
  const copy = (t) => ({ ...docFrom(t.draft.d), name: `${t.draft.name} 2`.slice(0, 40), suits: t.draft.suits });
  const Pick = ({ name, text, look, doc }) => <div className="st-card"><Small shops={shops} kind={kind} look={look} height={400} /><div><h3><button type="button" disabled={busy} onClick={() => onStart(doc)} style={{ fontWeight: 700, textAlign: 'left' }}>{name}</button></h3><p>{text}</p></div></div>;
  return (
    <Win title="A new theme" text="Start from nothing, or from something that is nearly right. The one you start from does not change." big busy={busy} onClose={onClose}>
      <Seg label="For which shops" all={KINDS} value={kind} onChange={setKind} />
      {kind !== 'product' && <p className="st-note">A theme for {kind === 'hotel' ? 'hotels' : 'services'} starts from a ready page, which knows how to book. You change its colours and letters, switch its parts off, and build your own sections before and after its list.</p>}
      <div className="st-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', maxHeight: '62vh', overflowY: 'auto', paddingRight: 6 }}>
        {kind === 'product' && <div className="st-card"><div style={{ aspectRatio: '390 / 400', display: 'grid', placeItems: 'center', background: '#1a2620', color: '#34d399' }}><FilePlus2 size={40} /></div><div><h3><button type="button" disabled={busy} onClick={() => onStart(emptyDoc())} style={{ fontWeight: 700 }}>Empty page</button></h3><p>Your products and nothing else. You add the rest.</p></div></div>}
        {ours.map((t) => <Pick key={t.id} name={t.draft.name} text="Made in Studio" look={{ id: t.id, d: t.draft.d }} doc={copy(t)} />)}
        {ready.map((k) => <Pick key={k.id} name={k.name} text={k.line} look={{ id: k.id }} doc={docFrom(k.id)} />)}
      </div>
    </Win>
  );
}

/** A new widget: where it stands, what it starts with, for which shops. */
function NewWidget({ mine, busy, onStart, onClose }) {
  const [wid, setWid] = useState('page'); const [fits, setFits] = useState(FIT_NAMES.map(([k]) => k)); const may = wid === 'product' ? ['product'] : fits; const ours = mine.filter((t) => t.draft.d.wid === wid);
  const Pick = ({ name, text, d, doc }) => <div className="st-card"><WidgetWire d={d} /><div><h3><button type="button" disabled={busy} onClick={() => onStart(doc)} style={{ fontWeight: 700, textAlign: 'left' }}>{name}</button></h3>{text && <p>{text}</p>}</div></div>;
  return (
    <Win title="A new widget" text="A part that a shop adds to the theme it has. Its owner fills in only what you ask for." big busy={busy} onClose={onClose}>
      <div className="st-two">
        <div className="st-f" role="group" aria-label="Where it stands"><span aria-hidden="true">Where it stands</span><div className="st-take">{WIDGET_KINDS.map(([k, name, text]) => <button key={k} type="button" aria-pressed={wid === k} onClick={() => setWid(k)}><span>{name}<small>{text}</small></span></button>)}</div></div>
        <div className="st-f" role="group" aria-label="For which shops"><span aria-hidden="true">For which shops</span>{wid === 'product' ? <p className="st-note">Only shops with products have a page for each product.</p> : <>{FIT_NAMES.map(([k, name]) => <Toggle key={k} label={name} on={fits.includes(k)} disabled={fits.length === 1 && fits[0] === k} onChange={(v) => setFits(FIT_NAMES.map(([x]) => x).filter((x) => (x === k ? v : fits.includes(x))))} />)}<p className="st-note">You can change this later.</p></>}</div>
      </div>
      <h3 className="st-h3">Start with</h3>
      <div className="st-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', maxHeight: '40vh', overflowY: 'auto', paddingRight: 6 }}>
        {WIDGET_STARTS[wid].map(([id, name, text]) => { const d = widgetFrom(wid, id, may); return <Pick key={id} name={name} text={text} d={d} doc={widgetDoc(d, id === 'empty' ? 'New widget' : name)} />; })}
        {ours.map((t) => <Pick key={t.id} name={t.draft.name} text="Made in Studio" d={t.draft.d} doc={{ ...widgetDoc({ ...t.draft.d, fits: may }, `${t.draft.name} 2`.slice(0, 40)), suits: t.draft.suits }} />)}
      </div>
    </Win>
  );
}

function PeopleWindow({ onClose }) {
  const [list, setList] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  useEffect(() => { let alive = true; studioPeople().then((l) => { if (alive) setList(l); }, (e) => { if (alive) setErr(e.message); }); return () => { alive = false; }; }, []);
  const turn = async (p, on) => { setBusy(p.user_id); setErr(''); try { await studioPerson(p.user_id, on); setList((l) => l.map((x) => (x.user_id === p.user_id ? { ...x, on } : x))); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  return (
    <Win title="Who can use Studio" text="They sign in with their Admin or CRM email and password, and a 2-step code. They see themes and widgets only: no shops, no orders, no money." onClose={onClose}>
      {err && <div className="st-warn" role="alert">{err}</div>}{!list && !err && <p className="st-note" role="status">Opening…</p>}
      <div className="st-list" style={{ maxHeight: '52vh', overflowY: 'auto', paddingRight: 6 }}>{(list || []).map((p) => <div key={p.user_id} className="st-it" style={{ padding: '4px 12px' }}><div style={{ flex: 1 }}><Toggle label={p.name} hint={p.always ? `${JOB[p.job]}, always` : JOB[p.job] || p.job} on={p.on} disabled={p.always || busy === p.user_id} onChange={(on) => turn(p, on)} /></div></div>)}</div>
      <p className="st-note">Putting something in the store stays with the Owner, Admin and finance. Somebody new? Add them in Admin first.</p>
    </Win>
  );
}
