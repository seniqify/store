// The calendar of a shop that quotes: five weeks at a time, who has which date,
// who asked for one, and how many teams are still free. A date opens a window.
import { atIndia, firstName, freeTeams, isLive, weekday } from '../../../utils/booking';
import Month from '../../booking/Month';
import { Btn, Card } from '../../booking/parts';
import { useBook } from './ctx';

const JOB = { unpaid: '#b45309', done: '#047857' };

export default function EventCal() {
  const { board, today, wide, rules, event, setSheet, go } = useBook();
  if (!board.team.length) {
    return <Card className="p-6 text-center"><p className="text-[15.5px]">{event ? 'Add your team first. Two teams mean two events on one day.' : 'Add who does the work first. Two teams mean two jobs on one day.'}</p><Btn className="mt-3" onClick={() => go('team')}>Add a team</Btn></Card>;
  }
  const jobs = new Map(); const asked = new Map();
  const put = (m, d, x) => { if (d) m.set(d, [...(m.get(d) || []), x]); };
  board.bookings.filter((b) => isLive(b) || ['done', 'unpaid'].includes(b.st)).forEach((b) => put(jobs, atIndia(b.start).d, b));
  board.quotes.filter((q) => ['ask', 'sent', 'late'].includes(q.st)).forEach((q) => put(asked, q.d, q));
  const n = board.team.length; const many = n === 1 ? (event ? '1 event fits' : '1 job fits') : `${n} ${event ? 'events' : 'jobs'} fit`;
  const look = (d) => {
    const b = jobs.get(d) || []; const q = asked.get(d) || []; const free = freeTeams(board, d);
    const shut = rules.off.includes(weekday(d)); const full = d >= today && free === 0 && !shut;
    const say = [b.length ? `${b.length} booked` : '', q.length ? `${q.length} asked` : '', shut ? 'closed' : d >= today ? (free ? `${free} free` : 'full') : ''].filter(Boolean).join(', ');
    const off = d < today && !b.length;
    if (!wide) {
      const t = b.length && d < today ? 'Done' : shut && !b.length ? 'Closed' : full ? 'Full' : b.length ? `${free} left` : q.length ? 'Asked' : '';
      return { t, say, off, cls: b.length ? 'bg-[var(--tint)] text-[var(--tx)]' : full ? 'bg-gray-100 text-gray-700' : q.length ? 'bg-amber-50 text-amber-900' : 'text-gray-900 hover:bg-gray-100' };
    }
    return {
      say, off, cls: b.length && full ? 'bg-[var(--tint)] border-[var(--ac)]/40' : shut ? 'bg-gray-50 border-gray-200' : 'border-gray-200 hover:bg-gray-50',
      body: (
        <span className="mt-1.5 space-y-1 w-full block">
          {b.slice(0, 3).map((x) => <span key={x.id} className="block rounded-md px-1.5 py-0.5 text-[12px] font-bold text-white truncate" style={{ background: JOB[x.st] || 'var(--bt)' }}>{firstName(x.name)}</span>)}
          {b.length > 3 ? <span className="block text-[12px] font-bold text-gray-700">and {b.length - 3} more</span> : null}
          {q.length ? <span className="block rounded-md px-1.5 py-0.5 text-[12px] font-bold bg-amber-100 text-amber-900 truncate">{q.length === 1 ? `Asked: ${firstName(q[0].name)}` : `${q.length} asked`}</span> : null}
          {shut && !b.length ? <span className="block text-[12px] text-gray-600">Closed</span> : null}
        </span>
      ),
    };
  };
  return (
    <div className="space-y-4">
      <Card className="p-4"><Month today={today} tall={wide} back={2} look={look} onPick={(d) => setSheet({ k: 'date', d })} /></Card>
      <p className="text-[14px] text-gray-700">{n === 1 ? 'You have 1 team' : `You have ${n} teams`}, so {many} in one day. Customers see the same free and booked dates on your page{board.quotes.length || jobs.size ? '' : '. Tap a date to write down an event you already have'}.</p>
    </div>
  );
}
