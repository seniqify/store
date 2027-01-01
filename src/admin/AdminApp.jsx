// PocketLink Admin: admin.pocketlink.store (and /admin on the main site, for
// previews). Sign-in, then 2-step sign-in with an authenticator app, then the
// control center. Who may see and change what is decided by the database
// (supabase/admin-part1-forward.sql) on every call; this app only hides what a
// role cannot use.
import { useEffect, useMemo, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { adminSignOut, adminMe, requestsList } from './adminService.js';
import { useSignedIn } from './useSignedIn.js';
import { Frame, Login, NotOnTeam, TwoStep } from './signIn.jsx';
import { ROLE_LABEL, canDo } from './adminLogic.js';
import { AdminCtx, useAdmin } from './adminContext.js';
import { Icon, Notice, Spinner } from './ui.jsx';
import { btn } from './adminStyles.js';
import AdminHome from './AdminHome.jsx';
import AdminStores from './AdminStores.jsx';
import AdminStore from './AdminStore.jsx';
import AdminBilling from './AdminBilling.jsx';
import AdminLog from './AdminLog.jsx';
import AdminManagerLog from './AdminManagerLog.jsx';
import AdminOrders from './AdminOrders.jsx';
import AdminPeople from './AdminPeople.jsx';
import AdminCoins from './AdminCoins.jsx';
import AdminAppStore from './AdminAppStore.jsx';
import AdminInvoices from './AdminInvoices.jsx';
import AdminSystem from './AdminSystem.jsx';
import AdminSalary, { AdminSalaryPerson } from './AdminSalary.jsx';
import AdminSalarySetup from './AdminSalarySetup.jsx';
import AdminSalesTeam from './AdminSalesTeam.jsx';
import AdminAddPerson from './AdminAddPerson.jsx';
import AdminRequests from './AdminRequests.jsx';
import AdminIncentives from './AdminIncentives.jsx';

const BG = 'bg-[#0a0f0c] text-[#e7efe9]';
const APP = Object.freeze({
  name: 'PocketLink Admin', host: 'admin.pocketlink.store', who: 'For the PocketLink admin team only. A 2-step code comes next.', why: 'Admin can change every shop, so it needs a second step.',
  no: 'Not on the admin team', ask: 'This account cannot open PocketLink Admin. Ask the owner to add you.',
});

const MENU = [
  ['', 'Home', 'home'], ['stores', 'Stores', 'store'], ['orders', 'Orders and delivery', 'box'], ['billing', 'Billing and plans', 'card'],
  ['invoices', 'Invoices', 'list'], ['coins', 'Coins and WhatsApp', 'coin'], ['app-store', 'App store', 'store'], ['people', 'People and access', 'people'], ['team', 'Sales team', 'people'], ['requests', 'Requests', 'list'],
  ['salary', 'Salary', 'wallet'], ['incentives', 'Incentives', 'coin'], ['manager-log', 'CRM manager log', 'list'], ['system', 'System and switches', 'server'],
  ['log', 'Audit log', 'list'],
];
// Who sees which menu item (the database checks again on every call).
const SEES = {
  'app-store': (r) => canDo(r, 'money'),
  team: (r) => canDo(r, 'people') || canDo(r, 'salary'), requests: (r) => canDo(r, 'people') || canDo(r, 'salary'),
  salary: (r) => canDo(r, 'salary'), incentives: (r) => canDo(r, 'salary'),
  'manager-log': (r) => canDo(r, 'people') || canDo(r, 'salary'),
};

function Shell({ children }) {
  const { me, path } = useAdmin();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) { setSeen(pathname); setOpen(false); }
  // Requests waiting for a decision: a number next to Requests in the menu.
  const [waiting, setWaiting] = useState(0);
  const seesRequests = SEES.requests(me.role);
  useEffect(() => {
    if (!seesRequests) return undefined;
    let alive = true;
    requestsList(false).then((l) => { if (alive) setWaiting(l.filter((r) => r.status === 'pending').length); }).catch(() => {});
    return () => { alive = false; };
  }, [pathname, seesRequests]);
  const link = ({ isActive }) => `flex items-center gap-2.5 min-h-10 px-3 rounded-xl text-[14px] no-underline ${isActive ? 'bg-[#173a2b] text-[#ecfdf5] font-bold' : 'text-[#a9bdb2] font-medium hover:bg-[#16211b] hover:text-[#e7efe9]'}`;
  const nav = (
    <nav aria-label="Admin" className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5 px-1.5">
        <span aria-hidden="true" className="w-9 h-9 rounded-xl bg-emerald-500 text-[#052e1f] grid place-items-center font-extrabold text-[13px]">PL</span>
        <div><div className="font-extrabold text-[15px]">PocketLink Admin</div><div className="text-[12px] text-[#8fa69a]">admin.pocketlink.store</div></div>
      </div>
      <div className="flex flex-col gap-0.5">
        {MENU.filter(([p]) => !SEES[p] || SEES[p](me.role)).map(([p, t, icon]) => (
          <NavLink key={p || 'home'} to={path(p)} end={!p} className={link}><Icon name={icon} />{t}
            {p === 'requests' && waiting > 0 && <span aria-label={`${waiting} waiting`} className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-amber-950 text-[12px] font-extrabold grid place-items-center">{waiting}</span>}
          </NavLink>
        ))}
        <a href="https://crm.pocketlink.store" target="_blank" rel="noreferrer" className={link({ isActive: false })}><Icon name="phone" />Sales CRM<Icon name="ext" size={14} className="ml-auto opacity-60" /></a>
      </div>
    </nav>
  );
  const who = (
    <div className="flex items-center gap-2.5 border-t border-[#1d2a23] pt-3.5 px-1.5">
      <span aria-hidden="true" className="w-9 h-9 rounded-full bg-amber-200 text-amber-900 grid place-items-center font-extrabold text-[12px]">{String(me.name || '?').slice(0, 2).toUpperCase()}</span>
      <div className="flex-1 min-w-0"><div className="text-[14px] font-bold truncate">{me.name}</div><div className="text-[12px] text-[#8fa69a]">{ROLE_LABEL[me.role]} · 2-step on</div></div>
      <button type="button" aria-label="Sign out" onClick={() => adminSignOut()} className="w-9 h-9 rounded-xl border border-[#2b3b32] bg-[#16211b] text-[#c8d6ce] grid place-items-center cursor-pointer"><Icon name="out" size={16} /></button>
    </div>
  );
  return (
    <div className={`min-h-screen ${BG}`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <aside className="hidden lg:flex lg:flex-col justify-between w-[248px] fixed inset-y-0 left-0 z-30 bg-[#0d1410] border-r border-[#1d2a23] px-3.5 py-5 overflow-y-auto">{nav}{who}</aside>
      <header className="lg:hidden flex items-center gap-2.5 h-14 px-4 bg-[#0d1410] border-b border-[#1d2a23]">
        <button type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)} className="w-9 h-9 rounded-xl border border-[#2b3b32] bg-[#16211b] text-[#e7efe9] grid place-items-center cursor-pointer"><Icon name={open ? 'x' : 'menu'} /></button>
        <span className="font-extrabold">PocketLink Admin</span>
      </header>
      {open && <div className="lg:hidden bg-[#0d1410] border-b border-[#1d2a23] px-3.5 py-4 space-y-4">{nav}{who}</div>}
      <main className="lg:ml-[248px] min-w-0 px-4 lg:px-7 py-6 pb-16">{children}</main>
    </div>
  );
}

export default function AdminApp({ base = '' }) {
  const { session, me, err, loadMe } = useSignedIn(adminMe, APP.name);
  const navigate = useNavigate();

  const value = useMemo(() => ({
    me, base,
    path: (p = '') => (p ? `${base}/${p}` : `${base}/`),
    go: (p = '') => navigate(p ? `${base}/${p}` : `${base}/`),
    reloadMe: loadMe,
  }), [me, base, navigate, loadMe]);

  if (session === undefined) return <div className={`min-h-screen ${BG}`}><Spinner /></div>;
  if (!session) return <Login app={APP} />;
  if (me === undefined) return <div className={`min-h-screen ${BG}`}><Spinner /></div>;
  if (err) return <Frame app={APP}><Notice>{err}</Notice><button type="button" className={`${btn.ghost} w-full`} onClick={() => adminSignOut()}>Sign out</button></Frame>;
  if (!me) return <NotOnTeam app={APP} />;
  if (!me.mfa) return <TwoStep app={APP} onDone={async () => { await loadMe(); }} />;

  return (
    <AdminCtx.Provider value={value}>
      <Shell>
        <Routes>
          <Route index element={<AdminHome />} />
          <Route path="stores" element={<AdminStores />} />
          <Route path="stores/:slug" element={<AdminStore />} />
          <Route path="billing" element={<AdminBilling />} />
          <Route path="log" element={<AdminLog />} />
          <Route path="manager-log" element={<AdminManagerLog />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="people" element={<AdminPeople />} />
          <Route path="coins" element={<AdminCoins />} />
          <Route path="app-store" element={<AdminAppStore />} />
          <Route path="invoices" element={<AdminInvoices />} />
          <Route path="system" element={<AdminSystem />} />
          <Route path="team" element={<AdminSalesTeam />} />
          <Route path="team/new" element={<AdminAddPerson />} />
          <Route path="requests" element={<AdminRequests />} />
          <Route path="incentives" element={<AdminIncentives />} />
          <Route path="salary" element={<AdminSalary />} />
          <Route path="salary/setup" element={<AdminSalarySetup />} />
          <Route path="salary/:month" element={<AdminSalary />} />
          <Route path="salary/:month/:userId" element={<AdminSalaryPerson />} />
          <Route path="*" element={<Navigate to={value.path()} replace />} />
        </Routes>
      </Shell>
    </AdminCtx.Provider>
  );
}
