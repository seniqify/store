// A theme's draft on this screen: every change, back and forth, and saving it by
// itself. Two people on one theme never overwrite each other: the database refuses
// the second save, and the screen asks what to do (`clash`).
import { useCallback, useEffect, useRef, useState } from 'react';
import { studioSave } from './studioService.js';

export function useDraft(id, first, rev) {
  const [{ doc, past, next }, setAll] = useState({ doc: first, past: [], next: [] });
  const [saved, setSaved] = useState(first); const [save, setSave] = useState({ s: 'saved' }); const [clash, setClash] = useState(null);
  const step = useRef({ key: '', at: 0 }); const live = useRef({ doc: first, saved: first, rev, going: null });
  useEffect(() => { live.current.doc = doc; }, [doc]);

  // Changes with the same key, close together, are one step of undo (typing, a slider).
  const write = useCallback((patch, key = '') => {
    const at = Date.now(); const same = Boolean(key) && step.current.key === key && at - step.current.at < 1500; step.current = { key, at };
    setAll((a) => ({ doc: { ...a.doc, ...patch }, past: same && a.past.length ? a.past : [...a.past.slice(-99), a.doc], next: [] }));
  }, []);
  const undo = useCallback(() => { step.current = { key: '', at: 0 }; setAll((a) => (a.past.length ? { doc: a.past[a.past.length - 1], past: a.past.slice(0, -1), next: [...a.next, a.doc] } : a)); }, []);
  const redo = useCallback(() => { step.current = { key: '', at: 0 }; setAll((a) => (a.next.length ? { doc: a.next[a.next.length - 1], next: a.next.slice(0, -1), past: [...a.past, a.doc] } : a)); }, []);

  // Saves what is there now, one save at a time. True when all of it is in the database.
  const flush = useCallback(async () => {
    const L = live.current;
    while (L.going || L.doc !== L.saved) {
      if (L.going) { await L.going; continue; }
      const sent = L.doc; setSave({ s: 'busy' });
      L.going = studioSave(id, L.rev, sent).catch((e) => ({ ok: false, why: e.offline ? 'offline' : 'error', text: e.message }));
      const r = await L.going; L.going = null;
      if (!r.ok) {
        setSave({ s: 'bad', text: r.why === 'offline' ? 'No connection, not saved' : r.why === 'gone' ? 'Deleted by somebody' : 'Not saved', why: r.text });
        if (r.why === 'other' || r.why === 'gone') setClash(r);
        return false;
      }
      L.rev = r.rev; L.saved = sent; setSaved(sent);
    }
    setSave({ s: 'saved' }); return true;
  }, [id]);

  const open = doc !== saved; const bad = save.s === 'bad';
  useEffect(() => { if (!open || clash || bad) return undefined; const t = setTimeout(flush, 1100); return () => clearTimeout(t); }, [open, doc, clash, bad, flush]);
  // No connection: tried again until it works.
  useEffect(() => { if (!bad || clash) return undefined; const t = setInterval(flush, 6000); return () => clearInterval(t); }, [bad, clash, flush]);
  useEffect(() => { if (!open) return undefined; const on = (e) => e.preventDefault(); window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on); }, [open]);

  const setRev = useCallback((n) => { live.current.rev = n; }, []); const getRev = useCallback(() => live.current.rev, []);
  return { doc, write, undo, redo, back: past.length > 0, forth: next.length > 0, flush, save, clash, setRev, getRev };
}
