// Manage › Tables › Settings: a big kitchen split into parts (tandoor, main,
// drinks). Each part can have its own screen and its own paper slips; the menu
// category decides which part cooks a dish.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { placeCats } from '../../utils/dineFlow';

export default function DineParts({ parts, categories, colors, onChange }) {
  const [name, setName] = useState('');
  const shown = placeCats(parts, categories);
  const add = () => {
    const n = name.trim().slice(0, 20);
    if (!n || parts.length >= 8 || parts.some((p) => p.name.toLowerCase() === n.toLowerCase())) return;
    onChange([...parts, { id: `p${Date.now().toString(36)}`, name: n, cats: [] }]);
    setName('');
  };
  const move = (cat, to) => onChange(shown.map((p) => ({ ...p, cats: p.id === to ? [...new Set([...p.cats, cat])] : p.cats.filter((c) => c !== cat) })));
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
      <div>
        <p className="text-sm font-extrabold text-gray-900">Parts of the kitchen</p>
        <p className="text-[13px] text-gray-700 leading-relaxed mt-1">Tandoor, main kitchen, drinks: each part can have its own screen and its own slips. One cook for everything? Leave this empty.</p>
      </div>
      {parts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {parts.map((p) => (
            <span key={p.id} className="h-11 pl-3.5 rounded-xl bg-gray-100 text-sm font-bold text-gray-900 flex items-center gap-1">{p.name}
              <button type="button" onClick={() => onChange(parts.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.name}`} className="w-11 h-11 grid place-items-center text-gray-600"><X size={15} /></button>
            </span>
          ))}
        </div>
      )}
      {parts.length < 8 && (
        <div className="flex gap-2">
          <input value={name} maxLength={20} aria-label="Name of a part" placeholder={parts.length ? 'Another part' : 'e.g. Tandoor'} onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} className="flex-1 min-w-0 h-11 border border-gray-300 rounded-xl px-3 text-base" />
          <button type="button" onClick={add} className="h-11 px-4 rounded-xl border text-sm font-extrabold flex items-center gap-1.5" style={{ borderColor: colors.button, color: colors.button }}><Plus size={16} /> Add</button>
        </div>
      )}
      {parts.length > 1 && categories.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[13px] font-extrabold text-gray-900">Who cooks what</p>
          {categories.map((c) => {
            const id = String(c.id);
            return (
              <label key={id} className="flex items-center gap-3 text-sm text-gray-900">
                <span className="flex-1 min-w-0">{c.label || c.name}</span>
                <select value={shown.find((p) => p.cats.includes(id))?.id || ''} onChange={(e) => move(id, e.target.value)} className="h-11 max-w-[55%] rounded-xl border border-gray-300 bg-white px-2.5 text-base font-semibold">
                  {parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
