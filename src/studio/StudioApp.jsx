// PocketLink Studio: studio.pocketlink.store (and /admin/studio on the main site,
// for previews). The PocketLink team makes App store themes here. Who may open it
// and what they may do is decided by the database on every call
// (supabase/studio-1-forward.sql); this app only hides what a person cannot use.
import { useCallback, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { adminSignOut } from '../admin/adminService.js';
import { Frame, Login, NotOnTeam, TwoStep } from '../admin/signIn.jsx';
import { btn } from '../admin/adminStyles.js';
import { Notice, Spinner } from '../admin/ui.jsx';
import { useSignedIn } from '../admin/useSignedIn.js';
import { studioMe } from './studioService.js';
import StudioEditor from './StudioEditor.jsx';
import StudioHome from './StudioHome.jsx';
import './studio.css';

const APP = Object.freeze({
  name: 'PocketLink Studio', host: 'studio.pocketlink.store', who: 'For the PocketLink team only. Use your Admin or CRM email and password. A 2-step code comes next.', why: 'What is made here is sold to shops, so it needs a second step.',
  no: 'Not on the Studio team', ask: 'This account cannot open PocketLink Studio. Ask an Owner or Admin to add you.',
});

export default function StudioApp({ base = '' }) {
  const { session, me, err, loadMe } = useSignedIn(studioMe, APP.name);
  const path = useCallback((p = '') => `${base}/${p}`, [base]);
  useEffect(() => { if (!document.getElementById('pl-studio-inter')) document.head.appendChild(Object.assign(document.createElement('link'), { id: 'pl-studio-inter', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap' })); }, []);
  const wait = <div className="min-h-screen bg-[#0a0f0c]"><Spinner /></div>;
  if (session === undefined) return wait;
  if (!session) return <Login app={APP} />;
  if (me === undefined) return wait;
  if (err) return <Frame app={APP}><Notice>{err}</Notice><button type="button" className={`${btn.ghost} w-full`} onClick={() => adminSignOut()}>Sign out</button></Frame>;
  if (!me) return <NotOnTeam app={APP} />;
  if (!me.mfa) return <TwoStep app={APP} onDone={loadMe} />;
  return (
    <Routes>
      <Route index element={<StudioHome me={me} path={path} />} />
      <Route path="t/:id" element={<StudioEditor me={me} path={path} />} />
      <Route path="*" element={<Navigate to={path()} replace />} />
    </Routes>
  );
}
