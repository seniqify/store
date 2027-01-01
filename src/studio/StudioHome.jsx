// Studio's first screen: every theme the team is making or has made, and a new one.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, LogOut, Plus, Trash2, Users } from 'lucide-react';
import ThemePreview from '../components/manage/appstore/ThemePreview.jsx';
import { adminSignOut } from '../admin/adminService.js';
import { lookOf, LOOKS } from '../looks/looks.mjs';
import { fetchStore } from '../utils/storeService.js';
import { ago, docFrom, emptyDoc, kindOf, newId, SHOPS } from './studioLogic.mjs';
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

export default function StudioHome({ me, path }) {
  const go = useNavigate(); const shops = useShops(); const [list, setList] = useState(null); const [err, setErr] = useState(''); const [win, setWin] = useState(null); const [busy, setBusy] = useState(false);
  const read = useCallback(() => studioHome().then((l) => { setErr(''); setList(l); }, (e) => { setErr(e.message); setList((l) => l || []); }), []);
  useEffect(() => { read(); }, [read]);
  const start = async (doc) => { setBusy(true); setErr(''); const id = newId(); try { await studioSave(id, 0, doc); go(path(`t/${id}`)); } catch (e) { setErr(e.message); setBusy(false); setWin(null); } };
  const throwAway = async (t) => { setBusy(true); setErr(''); try { await studioDelete(t.id); await read(); } catch (e) { setErr(`${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`); } finally { setBusy(false); setWin(null); } };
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
          <div style={{ flex: 1, minWidth: 240 }}><h1 style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.2 }}>Themes</h1><p className="st-note">Made here, tested on our own shops, then sold in the App store.</p></div>
          <button type="button" className="st-b" data-k="main" onClick={() => setWin({ k: 'new' })}><Plus size={18} />New theme</button>
        </div>
        {err && <div className="st-warn" role="alert" style={{ marginBottom: 18 }}>{err}</div>}
        {!list && <p className="st-note" role="status">Opening…</p>}
        {list?.length === 0 && !err && <div className="st-card" style={{ padding: 44, alignItems: 'center', textAlign: 'center', gap: 12 }}><FilePlus2 size={34} style={{ color: '#34d399' }} /><p style={{ color: 'var(--tx)', fontSize: 16, fontWeight: 600 }}>No theme yet</p><p>Start from an empty page, or from one of the {Object.keys(LOOKS).length} ready themes.</p><button type="button" className="st-b" data-k="main" onClick={() => setWin({ k: 'new' })}>Make the first one</button></div>}
        <div className="st-cards">
          {(list || []).map((t) => { const [k, text] = tag(t); const kind = kindOf(t.draft.d); return (
            <article key={t.id} className="st-card"><Small shops={shops} kind={kind} look={{ id: t.id, d: t.draft.d }} />
              <div><h3><Link to={path(`t/${t.id}`)} style={{ color: 'inherit', textDecoration: 'none' }}>{t.draft.name}</Link></h3>
                <p>{t.draft.suits || KINDS.find(([x]) => x === kind)[1]}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}><span className="st-tag" data-k={k || undefined}>{text}</span>{t.tests.map((x) => <span key={x.slug} className="st-tag" data-k="new">On {x.slug}</span>)}{t.sold > 0 && <span className="st-tag">{t.sold} sold</span>}</div>
                <p style={{ display: 'flex', alignItems: 'center' }}><span style={{ flex: 1 }}>{ago(t.at)}{t.by ? `, ${t.by}` : ''}</span><button type="button" className="st-ib" style={{ position: 'relative', zIndex: 1, margin: '-6px -8px -6px 0' }} aria-label={`Delete ${t.draft.name}`} onClick={() => setWin({ k: 'delete', t })}><Trash2 size={16} /></button></p></div>
            </article>
          ); })}
        </div>
      </main>
      {win?.k === 'new' && <NewWindow shops={shops} mine={list || []} busy={busy} onStart={start} onClose={() => setWin(null)} />}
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
      {kind !== 'product' && <p className="st-note">A theme for {kind === 'hotel' ? 'hotels' : 'services'} starts from a ready page. Its colours, letters and corners can change; its sections are fixed for now.</p>}
      <div className="st-cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', maxHeight: '62vh', overflowY: 'auto', paddingRight: 6 }}>
        {kind === 'product' && <div className="st-card"><div style={{ aspectRatio: '390 / 400', display: 'grid', placeItems: 'center', background: '#1a2620', color: '#34d399' }}><FilePlus2 size={40} /></div><div><h3><button type="button" disabled={busy} onClick={() => onStart(emptyDoc())} style={{ fontWeight: 700 }}>Empty page</button></h3><p>Your products and nothing else. You add the rest.</p></div></div>}
        {ours.map((t) => <Pick key={t.id} name={t.draft.name} text="Made in Studio" look={{ id: t.id, d: t.draft.d }} doc={copy(t)} />)}
        {ready.map((k) => <Pick key={k.id} name={k.name} text={k.line} look={{ id: k.id }} doc={docFrom(k.id)} />)}
      </div>
    </Win>
  );
}

function PeopleWindow({ onClose }) {
  const [list, setList] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  useEffect(() => { let alive = true; studioPeople().then((l) => { if (alive) setList(l); }, (e) => { if (alive) setErr(e.message); }); return () => { alive = false; }; }, []);
  const turn = async (p, on) => { setBusy(p.user_id); setErr(''); try { await studioPerson(p.user_id, on); setList((l) => l.map((x) => (x.user_id === p.user_id ? { ...x, on } : x))); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  return (
    <Win title="Who can use Studio" text="They sign in with their Admin or CRM email and password, and a 2-step code. They see themes only: no shops, no orders, no money." onClose={onClose}>
      {err && <div className="st-warn" role="alert">{err}</div>}{!list && !err && <p className="st-note" role="status">Opening…</p>}
      <div className="st-list" style={{ maxHeight: '52vh', overflowY: 'auto', paddingRight: 6 }}>{(list || []).map((p) => <div key={p.user_id} className="st-it" style={{ padding: '4px 12px' }}><div style={{ flex: 1 }}><Toggle label={p.name} hint={p.always ? `${JOB[p.job]}, always` : JOB[p.job] || p.job} on={p.on} disabled={p.always || busy === p.user_id} onChange={(on) => turn(p, on)} /></div></div>)}</div>
      <p className="st-note">Putting a theme in the store stays with the Owner, Admin and finance. Somebody new? Add them in Admin first.</p>
    </Win>
  );
}
