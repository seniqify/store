// Into the App store: the draft becomes the next version, with a price.
import { useState } from 'react';
import { missing } from './studioLogic.mjs';
import { studioOff, studioSell } from './studioService.js';
import { Win, Words } from './bits.jsx';

const rs = (paise) => `₹${Math.round((paise || 0) / 100).toLocaleString('en-IN')}`;

export default function SellWindow({ me, theme, doc, changed, getRev, onTheme, onWords, onClose }) {
  const first = theme.version === 0; const need = missing(doc);
  const [price, setPrice] = useState(theme.price ? String(theme.price / 100) : ''); const [why, setWhy] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [done, setDone] = useState('');
  const n = Number(price); const good = /^\d{1,6}$/.test(price) && n >= 1 && n <= 100000; const same = !first && !changed && theme.on_sale && n * 100 === theme.price;
  const run = async (what, said) => { setBusy(true); setErr(''); setDone(''); try { const r = await what(); if (r?.ok === false) setErr(`${r.by || 'Somebody'} changed it just now. Close this window and look again.`); else { onTheme(r.theme || r); setDone(said); } } catch (e) { setErr(e.message); } finally { setBusy(false); } };

  const widget = Boolean(doc.d.wid);
  if (!me.sell) return <Win title="An Owner or Admin sells it" text="Your work is saved. Tell them it is ready; they see it in Studio too." onClose={onClose}><footer><button type="button" className="st-b" data-k="main" onClick={onClose}>OK</button></footer></Win>;
  return (
    <Win title={first ? `Put ${doc.name || 'it'} in the App store` : `${doc.name} in the App store`} busy={busy} onClose={onClose}
      text={first ? `Shops of this kind can then try it with their own ${widget ? 'words' : 'photos'} and buy it once.` : `${theme.sold === 0 ? 'No shop has' : theme.sold === 1 ? '1 shop has' : `${theme.sold} shops have`} bought it${theme.sold ? '' : ' yet'}. ${theme.on_sale ? `It costs ${rs(theme.price)} now.` : 'It is out of the store now.'}`}>
      {need.length > 0 && <div className="st-warn" role="status">Write this first: {need.join(', ')}.<br /><button type="button" className="st-b" data-k="small" style={{ marginTop: 8 }} onClick={onWords}>Write it</button></div>}
      <Words label="Price in rupees" hint="GST inside, paid once" value={price} max={6} placeholder="499" onChange={(v) => setPrice(v.replace(/\D/g, ''))} />
      <Words label="A note for the log" hint="if you like" value={why} max={200} placeholder={first ? '' : 'What is new'} onChange={setWhy} />
      {!first && changed && <p className="st-note">This sells what is on your screen as version {theme.version + 1}. Shops that bought it keep {widget ? 'the one they have' : 'their page'}; their owner sees a button for the newer version.</p>}
      {err && <div className="st-warn" role="alert">{err}</div>}{done && <p className="st-note" role="status" style={{ color: '#86efc3' }}>{done}</p>}
      <footer>
        {!first && theme.on_sale && <button type="button" className="st-b" data-k="bad" disabled={busy} onClick={() => run(() => studioOff(theme.id, why), 'It is out of the store. Who bought it keeps it.')}>Take it out of the store</button>}
        <button type="button" className="st-b" data-k="main" disabled={busy || !good || same || need.length > 0} onClick={() => run(() => studioSell(theme.id, getRev(), n, why), `It is in the store for ₹${n.toLocaleString('en-IN')}.`)}>{busy ? 'Wait…' : first ? `Sell it${good ? ` for ₹${n.toLocaleString('en-IN')}` : ''}` : changed ? `Sell version ${theme.version + 1}` : theme.on_sale ? 'Change the price' : 'Sell it again'}</button>
      </footer>
    </Win>
  );
}
