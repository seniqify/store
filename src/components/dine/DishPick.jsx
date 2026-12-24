// Find a dish and add it: used while checking an order and while taking one.
// A dish with sizes or extras asks for them first.
import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import FoodMark from '../product/FoodMark';
import { resolveSelection, variantExtrasOf, hasAnyOptions } from '../../utils/variants';
import { dishAvailable, inr } from '../../utils/dine';
import { dishMatches } from '../../utils/menuText';

export function OptionRow({ product, colors, onAdd }) {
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

/** onAdd(product, variant, extras) */
export default function DishPick({ products, colors, onAdd }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  const list = products.filter((p) => dishAvailable(p) && (!query.trim() || dishMatches(p, query)));
  return (
    <div>
      <label className="flex items-center gap-2 h-11 px-3 rounded-xl bg-gray-100">
        <Search size={17} className="text-gray-500" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a dish" aria-label="Find a dish" autoComplete="off" className="flex-1 min-w-0 bg-transparent outline-none text-base" />
      </label>
      {list.length === 0 && <p className="py-4 text-sm text-gray-600">No dish with that name.</p>}
      {list.map((p) => {
        const opts = hasAnyOptions(p);
        return (
          <div key={p.id} className="border-b border-gray-100 py-2 last:border-0">
            <div className="flex items-center gap-2.5">
              {p.foodType ? <FoodMark type={p.foodType} size={13} /> : <span className="w-[13px]" />}
              <span className="flex-1 min-w-0 text-[15px] font-bold text-gray-900">{p.name}</span>
              <span className="text-sm font-bold text-gray-700">{inr(resolveSelection(p).price)}</span>
              <button type="button" onClick={() => (opts ? setOpen(open === p.id ? null : p.id) : onAdd(p, '', []))} aria-label={`Add ${p.name}`}
                className="h-11 min-w-[48px] px-3 rounded-xl border text-[13px] font-extrabold grid place-items-center" style={{ borderColor: colors.button, color: colors.button }}>
                {opts ? 'Choose' : <Plus size={18} strokeWidth={2.8} />}
              </button>
            </div>
            {opts && open === p.id && <OptionRow product={p} colors={colors} onAdd={(v, e) => { setOpen(null); onAdd(p, v, e); }} />}
          </div>
        );
      })}
    </div>
  );
}
