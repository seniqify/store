import { useEffect } from 'react';
import { X, Share, SquarePlus } from 'lucide-react';

/**
 * iPhone and iPad: Safari has no Install button for websites, so this sheet
 * shows the three taps (mockup screen 4). `name` is what lands on the home
 * screen: "PocketLink" for the dashboard, the shop's name for a shop.
 */
export default function IphoneGuide({ open, onClose, name = 'PocketLink', icon = '/pocketlink-app-192.png', themeColor = '#065f46', alertsNote = true }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;

  const step = (n, title, art) => (
    <li className="flex gap-3 items-start">
      <span className="w-7 h-7 rounded-full text-white text-[13px] font-bold flex items-center justify-center flex-shrink-0" style={{ backgroundColor: themeColor }}>{n}</span>
      <div className="flex-1 min-w-0 space-y-2">
        <p className="text-sm font-semibold text-gray-900 mt-0.5">{title}</p>
        {art}
      </div>
    </li>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-900/45" role="dialog" aria-modal="true" aria-labelledby="iphone-guide-h"
         onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-7 space-y-4 max-h-[92vh] overflow-y-auto"
           style={{ paddingBottom: 'max(1.75rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-3">
          <img src={icon} alt="" className="w-12 h-12 rounded-xl object-cover" />
          <div className="flex-1 min-w-0">
            <h2 id="iphone-guide-h" className="text-[17px] font-extrabold text-gray-900">Add {name} to your iPhone</h2>
            <p className="text-xs text-gray-500 mt-0.5">3 taps in Safari{alertsNote ? '. Then alerts work too.' : '.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -mr-2 rounded-xl flex items-center justify-center text-gray-500 hover:bg-gray-100">
            <X size={20} />
          </button>
        </div>
        <ol className="list-none m-0 p-0 space-y-4">
          {step(1, 'Tap the Share button at the bottom', (
            <div className="h-11 rounded-xl bg-gray-100 flex items-center justify-center">
              <span className="w-11 h-9 rounded-lg border-2 flex items-center justify-center" style={{ borderColor: themeColor, color: themeColor }}>
                <Share size={18} aria-hidden="true" />
              </span>
            </div>
          ))}
          {step(2, 'Scroll down, tap “Add to Home Screen”', (
            <div className="rounded-xl bg-gray-100 px-3 min-h-11 flex items-center justify-between text-sm font-bold" style={{ color: themeColor }}>
              Add to Home Screen <SquarePlus size={18} aria-hidden="true" />
            </div>
          ))}
          {step(3, 'Tap “Add” at the top right', (
            <div className="rounded-xl bg-gray-100 px-3 h-10 flex items-center justify-between text-[13px]">
              <span className="text-gray-500">Cancel</span>
              <span className="font-semibold text-gray-900">Add to Home Screen</span>
              <span className="font-extrabold rounded-lg border-2 px-2" style={{ borderColor: themeColor, color: themeColor }}>Add</span>
            </div>
          ))}
        </ol>
        {alertsNote && (
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 leading-relaxed">
            Do this in Safari. On iPhone, alerts work only from the home-screen icon (iPhone software 16.4 or newer).
          </p>
        )}
        <button type="button" onClick={onClose} className="w-full h-12 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: themeColor }}>
          Got it
        </button>
      </div>
    </div>
  );
}
