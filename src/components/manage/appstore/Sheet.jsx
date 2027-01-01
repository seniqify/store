import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** A small window over the dashboard. */
export default function Sheet({ title, onClose, busy = false, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={busy ? undefined : onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100">
          <p className="text-[15px] font-bold text-gray-900">{title}</p>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="ml-auto text-gray-400 hover:text-gray-600 w-11 h-11 -mr-3 flex items-center justify-center disabled:opacity-40"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 space-y-4">{children}</div>
      </div>
    </div>, document.body);
}
