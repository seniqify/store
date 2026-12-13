// The departments a manager runs (part 10, founder 2026-12-10: Nitin runs Calling
// + Field, not Ads & leads). Tick one or more; "Every department" (no tick) sees
// the whole team and sets the team's shared rules. Same cards as Add person.
import { DEPARTMENTS } from './adminLogic.js';
import { muted } from './adminStyles.js';

const card = (on) => `flex-1 min-w-[130px] text-left rounded-xl border px-3 py-2.5 cursor-pointer ${on ? 'border-emerald-500 bg-[#173a2b]' : 'border-[#2b3b32] bg-[#0e1612] hover:bg-[#16211b]'}`;

export default function ManagerDepts({ value = [], onChange }) {
  const toggle = (k) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div role="group" aria-label="Departments this manager runs" className="flex flex-wrap gap-2">
      {DEPARTMENTS.map((d) => (
        <button key={d.key} type="button" role="checkbox" aria-checked={value.includes(d.key)} onClick={() => toggle(d.key)} className={card(value.includes(d.key))}>
          <span className="flex items-center gap-2 text-[14px] font-bold text-[#e7efe9]">
            <span aria-hidden="true" className={`w-4 h-4 rounded border grid place-items-center text-[11px] ${value.includes(d.key) ? 'bg-emerald-500 border-emerald-500 text-[#052e1f]' : 'border-[#4b5e53]'}`}>{value.includes(d.key) ? '✓' : ''}</span>
            <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />{d.label}
          </span>
          <span className={`block text-[12px] mt-0.5 ${muted}`}>{d.sub}</span>
        </button>
      ))}
      <button type="button" role="checkbox" aria-checked={!value.length} onClick={() => onChange([])} className={card(!value.length)}>
        <span className="flex items-center gap-2 text-[14px] font-bold text-[#e7efe9]"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: '#6ee7b7' }} />Every department</span>
        <span className={`block text-[12px] mt-0.5 ${muted}`}>Sees the whole team and sets the shared rules</span>
      </button>
    </div>
  );
}
