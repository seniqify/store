// Manage › Tables › Tables & NFC cards: the restaurant's tables (name, area,
// seats), and each table's card. On an Android phone in Chrome the owner holds
// a blank NFC card to the phone and PocketLink writes the table's link onto it
// (Web NFC); anywhere else, the same link as a QR sticker to print.
import { useEffect, useState } from 'react';
import { ChevronLeft, Plus, X, Nfc, QrCode, Printer, Copy, Check, RefreshCw } from 'lucide-react';
import { pinColors } from '../../utils/pinGate';
import { tableUrl, qrSrc, nfcSupported, writeNfcCard, clock, placeName } from '../../utils/dine';
import { dineBoard, dineTablesSave, dineTableCard } from '../../utils/dineService';

const fromBoard = (b) => (b?.tables || []).map((t) => ({
  id: t.id, label: t.label, area: t.area || '', kind: t.kind === 'room' ? 'room' : 'table', seats: t.seats ?? '', code: t.code, cardWrittenAt: t.cardWrittenAt, busy: Boolean(t.session),
}));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function written(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}

export default function DineSetup({ slug, pin, themeColor, config, board, onBoard, onBack }) {
  const colors = pinColors(themeColor);
  const [rows, setRows] = useState(() => fromBoard(board));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [addCount, setAddCount] = useState(board?.tables?.length ? '1' : '10');
  const [addArea, setAddArea] = useState('');
  const [addKind, setAddKind] = useState('table');   // hotels: rooms next to tables (2026-12-11)
  const [nfc, setNfc] = useState(null);     // { row, phase: hold|done|error, msg }
  const [qr, setQr] = useState(null);       // row
  const [copied, setCopied] = useState('');   // which link was just copied ('qr' or a row id)
  const canNfc = nfcSupported();

  // Opened before the floor finished loading: fetch the tables once.
  useEffect(() => {
    if (board) return undefined;
    let alive = true;
    dineBoard(slug, pin)
      .then((b) => { if (alive) { onBoard(b); setRows(fromBoard(b)); } })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const areas = [...new Set(rows.map((r) => r.area).filter(Boolean))];
  const edit = (i, patch) => { setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...patch } : r))); setDirty(true); setNote(''); };
  const remove = (i) => { setRows((rs) => rs.filter((_, n) => n !== i)); setDirty(true); setNote(''); };
  const addTables = () => {
    const n = Math.max(1, Math.min(50, parseInt(addCount, 10) || 0));
    const nums = rows.filter((r) => r.kind === addKind).map((r) => parseInt(r.label, 10)).filter(Number.isFinite);
    let next = nums.length ? Math.max(...nums) + 1 : addKind === 'room' ? 101 : 1;
    const taken = new Set(rows.map((r) => r.label.toLowerCase()));
    const fresh = [];
    while (fresh.length < n) {
      if (!taken.has(String(next))) fresh.push({ id: null, label: String(next), area: addArea.trim(), kind: addKind, seats: '', code: null });
      next += 1;
    }
    setRows((rs) => [...rs, ...fresh]);
    setDirty(true); setNote('');
  };
  const save = async () => {
    setErr(''); setNote('');
    if (rows.some((r) => !r.label.trim())) { setErr('Every table and room needs a name, like 5, G1 or 101.'); return; }
    setBusy(true);
    try {
      const b = await dineTablesSave(slug, pin, rows.map((r) => ({ id: r.id || undefined, label: r.label.trim(), area: r.area.trim(), kind: r.kind, seats: r.seats === '' ? null : Number(r.seats) })));
      onBoard(b); setRows(fromBoard(b)); setDirty(false); setNote('Saved. Each table and room has its own card link now.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const urlOf = (r) => tableUrl(slug, r.label, r.code);

  // Must start inside the tap: Chrome only lets a page write NFC right after one.
  const writeCard = (r) => {
    let started;
    try { started = writeNfcCard(urlOf(r)); } catch (e) { started = Promise.reject(e); }
    setNfc({ row: r, phase: 'hold', msg: '' });
    started.then(async () => {
      try {
        const res = await dineTableCard(slug, pin, r.id, 'written');
        setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, cardWrittenAt: res.cardWrittenAt } : x)));
      } catch { /* the card is written either way */ }
      setNfc({ row: r, phase: 'done', msg: '' });
    }).catch((e) => {
      const msg = e?.name === 'NotAllowedError' ? 'Chrome was not allowed to use NFC. Allow NFC for this site and try again.'
        : e?.name === 'NotSupportedError' ? 'This phone cannot write NFC cards. Use the QR sticker instead.'
        : e?.name === 'AbortError' ? 'Stopped.'
        : 'The card was not written. Hold it still against the back of the phone and try again. Some cards are locked: use a blank NTAG213 or NTAG215 card.';
      setNfc({ row: r, phase: 'error', msg });
    });
  };

  const newCode = async (r) => {
    if (!window.confirm(`Give ${placeName(r)} a new link? Its current card and QR sticker stop working, so write the card again.`)) return;
    try {
      const res = await dineTableCard(slug, pin, r.id, 'new_code');
      const next = { ...r, code: res.code, cardWrittenAt: null };
      setRows((rs) => rs.map((x) => (x.id === r.id ? next : x)));
      setQr(next);
    } catch (e) { setErr(e.message); }
  };

  const copy = async (text, key = 'qr') => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(''), 2000); } catch { /* not allowed */ }
  };

  const printStickers = (list) => {
    const shop = esc(config.businessName);
    const cards = list.map((r) => `
      <div class="card">
        <p class="shop">${shop}</p>
        <p class="t">${esc(placeName(r))}</p>
        <img src="${esc(qrSrc(urlOf(r), 420))}" alt="">
        <p class="how">Tap your phone here or scan<br>to see the menu and order</p>
      </div>`).join('');
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Table stickers · ${shop}</title>
      <style>
        body{margin:0;font-family:Inter,system-ui,sans-serif;color:#111827}
        .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10mm;padding:10mm}
        .card{border:1.5px solid #111827;border-radius:6mm;padding:6mm;text-align:center;break-inside:avoid}
        .shop{margin:0;font-size:12pt;font-weight:700}
        .t{margin:2mm 0 3mm;font-size:26pt;font-weight:800}
        img{width:52mm;height:52mm}
        .how{margin:3mm 0 0;font-size:11pt;line-height:1.35}
      </style></head><body><div class="grid">${cards}</div>
      <script>window.onload=function(){setTimeout(function(){window.print()},400)}${'</'}script></body></html>`);
    w.document.close();
  };

  const saved = rows.filter((r) => r.id && r.code);
  const ready = saved.filter((r) => r.cardWrittenAt).length;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="h-10 -ml-1 pr-3 flex items-center gap-1 text-sm font-bold text-gray-700"><ChevronLeft size={18} /> Tables</button>
      <div>
        <h2 className="text-xl font-extrabold text-gray-900">Tables &amp; NFC cards</h2>
        <p className="text-sm text-gray-600 mt-0.5">{(() => { const nt = saved.filter((r) => r.kind !== 'room').length; const nr = saved.length - nt; return [`${nt} ${nt === 1 ? 'table' : 'tables'}`, nr ? `${nr} ${nr === 1 ? 'room' : 'rooms'}` : '', `${ready} ${ready === 1 ? 'card' : 'cards'} written`].filter(Boolean).join(' · '); })()}</p>
      </div>

      {err && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">{err}</p>}
      {note && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900">{note}</p>}

      <div className="rounded-2xl border p-4 space-y-1.5" style={{ backgroundColor: `${colors.accent}12`, borderColor: `${colors.accent}40` }}>
        <p className="text-sm font-extrabold text-gray-900">How the cards work</p>
        <p className="text-[13px] text-gray-700 leading-relaxed">Every table and room you save gets its own link with a secret code, so nobody can order from home with a guessed link. Every order from a link shows which table or room it came from, on the Tables board, the kitchen screen and the bill.</p>
        <p className="text-[13px] text-gray-700 leading-relaxed">Write the link onto a blank NFC card (NTAG213 or NTAG215 stickers work) with Write card, or copy it into any NFC or QR app, or print our QR sticker.</p>
        <p className="text-[13px] text-gray-700 leading-relaxed">Writing needs an Android phone with Chrome. No NFC? Print the QR stickers: they open the same page.</p>
        <p className="text-[13px] text-gray-700 leading-relaxed">Guests can also pick their table or room on your shop page (Dine-in). Anyone could do that from home, so the first order from there waits for your OK in Tables.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <p className="text-sm font-extrabold text-gray-900">Add tables or rooms</p>
        <div className="flex gap-1.5" role="group" aria-label="Add">
          {[['table', 'Tables'], ['room', 'Rooms (hotel)']].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={addKind === k} onClick={() => setAddKind(k)}
              className={`h-9 px-3 rounded-full border text-[13px] font-bold ${addKind === k ? 'text-white' : 'bg-white border-gray-300 text-gray-700'}`}
              style={addKind === k ? { backgroundColor: colors.button, borderColor: colors.button } : undefined}>{t}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold text-gray-700">How many
            <input inputMode="numeric" value={addCount} onChange={(e) => setAddCount(e.target.value.replace(/\D/g, '').slice(0, 2))}
              className="block mt-1 w-20 h-11 border border-gray-300 rounded-xl px-3 text-sm" />
          </label>
          <label className="text-xs font-bold text-gray-700 flex-1 min-w-[160px]">Area <span className="font-normal text-gray-600">optional, like {addKind === 'room' ? 'Floor 1' : 'AC hall or Garden'}</span>
            <input value={addArea} list="dine-areas" maxLength={30} onChange={(e) => setAddArea(e.target.value)}
              className="block mt-1 w-full h-11 border border-gray-300 rounded-xl px-3 text-sm" />
          </label>
          <button type="button" onClick={addTables} className="h-11 px-4 rounded-xl border border-gray-300 bg-white text-sm font-bold flex items-center gap-1.5"><Plus size={16} /> Add {addKind === 'room' ? 'rooms' : 'tables'}</button>
        </div>
        <datalist id="dine-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
      </div>

      {rows.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-100">
          {rows.map((r, i) => (
            <div key={r.id || `new-${i}`} className="p-3 flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-bold text-gray-600">
                <select value={r.kind} onChange={(e) => edit(i, { kind: e.target.value })} aria-label={`${placeName(r)} is a`} className="block bg-transparent text-[11px] font-bold text-gray-600 -ml-0.5">
                  <option value="table">Table</option><option value="room">Room</option>
                </select>
                <input value={r.label} maxLength={12} onChange={(e) => edit(i, { label: e.target.value })} aria-label={r.kind === 'room' ? 'Room number' : 'Table name'}
                  className="block mt-0.5 w-20 h-10 border border-gray-300 rounded-lg px-2 text-sm font-bold text-gray-900" />
              </label>
              <label className="text-[11px] font-bold text-gray-600 flex-1 min-w-[110px]">Area
                <input value={r.area} list="dine-areas" maxLength={30} onChange={(e) => edit(i, { area: e.target.value })} aria-label="Area"
                  className="block mt-0.5 w-full h-10 border border-gray-300 rounded-lg px-2 text-sm" />
              </label>
              <label className="text-[11px] font-bold text-gray-600">Seats
                <input inputMode="numeric" value={r.seats} onChange={(e) => edit(i, { seats: e.target.value.replace(/\D/g, '').slice(0, 2) })} aria-label="Seats"
                  className="block mt-0.5 w-16 h-10 border border-gray-300 rounded-lg px-2 text-sm" />
              </label>
              <div className="flex items-center gap-1.5 ml-auto pt-3.5">
                {r.id && r.code ? (
                  <>
                    <span className={`hidden sm:inline text-xs font-bold ${r.cardWrittenAt ? 'text-emerald-700' : 'text-orange-800'}`}>
                      {r.cardWrittenAt ? `Card written ${written(r.cardWrittenAt)}` : 'No card yet'}
                    </span>
                    {canNfc && (
                      <button type="button" onClick={() => writeCard(r)} disabled={dirty}
                        className={`h-10 px-3 rounded-lg text-[13px] font-extrabold flex items-center gap-1.5 disabled:opacity-50 ${r.cardWrittenAt ? 'border border-gray-300 bg-white text-gray-800' : 'text-white'}`}
                        style={r.cardWrittenAt ? undefined : { backgroundColor: colors.button }}>
                        <Nfc size={15} /> {r.cardWrittenAt ? 'Write again' : 'Write card'}
                      </button>
                    )}
                    <button type="button" onClick={() => setQr(r)} disabled={dirty} aria-label={`QR sticker for ${placeName(r)}`}
                      className="w-10 h-10 rounded-lg border border-gray-300 bg-white grid place-items-center text-gray-800 disabled:opacity-50"><QrCode size={17} /></button>
                  </>
                ) : <span className="text-xs text-gray-600">Save to get its link and card</span>}
                <button type="button" onClick={() => remove(i)} disabled={r.busy} aria-label={`Remove ${placeName(r)}`}
                  title={r.busy ? 'Guests are here' : undefined}
                  className="w-10 h-10 rounded-lg border border-gray-200 bg-white grid place-items-center text-gray-600 disabled:opacity-40"><X size={16} /></button>
              </div>
              {r.id && r.code && (
                <div className="w-full flex items-center gap-2">
                  <span className="flex-1 min-w-0 truncate text-[12.5px] font-semibold text-gray-600" title={urlOf(r)}>{urlOf(r).replace(/^https:\/\/www\./, '')}</span>
                  <button type="button" onClick={() => copy(urlOf(r), r.id)} disabled={dirty} aria-label={`Copy ${placeName(r)}'s link`}
                    className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-[12.5px] font-bold text-gray-800 flex items-center gap-1.5 disabled:opacity-50">
                    {copied === r.id ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy link</>}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy || !dirty}
          className="h-12 px-5 rounded-xl text-white text-sm font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>
          {busy ? 'Saving…' : 'Save tables and rooms'}
        </button>
        {saved.length > 0 && (
          <button type="button" onClick={() => printStickers(saved)} disabled={dirty}
            className="h-12 px-4 rounded-xl border border-gray-300 bg-white text-sm font-bold flex items-center gap-2 disabled:opacity-50">
            <Printer size={17} /> Print all QR stickers
          </button>
        )}
      </div>
      {!canNfc && saved.length > 0 && (
        <p className="text-[12.5px] text-gray-600 leading-relaxed">This browser cannot write NFC cards. To write them, open Manage › Tables › Tables &amp; NFC cards in Chrome on an Android phone.</p>
      )}

      {nfc && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Write NFC card">
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-6 flex flex-col items-center text-center gap-3">
            {nfc.phase === 'hold' && (
              <>
                <span className="w-[104px] h-[104px] rounded-full grid place-items-center border-2 animate-pulse" style={{ backgroundColor: `${colors.accent}12`, borderColor: `${colors.accent}55`, color: colors.button }}><Nfc size={46} /></span>
                <p className="text-lg font-extrabold text-gray-900">Hold the card to the back of your phone</p>
                <p className="text-sm text-gray-600">Writing {placeName(nfc.row)}'s link. Keep it still for a second.</p>
              </>
            )}
            {nfc.phase === 'done' && (
              <>
                <span className="w-[104px] h-[104px] rounded-full grid place-items-center bg-emerald-50 border-2 border-emerald-300 text-emerald-700"><Check size={46} strokeWidth={2.6} /></span>
                <p className="text-lg font-extrabold text-gray-900">{placeName(nfc.row)}'s card is ready</p>
                <p className="text-sm text-gray-600">Stick it on {placeName(nfc.row)}. Tap it with any phone to check it opens the menu.</p>
              </>
            )}
            {nfc.phase === 'error' && (
              <>
                <p className="text-lg font-extrabold text-gray-900">Card not written</p>
                <p className="text-sm text-gray-700">{nfc.msg}</p>
              </>
            )}
            <button type="button" onClick={() => setNfc(null)} className="w-full h-12 rounded-xl text-sm font-extrabold text-white" style={{ backgroundColor: nfc.phase === 'hold' ? '#4b5563' : colors.button }}>
              {nfc.phase === 'hold' ? 'Cancel' : 'Done'}
            </button>
          </div>
        </div>
      )}

      {qr && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={`${placeName(qr)} QR sticker`}>
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3">
            <div className="flex items-center">
              <p className="flex-1 text-lg font-extrabold text-gray-900">{placeName(qr)}</p>
              <button type="button" onClick={() => setQr(null)} aria-label="Close" className="w-11 h-11 rounded-xl bg-gray-100 grid place-items-center"><X size={18} /></button>
            </div>
            <img src={qrSrc(urlOf(qr), 480)} alt={`QR code for ${placeName(qr)}`} className="w-56 h-56 mx-auto" />
            <div className="flex items-center gap-2">
              <span className="flex-1 min-w-0 h-11 rounded-xl bg-gray-100 px-3 flex items-center text-[13px] font-semibold text-gray-800 truncate">{urlOf(qr).replace(/^https:\/\/www\./, '')}</span>
              <button type="button" onClick={() => copy(urlOf(qr))} aria-label="Copy the link" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center">{copied === 'qr' ? <Check size={17} /> : <Copy size={17} />}</button>
            </div>
            <button type="button" onClick={() => printStickers([qr])} className="w-full h-11 rounded-xl text-white text-sm font-extrabold flex items-center justify-center gap-2" style={{ backgroundColor: colors.button }}><Printer size={16} /> Print this sticker</button>
            <button type="button" onClick={() => newCode(qr)} className="w-full min-h-[44px] text-[13px] font-semibold text-gray-600 underline underline-offset-2 flex items-center justify-center gap-1.5">
              <RefreshCw size={14} /> Card lost or copied? Give this {qr.kind === 'room' ? 'room' : 'table'} a new link
            </button>
            {qr.cardWrittenAt && <p className="text-center text-xs text-gray-600">Card written {written(qr.cardWrittenAt)} at {clock(qr.cardWrittenAt)}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
