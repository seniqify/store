import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Monitor, Smartphone } from 'lucide-react';
import { mainBtn } from './kit';

/**
 * The shop's real page in a frame, with a theme or a widget that only the owner sees
 * (src/utils/tryOn.js). `app`: a widget's settings, `look`: the design of a theme
 * made in Studio; the frame asks for them here.
 */
export default function TryOn({ name, src, app = null, look = null, hint, action, onAction, onClose, wide, btn }) {
  const [screen, setScreen] = useState(wide ? 'computer' : 'phone');
  const [ready, setReady] = useState(false);
  const frame = useRef(null);
  // Before the frame is on the page: it reads this while it starts.
  const [given] = useState(() => { window.__plTryApp = app?.set || null; window.__plTryLook = look; return true; });
  useEffect(() => {
    const was = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = was; window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  useEffect(() => () => { delete window.__plTryApp; delete window.__plTryLook; }, []);
  // A widget lower down on the page: go to it once it is drawn.
  useEffect(() => {
    if (!ready || !app) return undefined;
    // Photos above it that are still loading push it down, so look again a few times.
    let left = 40; let seen = 0;
    const id = setInterval(() => {
      const win = frame.current?.contentWindow; const at = win?.document.querySelector(`[data-app="${app.id}"]`); left -= 1;
      const el = at && !at.offsetHeight ? at.querySelector('section') : at;   // one from Studio stands in a box without a size
      if (el) {
        const r = el.getBoundingClientRect(); const mid = r.top + r.height / 2; seen += 1;
        if (mid < win.innerHeight * 0.2 || mid > win.innerHeight * 0.8) el.scrollIntoView({ behavior: 'instant', block: 'center' });
      }
      if (seen >= 8 || left <= 0) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [ready, app, screen]);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col bg-gray-200" role="dialog" aria-modal="true" aria-label={`Trying ${name}`}>
      <div className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-[#061310] text-white">
        <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 min-h-11 px-2.5 rounded-xl text-[14px] font-bold hover:bg-white/10"><ArrowLeft size={18} />Back</button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[14px] font-bold truncate">{name}</p>
          <p className="text-[12.5px] text-white/75 truncate">{hint || 'Only you can see this'}</p>
        </div>
        {wide && (
          <div className="flex rounded-xl bg-white/10 p-1" role="group" aria-label="Screen">
            {[['phone', Smartphone, 'Phone'], ['computer', Monitor, 'Computer']].map(([k, I, label]) => (
              <button key={k} type="button" aria-pressed={screen === k} onClick={() => setScreen(k)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px] font-semibold ${screen === k ? 'bg-white text-gray-900' : 'text-white/80 hover:text-white'}`}><I size={16} />{label}</button>
            ))}
          </div>
        )}
        {action && <button type="button" onClick={onAction} className={`${mainBtn} px-4`} style={{ backgroundColor: btn }}>{action}</button>}
      </div>
      <div className="relative flex-1 min-h-0 flex justify-center">
        {!ready && <p className="absolute inset-0 grid place-items-center text-[14px] text-gray-600">Opening your page…</p>}
        {given && <iframe ref={frame} key={src} src={src} title={`Your page with ${name}`} onLoad={() => setReady(true)}
          className={`relative border-0 h-full bg-white ${screen === 'phone' && wide ? 'w-[400px] max-h-[860px] my-auto shadow-xl rounded-[22px]' : 'w-full'} ${ready ? '' : 'opacity-0'}`} />}
      </div>
    </div>, document.body);
}
