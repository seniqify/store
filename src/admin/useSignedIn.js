// Who is signed in to one of the team's apps (Admin, Studio). `getMe` asks the
// database: null = this account may not open it; { mfa: false } = the 2-step code
// is still needed.
import { useCallback, useEffect, useState } from 'react';
import { adminSession, onAdminAuthChange } from './adminService.js';

/** { session, me, err, loadMe }: session and me are undefined while loading. Also names the page and keeps it out of Google. */
export function useSignedIn(getMe, title) {
  const [session, setSession] = useState(undefined);
  const [got, setGot] = useState(null);   // { user, me }: whose answer it is
  const [err, setErr] = useState('');

  useEffect(() => {
    document.title = title;
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, [title]);

  useEffect(() => {
    let alive = true;
    adminSession().then((s) => { if (alive) setSession(s); });
    const off = onAdminAuthChange((s) => setSession(s));
    return () => { alive = false; off(); };
  }, []);

  const user = session?.user?.id;
  const loadMe = useCallback(() => getMe().then(
    (me) => { setErr(''); setGot({ user, me }); },
    (x) => { setErr(x.message); setGot({ user, me: null }); },
  ), [getMe, user]);
  // Re-check who this is whenever the session changes (sign-in, 2-step done). What
  // is on the screen stays there meanwhile: a token is renewed every hour.
  const token = session?.access_token;
  useEffect(() => { if (token) loadMe(); }, [token, loadMe]);
  return { session, me: got && got.user === user ? got.me : undefined, err, loadMe };
}
