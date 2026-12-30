// The people of the hotel: who does what, and the PIN of their own phone page
// (pages/TeamPage.jsx). Every change saves at once. Only for the owner.
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { agoLabel } from '../../../utils/dine';
import { ROLES, ROLE_DOES } from '../../../utils/resort';
import { stayStaff } from '../../../utils/stayService';
import { Btn, Card, Face, Field, Pill, Spinner, Switch } from '../../booking/parts';
import { useDesk } from './ctx';
import { H, Note, Pills, Sub } from './pieces';

const digits = (v) => v.replace(/\D/g, '').slice(0, 4);
const NEW = { name: '', role: 'house', sex: '', pin: '' };

function Person({ w, busy, save }) {
  const [pin, setPin] = useState(null);              // the new PIN while it is written
  const [sure, setSure] = useState(false);
  const seen = !w.active ? 'Switched off' : !w.pin ? 'No PIN, only a name' : w.seenAt ? `Last here ${agoLabel(w.seenAt) === 'just now' ? 'just now' : `${agoLabel(w.seenAt)} ago`}` : 'Not signed in yet';
  return (
    <li className="px-5 py-3.5 border-t border-gray-100">
      <div className="flex items-center gap-3">
        <Face name={w.name} size={38} />
        <span className="flex-1 min-w-0"><b className="block text-[15px]">{w.name}</b><span className="block text-[13.5px] text-gray-600">{ROLES[w.role]}{w.role === 'spa' && w.sex ? `, ${w.sex === 'f' ? 'lady' : 'man'}` : ''}. {seen}</span></span>
        <Switch on={w.active} disabled={busy} label={`${w.name} works here`} onClick={() => save('set', { id: w.id, active: !w.active }, w.active ? `${w.name} is switched off and signed out.` : `${w.name} can work again.`)} />
      </div>
      {pin !== null ? (
        <form className="mt-2.5 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (pin.length === 4 && await save('set', { id: w.id, pin }, `${w.name} has a new PIN. The old one stopped working.`)) setPin(null); }}>
          <Field id={`sf-${w.id}`} className="w-[130px]" label="New PIN" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
          <Btn type="submit" disabled={pin.length !== 4} busy={busy}>Save</Btn><Btn kind="plain" onClick={() => setPin(null)}>Cancel</Btn>
        </form>
      ) : sure ? (
        <div className="mt-2.5 flex items-center gap-2"><span className="flex-1 text-[14px]">Remove {w.name}?</span><Btn size="sm" kind="red" busy={busy} onClick={() => save('remove', { id: w.id }, `${w.name} is removed.`)}>Yes, remove</Btn><Btn size="sm" kind="plain" onClick={() => setSure(false)}>No</Btn></div>
      ) : (
        <div className="mt-1 ml-[50px] flex gap-4">{[[w.pin ? 'New PIN' : 'Give a PIN', () => setPin('')], ['Remove', () => setSure(true)]].map(([t, f]) => <button key={t} type="button" onClick={f} className="min-h-[40px] text-[13.5px] font-bold text-[var(--tx)] underline underline-offset-2">{t}</button>)}</div>
      )}
    </li>
  );
}

export default function StaffTab() {
  const { slug, pin, run, more, go, hotel, stay, reTeam } = useDesk();
  const [list, setList] = useState(null);
  const [f, setF] = useState(NEW);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState('');
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/${slug}/team`;
  const load = useCallback(() => stayStaff(slug, pin).then(setList, (e) => setBad(e.message)), [slug, pin]);
  useEffect(() => { load(); }, [load]);

  const save = async (action, p, ok) => {
    setBusy(true); setBad('');
    const x = await run(() => stayStaff(slug, pin, action, p).then((l) => { setList(l); return true; }), ok);
    setBusy(false);
    if (x) { reTeam(); if (action === 'remove' || action === 'set') stay.reload(); }
    return x;
  };
  const roles = Object.keys(ROLES).filter((r) => (r === 'spa' ? more.spa : r === 'act' ? more.act : true));
  const add = async (e) => {
    e.preventDefault();
    const m = f.name.trim().length < 2 ? 'Write the name.' : f.pin && f.pin.length !== 4 ? 'A PIN has 4 digits.' : f.role === 'desk' && !f.pin ? 'The front desk needs a PIN.' : '';
    if (m) { setBad(m); return; }
    if (await save('add', { name: f.name.trim(), role: f.role, ...(f.role === 'spa' && f.sex ? { sex: f.sex } : {}), ...(f.pin ? { pin: f.pin } : {}) }, `${f.name.trim()} is on the list.`)) setF({ ...NEW, role: f.role });
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* not allowed */ } };
  if (!list) return bad ? <Card className="p-6"><p className="text-[15px]">{bad}</p><Btn kind="line" size="sm" className="mt-3" onClick={() => { setBad(''); load(); }}>Try again</Btn></Card> : <Spinner />;
  return (
    <div className="grid gap-5 items-start lg:grid-cols-[minmax(0,1fr)_380px]">
      <Card>
        <H>Your people</H>
        {list.length ? <ul>{list.map((w) => <Person key={w.id} w={w} busy={busy} save={save} />)}</ul> : <p className="px-5 pb-5 text-[14.5px] text-gray-700">Nobody yet. Write the first name: you can give work to a person even when they have no phone.</p>}
      </Card>
      <div className="space-y-5">
        <Card className="p-5">
          <h2 className="text-[16.5px] font-extrabold">Add a person</h2>
          <form onSubmit={add} className="mt-3">
            <Field id="sf-name" label="Name" autoComplete="off" maxLength={20} value={f.name} onChange={(e) => { setBad(''); setF({ ...f, name: e.target.value }); }} />
            <Sub>What do they do?</Sub>
            <div className="flex flex-wrap gap-2">{roles.map((r) => <Pill key={r} on={f.role === r} onClick={() => setF({ ...f, role: r })}>{ROLES[r]}</Pill>)}</div>
            <p className="mt-2 text-[13.5px] text-gray-600">{ROLE_DOES[f.role]}. They see only this on their phone.</p>
            {f.role === 'spa' ? <><Sub>Guests may ask for a lady or a man</Sub><Pills list={[['f', 'Lady'], ['m', 'Man']]} value={f.sex} onPick={(sex) => setF({ ...f, sex: f.sex === sex ? '' : sex })} /></> : null}
            <Field id="sf-pin" className="mt-4" label={f.role === 'desk' ? '4-digit PIN' : '4-digit PIN (if they use a phone)'} inputMode="numeric" autoComplete="off" value={f.pin} onChange={(e) => { setBad(''); setF({ ...f, pin: digits(e.target.value) }); }} />
            {bad ? <p role="alert" className="mt-2 text-[14px] font-semibold text-red-700">{bad}</p> : null}
            <Btn type="submit" busy={busy} className="mt-4 w-full">Add</Btn>
          </form>
        </Card>
        <Card className="p-5">
          <h2 className="text-[16.5px] font-extrabold">Their page</h2>
          <p className="mt-1 text-[14px] text-gray-700">Each person opens this on their own phone and signs in with their PIN. They do not see your sales or settings.</p>
          <p className="mt-3 rounded-xl bg-gray-100 px-3 py-3 text-[14px] font-semibold break-all">{url.replace(/^https?:\/\/(www\.)?/, '')}</p>
          <div className="mt-2.5 grid grid-cols-3 gap-2"><Btn size="sm" kind="line" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Btn><Btn size="sm" kind="line" icon={MessageCircle} href={`https://wa.me/?text=${encodeURIComponent(`${hotel}: open this page and sign in with your PIN.\n${url}`)}`}>Send</Btn><Btn size="sm" kind="line" icon={ExternalLink} href={url}>Open</Btn></div>
        </Card>
        {more.kind === 'lodge' ? null : <Note>Waiters and the kitchen have their own pages. You find them in <button type="button" onClick={() => go('tables')} className="font-bold text-[var(--tx)] underline underline-offset-2">Kitchen and tables</button>, Settings.</Note>}
      </div>
    </div>
  );
}
