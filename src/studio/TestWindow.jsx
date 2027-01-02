// A draft on one of PocketLink's own shops: on, newer, off. The database lets a
// draft go nowhere else (studio_shops in supabase/studio-1-forward.sql).
import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { ago, designText } from './studioLogic.mjs';
import { studioTest } from './studioService.js';
import { Win } from './bits.jsx';
import { isStudioHost } from './studioHost.js';

const shopHref = (slug) => `${isStudioHost(window.location.hostname) ? 'https://www.pocketlink.store' : ''}/${slug}`;

export default function TestWindow({ theme, design, onTheme, onClose }) {
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const fresh = design === designText(theme.draft.d); const on = Object.fromEntries(theme.tests.map((t) => [t.slug, t]));
  const widget = Boolean(theme.draft.d.wid); const has = widget ? 'Has' : 'Wears';
  const run = async (slug, to) => { setBusy(slug); setErr(''); try { onTheme(await studioTest(theme.id, slug, to)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  return (
    <Win title="Test it on a real shop" text="Only our own shops. Everybody who opens that shop sees it, and you can take it off at any time." busy={Boolean(busy)} onClose={onClose}>
      <div className="st-list">
        {(theme.shops || []).map((s) => { const t = on[s.slug]; const old = t && !(t.same && fresh); return (
          <div key={s.slug} className="st-it" style={{ padding: '10px 10px 10px 14px', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ flex: 1, minWidth: 140 }}><b style={{ fontWeight: 600 }}>{s.name || s.slug}</b><span className="st-note" style={{ display: 'block' }}>{!t ? (widget ? 'Does not have it' : 'Wears something else') : old ? `${has} an older draft of this` : `${has} it, since ${ago(t.since)}`}</span></span>
            {t && <a className="st-b" data-k="small" href={shopHref(s.slug)} target="_blank" rel="noreferrer"><ExternalLink size={15} />Open</a>}
            {old && <button type="button" className="st-b" data-k="small" disabled={Boolean(busy)} onClick={() => run(s.slug, true)}>Put the newest on</button>}
            <button type="button" className="st-b" data-k="small" disabled={Boolean(busy)} onClick={() => run(s.slug, !t)}>{busy === s.slug ? 'Wait…' : t ? 'Take it off' : 'Put it on'}</button>
          </div>
        ); })}
        {!theme.shops?.length && <p className="st-note">None of our shops is of this kind now.</p>}
      </div>
      {err && <div className="st-warn" role="alert">{err}</div>}
      <p className="st-note">{widget ? 'With your own words in it, as an owner would see it at first.' : 'Taking it off brings back what the shop wore before.'} A page that is open already changes within two minutes.</p>
    </Win>
  );
}
