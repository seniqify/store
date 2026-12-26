// The people who do the work: days off, what they can do, cash with them, and
// each one's own work list (a secret link, no password, no shop money).
import { useState } from 'react';
import { Copy, MessageCircle, Plus, Smartphone } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { addDays, atIndia, bookingMoney, canDo, dayLong, dayNum, dayShort, daysBetween, firstName, priceKind, teamsText, waTo, weekday, whenText, workUrl, workerMessage } from '../../../utils/booking';
import { Btn, Card, Face, Field, Pill, Problem, Sheet } from '../../booking/parts';
import { cx } from '../../booking/ui';
import { useBook } from './ctx';
import { Empty, Heading } from './pieces';

export default function TeamTab() {
  const { board, today, rules, shopName, book, run, say, setDay, go, quoting, event, parts } = useBook();
  const [edit, setEdit] = useState(null);
  const cash = bookingMoney(board.bookings, today).cash;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const team = board.team;
  const copy = async (w) => { try { await navigator.clipboard.writeText(workUrl(w.key)); say(`Link copied. Send it only to ${firstName(w.name)}.`); } catch { say('Could not copy. Use the WhatsApp button.', true); } };
  return (
    <div>
      <Heading title={teamsText(team)} sub={quoting ? `One team does one ${event ? 'event' : 'job'} in a day. Two teams can take two on the same date.` : 'Two people free at 10 means two bookings at 10. Working alone? Add only yourself.'}>
        <Btn icon={Plus} onClick={() => setEdit({ name: '', job: '', phone: '', skills: null })}>{quoting ? 'Add a team' : 'Add person'}</Btn>
      </Heading>
      {team.length ? null : <div className="mt-4"><Empty>{quoting ? 'No team yet. Free dates show on your page after you add the first one.' : 'Nobody yet. Customers can book after you add the first person.'}</Empty></div>}
      <ul className="mt-4 grid gap-3.5 lg:grid-cols-2">
        {team.map((w) => {
          const n = board.bookings.filter((b) => { const d = atIndia(b.start).d; return b.worker?.id === w.id && !['cancelled', 'expired'].includes(b.st) && (quoting ? d >= today && daysBetween(today, d) <= 30 : d === today); }).length;
          const c = cash.get(w.id);
          return (
            <li key={w.id}>
              <Card className="p-4">
                <div className="flex items-center gap-3"><Face name={w.name} size={48} /><div className="flex-1 min-w-0"><p className="text-[16.5px] font-bold leading-tight">{w.name}</p><p className="text-[14px] text-gray-600">{w.job || 'All work'}</p></div>
                  <button type="button" onClick={() => { setDay(today); go(parts.calendar ? 'calendar' : 'bookings'); }} className="text-right"><b className="block text-[21px] leading-none">{n}</b><span className="text-[13px] text-gray-600">{quoting ? 'in 30 days' : 'today'}</span></button></div>
                <p className="mt-4 text-[14px] font-bold">Next 7 days <span className="font-normal text-gray-600">(tap for a day off)</span></p>
                <div className="mt-2 grid grid-cols-7 gap-1.5">
                  {week.map((d) => {
                    const shut = rules.off.includes(weekday(d)); const off = shut || w.off.includes(d);
                    return <button key={d} type="button" aria-pressed={!off} aria-label={`${dayLong(d)}, ${shut ? 'shop closed' : off ? 'day off' : 'working'}`} onClick={() => (shut ? say('Your shop is closed that day.') : run(() => book.team('off', { id: w.id, d }), off ? `${firstName(w.name)} works on ${dayLong(d)}.` : `Day off saved. Customers cannot book ${firstName(w.name)} that day.`))}
                      className={cx('rounded-xl py-1.5 text-center', off ? 'bg-gray-100 text-gray-600 line-through' : 'bg-[var(--tint)] text-[var(--tx)]')}><span className="block text-[12.5px]">{dayShort(d)}</span><b className="block text-[15px] leading-tight">{dayNum(d)}</b></button>;
                  })}
                </div>
                {c ? <div className="mt-3 flex items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-2"><span className="flex-1 text-[14.5px]"><b>{formatINR(c.amount)}</b> cash with {firstName(w.name)}</span><Btn size="sm" kind="line" onClick={() => run(async () => { for (const id of c.ids) await book.set(id, 'cashgot', {}); }, `Cash received from ${firstName(w.name)}.`)}>Got it</Btn></div> : null}
                <div className="mt-4 rounded-xl border border-gray-200 p-3">
                  <p className="text-[14px]"><b>{firstName(w.name)}’s work list on the phone.</b> <span className="text-gray-700">{w.seen ? `Last opened ${whenText(w.seen, today).toLowerCase()}.` : 'Not opened yet.'}</span></p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {w.phone ? <Btn size="sm" icon={MessageCircle} href={waTo(w.phone, workerMessage(w, shopName))}>Send it</Btn> : null}
                    <Btn size="sm" kind="line" icon={Copy} onClick={() => copy(w)}>Copy link</Btn>
                    <Btn size="sm" kind="line" icon={Smartphone} href={workUrl(w.key)}>See it</Btn>
                  </div>
                </div>
                <button type="button" onClick={() => setEdit(w)} className="mt-2 min-h-[40px] text-[14.5px] font-bold text-[var(--tx)]">Change details</button>
              </Card>
            </li>
          );
        })}
      </ul>
      {edit ? <PersonSheet w={edit} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function PersonSheet({ w, onClose }) {
  const { services, vars, book, say, quoting } = useBook();
  const list = services.filter((s) => s.name && (quoting || priceKind(s) !== 'q'));
  const [f, setF] = useState({ name: w.name, job: w.job, phone: w.phone });
  const [can, setCan] = useState(() => new Set(list.filter((s) => canDo(w, [String(s.id)])).map((s) => String(s.id))));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [ask, setAsk] = useState('');
  const input = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: k === 'phone' ? e.target.value.replace(/\D/g, '').slice(-10) : e.target.value }) });
  async function act(action, p, text) {
    setBusy(action); setError('');
    try { await book.team(action, p); say(text); onClose(); } catch (e) { setError(e.message); setBusy(''); }
  }
  const save = () => act(w.id ? 'set' : 'add', { ...f, id: w.id, skills: !list.length || can.size === list.length ? null : [...can] }, w.id ? 'Saved.' : `${quoting ? f.name.trim() : firstName(f.name)} added. Customers now see more free ${quoting ? 'dates' : 'times'}.`);
  return (
    <Sheet title={w.id ? w.name : quoting ? 'Add a team' : 'Add a person'} vars={vars} onClose={onClose}
      foot={<Btn className="flex-1" busy={busy === 'set' || busy === 'add'} disabled={!f.name.trim() || (f.phone && f.phone.length !== 10) || (list.length > 0 && !can.size)} onClick={save}>{w.id ? 'Save' : 'Add to the team'}</Btn>}>
      <div className="space-y-4">
        <Problem>{error}</Problem>
        <Field id="m-n" label="Name" maxLength={40} placeholder={quoting ? "Ganesh's team" : ''} hint="Customers see this name." {...input('name')} />
        <Field id="m-j" label={quoting ? 'About them (optional)' : 'What they do (optional)'} maxLength={40} placeholder={quoting ? '6 people' : 'AC technician, hair stylist'} {...input('job')} />
        <Field id="m-p" label="WhatsApp number (optional)" inputMode="numeric" placeholder="10 digits" hint="Only you see it. It is used to send the work list." {...input('phone')} />
        {list.length > 1 ? <div><p className="text-[13.5px] font-bold text-gray-800 mb-1.5">Which work can they do?</p><div className="flex flex-wrap gap-2">{list.map((s) => { const id = String(s.id); return <Pill key={id} on={can.has(id)} onClick={() => setCan((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; })}>{s.name}</Pill>; })}</div></div> : null}
        {w.id ? (ask ? (
          <div className="rounded-2xl bg-red-50 p-4">
            <p className="text-[15px] text-red-900">{ask === 'remove' ? `Remove ${firstName(w.name)}? The work link stops working at once.` : `Make a new link for ${firstName(w.name)}? The old one stops working at once.`}</p>
            <div className="mt-3 flex gap-2.5"><Btn kind="line" size="sm" onClick={() => setAsk('')}>No</Btn><Btn kind="red" size="sm" busy={busy === ask} onClick={() => act(ask, { id: w.id }, ask === 'remove' ? `${firstName(w.name)} removed.` : 'New link made. Send it to them.')}>Yes</Btn></div>
          </div>
        ) : <div className="flex flex-wrap gap-x-6"><button type="button" onClick={() => setAsk('newlink')} className="min-h-[44px] text-[14.5px] font-bold text-gray-800">Make a new work link</button><button type="button" onClick={() => setAsk('remove')} className="min-h-[44px] text-[14.5px] font-bold text-red-700">Remove from the team</button></div>) : null}
      </div>
    </Sheet>
  );
}
