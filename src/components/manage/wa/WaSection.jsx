import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { shellColors } from '../../../utils/dashboardShell';
import { phoneText } from '../../../utils/waView';
import { Chip, WaCtx, cx, useWidth } from './waUi';
import WaConnect, { ConnectFlow } from './WaConnect';
import WaOverview from './WaOverview';
import WaChats from './WaChats';
import WaCampaigns from './WaCampaigns';
import WaTemplates from './WaTemplates';
import WaAutomatic from './WaAutomatic';

/**
 * Manage -> WhatsApp for a shop that may connect its own number (approved
 * mockup, 25 December 2026). Before it is connected: the page that explains it,
 * and Automatic, which is the WhatsApp page every shop has today. After: five
 * sections. Every other shop never loads this file (ManageStore.jsx).
 *
 *   wa     { state, refresh } of useWaState: wa_state, asked again while open
 *   open   the section to start on: 'auto' from the "Add Coins" buttons
 */
const TABS = [['overview', 'Overview'], ['chats', 'Chats'], ['campaigns', 'Campaigns'], ['templates', 'Templates'], ['auto', 'Automatic']];
const FIRST = [['connect', 'Your own number'], ['auto', 'Automatic messages']];

export default function WaSection({ slug, pin, config, themeColor = '#0d9488', name = '', wa, open = '', wide, cartAllowed, onGoTab }) {
  const { state, refresh } = wa;
  const connected = Boolean(state.account?.connected);
  const [box, W] = useWidth(); const phone = W < 640;
  const [at, setAt] = useState({ tab: open || (connected ? 'overview' : 'connect'), x: null, k: 0 });
  const [flow, setFlow] = useState(false); const [note, setNote] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);

  const go = useCallback((tab, x = null) => { setAt((s) => ({ tab, x, k: s.k + 1 })); window.scrollTo?.(0, 0); }, []);
  const toast = useCallback((t) => setNote({ t, k: Date.now() }), []);
  const newCampaign = useCallback((x = {}) => go('campaigns', { wiz: x }), [go]);
  const vars = useMemo(() => { const c = shellColors(themeColor); return { '--ac': c.accent, '--bt': c.button, '--tint': c.tint }; }, [themeColor]);

  const tabs = connected ? TABS : FIRST;
  const tab = tabs.some(([k]) => k === at.tab) ? at.tab : tabs[0][0];
  const ctx = { slug, pin, config, name, state, refresh, W, phone, wide, vars, now, go, toast, newCampaign, onGoTab, cartAllowed, themeColor };
  const Page = { overview: WaOverview, chats: WaChats, campaigns: WaCampaigns, templates: WaTemplates, auto: WaAutomatic }[tab];
  const start = () => setFlow(true);
  return (
    <WaCtx.Provider value={ctx}>
      <div ref={box} style={vars} className="text-gray-900">
        <div className="flex items-end gap-3 border-b border-gray-200">
          <nav aria-label="WhatsApp sections" className="flex-1 min-w-0 flex gap-1 overflow-x-auto scrollbar-hide">
            {tabs.map(([k, l]) => (
              <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={(e) => { e.currentTarget.scrollIntoView?.({ inline: 'center', block: 'nearest' }); go(k); }}
                className={cx('h-12 px-3 text-[14.5px] font-bold shrink-0 border-b-[3px] inline-flex items-center gap-1.5', tab === k ? 'border-[var(--ac)] text-[var(--bt)]' : 'border-transparent text-gray-600 hover:text-gray-900')}>
                {l}{k === 'chats' && state.unread > 0 ? <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[12px] grid place-items-center">{state.unread}</span> : null}
              </button>
            ))}
          </nav>
          {connected && W > 720 ? <span className="pb-3"><Chip tone="green" icon={Check}>{phoneText(state.account.phone)}</Chip></span> : null}
        </div>
        <div className="pt-5">
          {tab === 'connect' ? <WaConnect onStart={start} /> : <Page key={`${tab}${at.k}`} x={at.x} onConnect={start} />}
        </div>
        {flow ? <ConnectFlow onClose={() => setFlow(false)} /> : null}
        {note ? createPortal(<div role="status" key={note.k} className="fixed left-1/2 -translate-x-1/2 bottom-40 lg:bottom-8 z-[90] w-max max-w-[88vw] animate-pl-fade-up"><p className="rounded-xl bg-gray-900 text-white px-4 py-3 text-[14.5px] font-semibold shadow-xl">{note.t}</p></div>, document.body) : null}
      </div>
    </WaCtx.Provider>
  );
}
