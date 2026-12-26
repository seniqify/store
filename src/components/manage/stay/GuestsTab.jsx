// The guest register: who is here, who comes, who left, and an Excel file of it.
import { useState } from 'react';
import { Download, Search } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { addDays, dayText, many, monthText, nightsBetween, people, registerRows, SOURCES } from '../../../utils/stay';
import { downloadXlsx, xlsxBytes } from '../../../utils/xlsxWrite';
import { Btn, Card, Pill } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useDesk } from './ctx';
import { DateIn, Tags } from './pieces';

const LISTS = [['in', 'In the hotel'], ['booked', 'Coming'], ['out', 'Left'], ['cancelled', 'Cancelled']];
const EMPTY = { in: 'No guest is in the hotel now.', booked: 'No booking is waiting.', out: 'Nobody has left in the last 40 days.', cancelled: 'No cancelled bookings.' };

function Register() {
  const { stay, today, hotel, run, say } = useDesk();
  const month = `${today.slice(0, 7)}-01`; const before = `${addDays(month, -1).slice(0, 7)}-01`;
  const [on, setOn] = useState(false);
  const [from, setFrom] = useState(month);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  async function make() {
    setBusy(true);
    const list = await run(() => stay.register(from, to));
    setBusy(false);
    if (!list) return;
    if (!Array.isArray(list) || !list.length) { say('Nobody came in these days.', true); return; }
    const rows = registerRows(list); const n = new Set([5, 11, 12, 13]);
    downloadXlsx(`Guest register ${hotel} ${from} to ${to}.xlsx`.replace(/[\\/:*?"<>|]/g, ' '), xlsxBytes(rows.map((r, k) => r.map((v, i) => ({ t: k && n.has(i) ? 'n' : 's', v }))), { sheetName: 'Guests', widths: [8, 24, 14, 16, 30, 8, 14, 20, 20, 16, 10, 8, 10, 10, 16] }));
    say(`Excel file made: ${many(list.length, 'guest')}.`);
  }
  if (!on) return <Btn kind="line" icon={Download} onClick={() => setOn(true)}>Register as Excel</Btn>;
  return (
    <Card className="p-5 w-full">
      <p className="text-[16px] font-extrabold">Register as Excel</p>
      <p className="text-[14px] text-gray-700 mt-0.5">Every guest who came in these days, with name, mobile, city, dates and ID. Ready when the police ask.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Pill on={from === month && to === today} onClick={() => { setFrom(month); setTo(today); }}>{monthText(month)}</Pill>
        <Pill on={from === before && to === addDays(month, -1)} onClick={() => { setFrom(before); setTo(addDays(month, -1)); }}>{monthText(before)}</Pill>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 max-w-[420px]"><DateIn id="rg-from" label="From" value={from} max={today} onChange={(e) => setFrom(e.target.value)} /><DateIn id="rg-to" label="To" value={to} max={today} onChange={(e) => setTo(e.target.value)} /></div>
      <div className="mt-4 flex gap-2"><Btn icon={Download} busy={busy} disabled={!from || !to || from > to} onClick={make}>Make the file</Btn><Btn kind="plain" onClick={() => setOn(false)}>Close</Btn></div>
    </Card>
  );
}

export default function GuestsTab() {
  const { board, show, wide, seed } = useDesk();
  const [list, setList] = useState('in');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  // Text handed over by the dashboard's search box.
  const [seen, setSeen] = useState(null);
  if (seed?.q && seed !== seen) { setSeen(seed); setQ(seed.q); }
  const find = q.trim().toLowerCase();
  const got = board.bookings
    .filter((b) => (find ? `${b.name} ${b.phone} ${b.rooms.join(' ')} ${b.city} ${b.no} ${b.others}`.toLowerCase().includes(find) : b.st === list || (list === 'booked' && b.st === 'unpaid')))
    .sort((a, b) => (list === 'out' || list === 'cancelled' ? String(b.outAt || b.cancelAt || b.to).localeCompare(String(a.outAt || a.cancelAt || a.to)) : a.from.localeCompare(b.from)));
  const some = all ? got : got.slice(0, 60);
  const id = (b) => (b.kyc ? `${b.kyc.t}${b.kyc.no ? `, ends in ${b.kyc.no}` : ''}` : b.st === 'in' ? <span className="font-bold text-amber-800">ID is missing</span> : b.st === 'booked' ? 'At check-in' : 'Not written');
  const pay = (b) => (b.bill.back > 0 ? `Give back ${formatINR(b.bill.back)}` : b.bill.due > 0 && b.st !== 'cancelled' ? `${formatINR(b.bill.due)} to pay` : b.st === 'cancelled' ? 'Cancelled' : 'Paid');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2.5">
        <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0 max-lg:w-[calc(100%+2rem)]">
          {LISTS.map(([k, t]) => <button key={k} type="button" aria-pressed={!find && list === k} onClick={() => { setList(k); setQ(''); setAll(false); }} className={cx('shrink-0 min-h-[44px] px-4 rounded-full border-2 text-[14.5px] font-bold', !find && list === k ? 'border-[var(--bt)] bg-[var(--tint)] text-[var(--tx)]' : 'border-gray-200 bg-white')}>{t} {board.bookings.filter((b) => b.st === k).length}</button>)}
        </div>
        <span className="relative flex-1 min-w-[220px]"><Search size={17} className="absolute left-3.5 top-[14px] text-gray-500" aria-hidden="true" /><input type="search" aria-label="Find a guest" placeholder="Name, phone or room" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, '!pl-10')} /></span>
      </div>
      <Card className="overflow-hidden">
        {!some.length ? <p className="p-6 text-[15px] text-gray-700">{find ? 'Nobody found.' : EMPTY[list]}</p> : wide ? (
          <table className="w-full text-left text-[14.5px]">
            <thead><tr className="text-[13px] text-gray-600 border-b border-gray-200">{['Room', 'Guest', 'From', 'Stay', 'ID', 'Money'].map((h) => <th key={h} className="font-semibold px-4 py-3">{h}</th>)}</tr></thead>
            <tbody>{some.map((b) => (
              <tr key={b.id} onClick={() => show(b.id)} className="border-t border-gray-100 cursor-pointer hover:bg-gray-50 align-top">
                <td className="px-4 py-3"><Tags rooms={b.rooms} /></td>
                <td className="px-4 py-3"><button type="button" className="font-bold text-left underline-offset-2 hover:underline">{b.name}</button><span className="block text-[13px] text-gray-600">{[b.phone, people(b.guests)].filter(Boolean).join(', ')}</span></td>
                <td className="px-4 py-3">{b.city || 'Not asked'}<span className="block text-[13px] text-gray-600">{SOURCES[b.src]}</span></td>
                <td className="px-4 py-3">{dayText(b.from)} to {dayText(b.to)}<span className="block text-[13px] text-gray-600">{many(nightsBetween(b.from, b.to), 'night')}</span></td>
                <td className="px-4 py-3">{id(b)}</td>
                <td className="px-4 py-3 font-bold">{pay(b)}</td>
              </tr>))}</tbody>
          </table>
        ) : (
          <ul>{some.map((b) => (
            <li key={b.id} className="border-t border-gray-100 first:border-0"><button type="button" onClick={() => show(b.id)} className="w-full text-left px-4 py-3.5 flex gap-3">
              <span className="w-[52px] shrink-0"><Tags rooms={b.rooms} /></span>
              <span className="flex-1 min-w-0 text-[14px] text-gray-700"><b className="block text-[15.5px] text-gray-900">{b.name}</b>{dayText(b.from)} to {dayText(b.to)}, {people(b.guests)}<span className="block">{[b.city, SOURCES[b.src]].filter(Boolean).join(', ')}</span><span className="block">{id(b)}</span></span>
              <b className="text-[14px] text-right shrink-0 max-w-[92px]">{pay(b)}</b>
            </button></li>))}</ul>
        )}
      </Card>
      {got.length > some.length ? <Btn kind="line" onClick={() => setAll(true)}>Show all {got.length}</Btn> : null}
      <div className="flex flex-wrap items-center gap-3"><Register /><p className="flex-1 min-w-[240px] text-[14px] text-gray-600">We keep only the last 4 of the ID, never a photocopy.</p></div>
    </div>
  );
}
