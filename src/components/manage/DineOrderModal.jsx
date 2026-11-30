// Manage › Tables › Take an order: a waiter (or the owner) orders for a table,
// for guests who would rather not use their phone. The order goes straight to
// the kitchen screen. Prices come from the menu on the server (dine_staff_order).
import { useMemo, useState } from 'react';
import { X, Search, Plus, Minus, ChefHat } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import { pinColors } from '../../utils/pinGate';
import { resolveSelection, variantExtrasOf, hasAnyOptions } from '../../utils/variants';
import { menuSections, dishAvailable, lineKey, cartTotals, orderPayload, inr, cleanPhone } from '../../utils/dine';
import { dineStaffOrder } from '../../utils/dineService';

export default function DineOrderModal({ slug, pin, themeColor, config, tables, tableId, onClose, onSent }) {
  const colors = pinColors(themeColor);
  const [table, setTable] = useState(tableId || '');
  const [cart, setCart] = useState([]);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');
  const [open, setOpen] = useState(null);       // product id whose options are showing
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const products = useMemo(() => (config.products || []).filter(dishAvailable), [config.products]);
  const sections = menuSections(products, config.categories, { cat, query });
  const cats = [{ id: 'all', label: 'All' }, ...(config.categories || []).filter((c) => c.id !== 'all' && products.some((p) => p.category === c.id))];
  const t = tables.find((x) => x.id === table);
  const fresh = t && !t.session;
  const { count, subtotal } = cartTotals(cart);

  const add = (p, variant = '', extras = []) => {
    const { price } = resolveSelection(p, variant || undefined, extras);
    const k = lineKey(p.id, variant, extras);
    setCart((c) => (c.some((l) => l.key === k)
      ? c.map((l) => (l.key === k ? { ...l, qty: Math.min(50, l.qty + 1) } : l))
      : [...c, { key: k, id: p.id, name: p.name, price, qty: 1, variant, extras, foodType: p.foodType || '' }]));
  };
  const step = (k, d) => setCart((c) => c.map((l) => (l.key === k ? { ...l, qty: Math.max(0, Math.min(50, l.qty + d)) } : l)).filter((l) => l.qty > 0));

  const send = async () => {
    setErr('');
    if (!table) { setErr('Pick the table.'); return; }
    if (phone.trim() && !cleanPhone(phone)) { setErr('That WhatsApp number does not look right (10 digits).'); return; }
    setBusy(true);
    try {
      const b = await dineStaffOrder(slug, pin, table, orderPayload(cart), note.trim(), name.trim(), cleanPhone(phone));
      onSent(b, t?.label || '');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Take an order">
      <div className="w-full sm:max-w-2xl bg-white sm:rounded-3xl rounded-t-3xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-gray-100">
          <p className="flex-1 text-lg font-extrabold text-gray-900">Take an order</p>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 rounded-xl bg-gray-100 grid place-items-center"><X size={18} /></button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4">
          <div>
            <p className="text-[13px] font-extrabold text-gray-900 mb-2">Table</p>
            <div className="flex flex-wrap gap-1.5">
              {tables.map((x) => (
                <button key={x.id} type="button" aria-pressed={table === x.id} onClick={() => setTable(x.id)} disabled={x.session?.status === 'paid'}
                  className={`min-w-[44px] h-10 px-3 rounded-lg border text-sm font-bold disabled:opacity-40 ${table === x.id ? 'text-white' : 'bg-white border-gray-300 text-gray-800'}`}
                  style={table === x.id ? { backgroundColor: colors.button, borderColor: colors.button } : undefined}>
                  {x.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 h-11 px-3 rounded-xl bg-gray-100">
              <Search size={17} className="text-gray-500" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a dish" aria-label="Find a dish" className="flex-1 min-w-0 bg-transparent outline-none text-[15px]" />
            </label>
            {cats.length > 2 && (
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {cats.map((c) => (
                  <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}
                    className={`flex-shrink-0 h-9 px-3 rounded-full border text-[13px] font-bold ${cat === c.id ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-700'}`}>
                    {c.label || c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            {sections.length === 0 && <p className="py-6 text-center text-sm text-gray-600">No dishes match.</p>}
            {sections.map((sec) => (
              <div key={sec.id} className="pb-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-gray-600 pt-2">{sec.name}</p>
                {sec.items.map((p) => {
                  const lines = cart.filter((l) => String(l.id) === String(p.id));
                  const q = lines.reduce((a, l) => a + l.qty, 0);
                  const opts = hasAnyOptions(p);
                  return (
                    <div key={p.id} className="border-b border-gray-100 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {p.foodType ? <FoodMark type={p.foodType} size={13} /> : <span className="w-[13px]" />}
                        <span className="flex-1 min-w-0 text-[14.5px] font-bold text-gray-900">{p.name}</span>
                        <span className="text-sm font-bold text-gray-700">{inr(resolveSelection(p).price)}</span>
                        {opts ? (
                          <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)}
                            className="h-9 px-3 rounded-lg border text-[13px] font-extrabold" style={{ borderColor: colors.button, color: colors.button }}>
                            {q ? `${q} · Add` : 'Choose'}
                          </button>
                        ) : q === 0 ? (
                          <button type="button" onClick={() => add(p)} aria-label={`Add ${p.name}`}
                            className="h-9 w-16 rounded-lg border text-[13px] font-extrabold" style={{ borderColor: colors.button, color: colors.button }}>ADD</button>
                        ) : (
                          <span className="h-9 w-24 rounded-lg text-white flex items-center justify-between" style={{ backgroundColor: colors.button }}>
                            <button type="button" onClick={() => step(lines[0].key, -1)} aria-label={`One less ${p.name}`} className="w-8 h-9 grid place-items-center"><Minus size={15} strokeWidth={3} /></button>
                            <b>{q}</b>
                            <button type="button" onClick={() => step(lines[0].key, 1)} aria-label={`One more ${p.name}`} className="w-8 h-9 grid place-items-center"><Plus size={15} strokeWidth={3} /></button>
                          </span>
                        )}
                      </div>
                      {opts && open === p.id && <OptionRow product={p} colors={colors} onAdd={(v, e) => add(p, v, e)} />}
                      {opts && lines.length > 0 && (
                        <div className="pl-6 pt-1.5 space-y-1">
                          {lines.map((l) => (
                            <div key={l.key} className="flex items-center gap-2 text-[13px] text-gray-700">
                              <span className="flex-1">{[l.variant, ...(l.extras || [])].filter(Boolean).join(', ')} · {inr(l.price)}</span>
                              <button type="button" onClick={() => step(l.key, -1)} aria-label="One less" className="w-8 h-8 rounded-lg border border-gray-300 grid place-items-center"><Minus size={13} /></button>
                              <b className="w-5 text-center">{l.qty}</b>
                              <button type="button" onClick={() => step(l.key, 1)} aria-label="One more" className="w-8 h-8 rounded-lg border border-gray-300 grid place-items-center"><Plus size={13} /></button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="space-y-2.5">
            <div>
              <label htmlFor="staff-note" className="block text-[13px] font-extrabold text-gray-900 mb-1">Note for the kitchen <span className="font-medium text-gray-600">optional</span></label>
              <input id="staff-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. less spicy"
                className="w-full h-11 border border-gray-300 rounded-xl px-3 text-sm focus:outline-none focus:ring-2 focus:ring-gray-200" />
            </div>
            {fresh && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="staff-name" className="block text-[12.5px] font-bold text-gray-700 mb-1">Guest name <span className="font-normal text-gray-600">optional</span></label>
                  <input id="staff-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="w-full h-11 border border-gray-300 rounded-xl px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="staff-phone" className="block text-[12.5px] font-bold text-gray-700 mb-1">WhatsApp <span className="font-normal text-gray-600">for the bill</span></label>
                  <input id="staff-phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 12))} className="w-full h-11 border border-gray-300 rounded-xl px-3 text-sm" />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-gray-100 px-4 pt-3 pb-4 space-y-2" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          {err && <p role="alert" className="text-[13px] font-semibold text-red-700">{err}</p>}
          <button type="button" onClick={send} disabled={busy || count === 0}
            className="w-full h-[52px] rounded-2xl text-white text-[15px] font-extrabold flex items-center justify-center gap-2 disabled:opacity-50" style={{ backgroundColor: colors.button }}>
            <ChefHat size={18} /> {busy ? 'Sending…' : count ? `Send to the kitchen · ${count} ${count === 1 ? 'item' : 'items'} · ${inr(subtotal)}` : 'Add dishes to send'}
          </button>
        </div>
      </div>
    </div>
  );
}

function OptionRow({ product, colors, onAdd }) {
  const opts = product.variants?.options || [];
  const groups = variantExtrasOf(product);
  const [variant, setVariant] = useState(opts[0]?.name || '');
  const [extras, setExtras] = useState(() => groups.map((g) => g.options.find((o) => o && o.name)?.name || ''));
  const { price } = resolveSelection(product, variant || undefined, extras);
  return (
    <div className="mt-2 ml-6 rounded-xl bg-gray-50 border border-gray-200 p-2.5 flex flex-wrap items-end gap-2">
      {opts.length > 0 && (
        <label className="text-xs font-bold text-gray-700">
          {product.variants.label || 'Option'}
          <select value={variant} onChange={(e) => setVariant(e.target.value)} className="block mt-1 h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm font-semibold">
            {opts.map((o) => <option key={o.name} value={o.name}>{o.name}{o.price != null ? ` · ${inr(o.price)}` : ''}</option>)}
          </select>
        </label>
      )}
      {groups.map((g, gi) => (
        <label key={g.label} className="text-xs font-bold text-gray-700">
          {g.label}
          <select value={extras[gi]} onChange={(e) => setExtras((x) => x.map((v, i) => (i === gi ? e.target.value : v)))}
            className="block mt-1 h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm font-semibold">
            {g.options.filter((o) => o && o.name).map((o) => <option key={o.name} value={o.name}>{o.name}{Number(o.addPrice) > 0 ? ` +${inr(o.addPrice)}` : ''}</option>)}
          </select>
        </label>
      ))}
      <button type="button" onClick={() => onAdd(variant, groups.length ? extras : [])} className="h-10 px-3.5 rounded-lg text-white text-sm font-extrabold" style={{ backgroundColor: colors.button }}>
        Add · {inr(price)}
      </button>
    </div>
  );
}
