// The guest's room page once the desk has checked them in: the doors (food, spa,
// things to do, housekeeping), their list, and the bill. Used by pages/StayPage.jsx;
// styles in guest.css. What is free and what it costs comes from the database.
import { Fragment, useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Minus, Plus, Printer, Sailboat } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import { inr } from '../../utils/dine';
import { stayFree } from '../../utils/stayService';
import { addDays, dayNear, dayText, firstName, many, outText, people, roomsText, stayUpi, tmText } from '../../utils/stay';
import { billGroups, billLine, billMoney, billNo, myList, partNames } from '../../utils/resort';
import BillPaper from './BillPaper';
import { GuestSheet, RoomKey } from './GuestParts';

const PHOTO = { food: '/site/stay/food.webp', spa: '/site/stay/spa.webp', house: '/site/stay/towels.webp' };   // until the owner adds their own
const cost = (n) => (n > 0 ? formatINR(n) : 'Free');
const low = (d, today) => { const w = dayNear(d, today); return w === 'Today' || w === 'Tomorrow' ? w.toLowerCase() : w; };

const Door = ({ name, sub, photo, onClick, href }) => {
  const inside = <>{photo ? <img src={photo} alt="" /> : <Sailboat className="sign" strokeWidth={1.2} aria-hidden="true" />}<span><b>{name}</b><small>{sub}</small></span></>;
  return href ? <a className="hs-door" href={href} onClick={onClick}>{inside}</a> : <button type="button" className="hs-door" onClick={onClick}>{inside}</button>;
};
const Step = ({ n, lo, hi, onChange }) => (
  <div className="hs-step"><button type="button" aria-label="One less" disabled={n <= lo} onClick={() => onChange(n - 1)}><Minus size={20} /></button><b>{n}</b><button type="button" aria-label="One more" disabled={n >= hi} onClick={() => onChange(n + 1)}><Plus size={20} /></button></div>
);
/** The days of the stay that are still to come. */
function Days({ b, day, onPick }) {
  const last = b.to > b.today ? b.to : b.today; const days = []; for (let d = b.today; d <= last && days.length < 30; d = addDays(d, 1)) days.push(d);
  if (days.length < 2) return null;
  return <div className="hs-days">{days.map((d) => { const w = dayNear(d, b.today); return <button key={d} type="button" aria-pressed={day === d} aria-label={dayText(d)} onClick={() => onPick(d)}>{w === 'Today' || w === 'Tomorrow' ? w : dayText(d).slice(0, 3)}<strong>{Number(d.slice(8))}</strong></button>; })}</div>;
}
/** Late in the evening the page opens on tomorrow, when nothing is left today. */
const startDay = (b, last) => (b.to > b.today && Number(b.min) >= last ? addDays(b.today, 1) : b.today);
const Offline = ({ again }) => <p className="hs-note">We could not see the free times. Check your internet. <button type="button" className="hs-link" onClick={again}>Try again</button></p>;

// ── Housekeeping ─────────────────────────────────────────────────────────────
function Asks({ b, list, say, busy, tell }) {
  const [other, setOther] = useState('');
  const waiting = (b.asks || []).filter((a) => !a.done); const of = (t) => waiting.find((a) => a.t === t);
  const own = waiting.filter((a) => !list.some((x) => x.t === a.t)).map((a) => ({ t: a.t, price: Number(a.amt) || 0 }));
  const free = [...list.filter((x) => !x.price), ...own.filter((x) => !x.price)]; const paid = [...list.filter((x) => x.price > 0), ...own.filter((x) => x.price > 0)];
  const off = busy === 'ask' || busy === 'unask';
  const tap = async (x) => {
    const a = of(x.t);
    if (a?.go) { tell(`${a.who || 'Somebody'} is already doing it`); return; }
    if (await say(a ? 'unask' : 'ask', a ? { k: a.k } : x.id ? { id: x.id } : { t: x.t })) tell(a ? 'Taken back' : 'Housekeeping has it');
  };
  const group = (l) => <div className="hs-picks">{l.map((x) => <button key={x.t} type="button" className="hs-pick" aria-pressed={Boolean(of(x.t))} disabled={off} onClick={() => tap(x)}>{x.t}{x.price ? `, ${formatINR(x.price)}` : ''}</button>)}</div>;
  const send = async (e) => { e.preventDefault(); const t = other.trim(); if (t.length > 1 && await say('ask', { t })) { setOther(''); tell('Housekeeping has it'); } };
  return (
    <>
      {paid.length && free.length ? <h3>Free</h3> : null}{group(free)}
      {paid.length ? <><h3>Goes on your bill</h3>{group(paid)}</> : null}
      <form className="hs-other" onSubmit={send}>
        <label className="hs-field"><input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Something else" aria-label="Something else" maxLength={80} /></label>
        <button type="submit" className="hs-btn" disabled={other.trim().length < 2 || off}>Ask</button>
      </form>
      {waiting.length ? <p className="hs-soft" style={{ marginTop: 10 }}>To take one back, tap it once more.</p> : null}
    </>
  );
}

/** Food, spa, activities and requests of this stay, with how far each one is. */
function MyList({ b, say, busy, only = null, title }) {
  const cook = Number((b.bill.lines.find((l) => l.k === 'food') || {}).cook) || 0; const wait = Number((b.bill.lines.find((l) => l.k === 'food') || {}).wait) || 0;
  const food = only ? [] : [...(wait ? [{ key: 'w', t: 'Your food', sub: 'The hotel looks at it first', word: 'Sent', live: true }] : []), ...(cook ? [{ key: 'c', t: 'Your food', sub: 'It comes to your room', word: 'In the kitchen', live: true }] : [])];
  const list = [...food, ...myList(b).filter((x) => !only || x.key.startsWith(only))].slice(0, 30);
  if (!list.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="hs-plan">{list.map((x) => (
        <li key={x.key}>
          <span><b>{x.t}</b><small>{x.sub}{x.off ? <> <button type="button" disabled={Boolean(busy)} onClick={() => say(...x.off)}>{x.off[0] === 'unbook' ? 'Cancel it' : 'Take it back'}</button></> : null}</small></span>
          <i className={`hs-tag${x.live ? ' hot' : x.stop ? ' stop' : ''}`}>{x.word}</i>
        </li>))}</ul>
    </section>
  );
}

// ── Spa ──────────────────────────────────────────────────────────────────────
function Spa({ b, spa, token, say, busy, home }) {
  const items = spa.items.filter((x) => x.on);
  const [id, setId] = useState(items.length === 1 ? items[0].id : ''); const [day, setDay] = useState(() => startDay(b, spa.to - Math.min(...items.map((x) => x.mins))));
  const [sex, setSex] = useState('any'); const [at, setAt] = useState(null); const [got, setGot] = useState(null); const [tries, setTries] = useState(0);
  const key = `${id}|${day}`; const item = items.find((x) => x.id === id);
  const booked = b.serv.length;
  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    stayFree(token, 'spa', id, day).then((list) => { if (alive) setGot({ key, list }); }, () => { if (alive) setGot({ key, list: null }); });
    return () => { alive = false; };
  }, [token, id, day, key, tries, booked]);
  const now = got?.key === key ? got : null; const list = now?.list || [];
  const by = [['f', 'A lady'], ['m', 'A man']].filter(([k]) => list.some((x) => x[k]));       // only who is there that day
  const want = by.some(([k]) => k === sex) ? sex : 'any'; const time = list.find((x) => x.s === at && x[want]);
  const book = async () => {
    const x = await say('spa', { item: id, day, s: at, ...(want === 'any' ? {} : { sex: want }) });
    if (!x) { setTries((n) => n + 1); return; }
    const mine = (x.serv || []).find((s) => s.k === 'spa' && s.item === id && s.d === day && s.s === at && s.st === 'ok');
    home(`Booked: ${low(day, b.today)} at ${tmText(at)}${mine?.who ? `, with ${mine.who}` : ''}`);
  };
  return (
    <>
      {items.map((x) => (
        <button key={x.id} type="button" className="hs-tr" aria-pressed={id === x.id} onClick={() => setId(x.id)}>
          <img src={x.photo || PHOTO.spa} alt="" loading="lazy" /><span><b>{x.t}</b><small>{x.mins} minutes{x.about ? `. ${x.about}` : ''}</small></span><strong>{cost(x.price)}</strong>
        </button>))}
      {!item ? <p className="hs-note">Tap a treatment to see the free times.</p> : (
        <>
          <h3>Day</h3><Days b={b} day={day} onPick={setDay} />{b.to <= b.today ? <p>Today</p> : null}
          {by.length ? <><h3>Who should do it?</h3><div className="hs-picks">{[['any', 'Anybody'], ...by].map(([k, t]) => <button key={k} type="button" className="hs-pick" aria-pressed={want === k} onClick={() => setSex(k)}>{t}</button>)}</div></> : null}
          <h3>Free times</h3>
          {!now ? <p className="hs-soft" role="status">Looking…</p> : now.list === null ? <Offline again={() => setTries((n) => n + 1)} />
            : list.some((x) => x[want]) ? <div className="hs-times">{list.map((x) => <button key={x.s} type="button" disabled={!x[want]} aria-pressed={at === x.s && x[want]} onClick={() => setAt(x.s)}>{tmText(x.s)}</button>)}</div>
              : <p className="hs-note">Nothing is free {low(day, b.today)}.{b.to > day ? ' Try the next day.' : ' Please ask at the front desk.'}</p>}
        </>
      )}
      <div className={`hs-stick${time ? ' on' : ''}`}>{time ? <><div><b>{dayNear(day, b.today)}, {tmText(at)}</b><span>{item.t}, {cost(item.price).toLowerCase()}</span></div><button type="button" className="hs-btn" disabled={Boolean(busy)} onClick={book}>{busy === 'spa' ? 'Booking…' : 'Book it'}</button></> : null}</div>
    </>
  );
}

// ── Things to do ─────────────────────────────────────────────────────────────
function Activity({ b, a, day, token, say, busy, home }) {
  const [got, setGot] = useState(null); const [at, setAt] = useState(null); const [n, setN] = useState(b.guests); const [tries, setTries] = useState(0);
  const booked = b.serv.length; const stop = b.stops.find((x) => x.item === a.id && x.d === day);
  useEffect(() => {
    let alive = true;
    stayFree(token, 'act', a.id, day).then((list) => { if (alive) setGot({ day, list }); }, () => { if (alive) setGot({ day, list: null }); });
    return () => { alive = false; };
  }, [token, a.id, day, tries, booked]);
  const now = got?.day === day ? got : null; const time = (now?.list || []).find((x) => x.s === at && x.left > 0);
  const count = time ? Math.max(1, Math.min(n, time.left, 60)) : 1;
  const book = async () => { if (await say('act', { item: a.id, day, s: at, n: count })) home(`Booked: ${a.t}, ${low(day, b.today)} at ${tmText(at)}`); else setTries((x) => x + 1); };
  return (
    <article className={`hs-act${a.photo ? '' : ' bare'}`}>
      {a.photo ? <div className="img"><img src={a.photo} alt="" loading="lazy" /></div> : null}
      <div className="in2">
        <div className="hd"><h3>{a.t}</h3><b>{cost(a.price)}{a.price ? <small> a person</small> : null}</b></div>
        <p>{a.about}</p>
        {stop ? <p className="off">Not {low(day, b.today)}{stop.why ? `: ${stop.why.toLowerCase()}` : ''}.</p>
          : !now ? <p className="hs-soft" role="status">Looking…</p> : now.list === null ? <Offline again={() => setTries((x) => x + 1)} />
            : now.list.length ? <div className="hs-times">{now.list.map((x) => <button key={x.s} type="button" disabled={x.left < 1} aria-pressed={at === x.s && x.left > 0} onClick={() => setAt(at === x.s ? null : x.s)}>{tmText(x.s)}<small>{x.left < 1 ? 'Full' : `${x.left} left`}</small></button>)}</div>
              : <p className="hs-soft">No more times {low(day, b.today)}.</p>}
        {time && !stop ? <div className="how"><Step n={count} lo={1} hi={Math.min(time.left, 60)} onChange={setN} /><button type="button" className="hs-btn" disabled={Boolean(busy)} onClick={book}>{busy === 'act' ? 'Booking…' : a.price ? `Book, ${formatINR(a.price * count)}` : `Book for ${count}`}</button></div> : null}
      </div>
    </article>
  );
}

// ── The bills ────────────────────────────────────────────────────────────────
/** What is on the bill until now, group by group. */
export function OpenBill({ b }) {
  const groups = billGroups(b.left); const bill = b.bill; const wait = bill.lines.some((l) => l.wait > 0);
  const row = (l, i) => <li key={i}><span>{billLine(l)}</span><b>{l.amt < 0 ? `−${inr(-l.amt)}` : inr(l.amt)}</b></li>;
  return (
    <>
      <ul className="hs-sum">
        {groups.length > 1 ? groups.map((g) => <Fragment key={g.name}><li className="g"><span>{g.name}</span><b>{inr(g.sum)}</b></li>{g.lines.map(row)}</Fragment>) : groups.flatMap((g) => g.lines).map(row)}
        <li className="t"><span>Total</span><b>{inr(bill.total)}</b></li><li><span>Paid</span><b>{inr(bill.paid)}</b></li><li className="t"><span>{bill.back > 0 ? 'You get back' : 'To pay'}</span><b>{inr(bill.back || bill.due)}</b></li>
      </ul>
      {wait ? <p className="hs-soft">Food that waits for the OK of the hotel is not here yet.</p> : null}
    </>
  );
}
/**
 * The bills the desk has made, each on its own paper with its own number. A
 * company bill holds only what the guest wanted on it, so each one is saved alone.
 */
export function Bills({ b, shop, only = 0, online, upi, onPay, onSaid, busy }) {
  const [print, setPrint] = useState(0);
  useEffect(() => {
    if (!print) return undefined;
    const was = document.title; const x = b.bills.find((y) => y.no === print.no);
    document.title = `Bill ${billNo(b, x)}, ${shop.name}`;                      // the name of the PDF
    const back = () => { document.title = was; };
    window.addEventListener('afterprint', back, { once: true });
    window.print();
    return () => { window.removeEventListener('afterprint', back); back(); };
  }, [print]); // eslint-disable-line react-hooks/exhaustive-deps -- once for every tap
  const list = b.bills.filter((x) => !only || x.no === only); const money = billMoney(b); const many2 = b.bills.length > 1;
  return (
    <>
      {list.map((x) => (
        <div key={x.no} className={`hs-one${print && print.no !== x.no ? ' hs-noprint' : ''}`}>
          {many2 ? <h3 className="bh hs-noprint">Bill {x.no}: {partNames(x)}</h3> : null}
          <BillPaper shop={shop} b={b} x={x} />
          <div className="row hs-noprint">
            <button type="button" className="hs-btn line" onClick={() => setPrint({ no: x.no })}><Printer size={19} />Save as PDF</button>
            {x.due > 0 && !online && upi && !(b.saidAt && (b.saidBill === x.no || !b.saidBill)) ? <><a className="hs-btn" href={stayUpi({ upi, name: shop.name, amount: x.due, no: billNo(b, x) })}>Pay {formatINR(x.due)} by UPI</a><button type="button" className="hs-link" disabled={Boolean(busy)} onClick={() => onSaid({ amt: x.due, bill: x.no })}>I have paid</button></> : null}
          </div>
          {x.due > 0 && b.saidAt && (b.saidBill === x.no || !b.saidBill) ? <p className="hs-note hs-noprint">You said you paid {formatINR(b.saidAmt)}. The hotel will check it.</p> : null}
        </div>
      ))}
      {online && money.due > 0 ? <section className="hs-pay hs-noprint"><p>To pay{many2 && b.bills.filter((x) => x.due > 0).length > 1 ? ', all bills together' : ''}</p><b>{formatINR(money.due)}</b><button type="button" className="hs-btn" disabled={busy === 'pay'} onClick={onPay}>{busy === 'pay' ? 'Opening…' : `Pay ${formatINR(money.due)}`}</button></section> : null}
    </>
  );
}

// ── The page ─────────────────────────────────────────────────────────────────
/**
 * more: services with their photos (withPhotos); shop: { name, address, gst } for
 * the paper; payCard: how to pay what is open; say(action, args): the new stay, or null.
 */
export default function RoomPage({ b, token, more, rules, vars, shop, foodPhoto, foodLink, openFood, say, busy, error, payCard, onPay, onLeave, contact, tel, call }) {
  const [params, setParams] = useSearchParams(); const place = useLocation(); const navigate = useNavigate();
  const [toast, setToast] = useState(''); const [which, setWhich] = useState(false);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 3400); return () => clearTimeout(id); }, [toast]);
  const spa = (more.spa?.items || []).filter((x) => x.on); const acts = (more.act?.items || []).filter((x) => x.on);
  const [day, setDay] = useState(() => startDay(b, Math.max(0, ...acts.flatMap((x) => x.times)))); const actDay = day >= b.today && day <= (b.to > b.today ? b.to : b.today) ? day : b.today;
  const asked = params.get('part');
  const part = { spa: spa.length, act: acts.length, house: 1, bill: 1 }[asked] ? asked : '';
  const open = (p) => { setParams({ part: p }, { state: { home: true } }); window.scrollTo(0, 0); };
  const close = () => { if (place.state?.home && window.history.state?.idx > 0) navigate(-1); else setParams({}, { replace: true }); };
  const home = (t) => { setToast(t); close(); window.scrollTo(0, 0); };
  const rooms = roomsText(b.rooms); const doors = spa.length > 0 || acts.length > 0; const menu = b.menu || [];
  const items = { b, token, say, busy, home };

  const body = {
    spa: () => ['Spa', `${tmText(more.spa.from)} to ${tmText(more.spa.to)}. Please come 10 minutes early.`, <Spa key="spa" {...items} spa={more.spa} />],
    act: () => ['Things to do', 'Tap a time to take your seats.', <Fragment key="act"><Days b={b} day={actDay} onPick={setDay} /><div style={{ height: 18 }} />{acts.map((a) => <Activity key={a.id} {...items} a={a} day={actDay} />)}</Fragment>],
    house: () => ['Housekeeping', 'Tap what you need. Somebody comes to your room.', <Fragment key="house"><Asks b={b} list={more.house} say={say} busy={busy} tell={setToast} /><div style={{ height: 36 }} /><MyList b={b} say={say} busy={busy} only="a" title="Asked" /></Fragment>],
    bill: () => (b.bills.length
      ? [b.bills.length > 1 ? 'My bills' : 'My bill', b.bills.length > 1 ? 'Each one is separate, with its own number.' : 'Made by the desk.', <Fragment key="bill"><Bills b={b} shop={shop} online={call.online} upi={call.upi} onPay={onPay} onSaid={(p) => say('said', p)} busy={busy} />{b.left.length ? <p className="hs-note hs-noprint">The desk is making one more bill for the rest.</p> : null}</Fragment>]
      : ['My bill', `${rooms}, ${dayText(b.from)} to ${dayText(b.to)}`, <Fragment key="bill"><OpenBill b={b} />{b.leaveAt || b.to <= b.today ? <div style={{ marginTop: 24 }}>{payCard}</div> : null}<div className="row">{b.leaveAt ? <p className="hs-note">The desk is making your final bill. Please bring the key.</p> : <button type="button" className="hs-btn line" onClick={onLeave}>I am leaving, make my bill</button>}</div></Fragment>]),
  }[part];
  const said = toast ? <div className="hs-toast" role="status">{toast}</div> : null; const bad = error ? <p className="hs-problem" role="alert">{error}</p> : null;

  if (body) {
    const [title, sub, screen] = body();
    return (
      <div className="hs hs-my" style={vars}>
        <header className="hs-wrap hs-dots thin hs-noprint"><nav><button type="button" onClick={close}><ChevronLeft size={22} />{rooms}</button></nav><h1>{title}</h1><p>{sub}</p></header>
        <div className="hs-wrap"><div className="hs-part">{bad}{screen}</div></div>{said}
      </div>
    );
  }
  const owed = b.bill.back > 0 ? b.bill.back : b.bill.due;
  const link = (m) => ({ href: foodLink(m), onClick: openFood });
  return (
    <div className="hs hs-my" style={vars}>
      <header className="hs-wrap hs-dots">
        <nav><a href={`/${call.slug}`}><ChevronLeft size={22} />{shop.name}</a>{tel}</nav>
        <div className="top"><RoomKey room={b.rooms[0]} /><div><h1>{rooms}</h1><p>{b.to <= b.today ? `You leave today, ${outText(rules)}` : `You stay till ${dayText(b.to)}, ${outText(rules)}`}</p></div></div>
      </header>
      <div className="hs-wrap home">
        <div>
          {bad}
          {doors ? (
            <div className="hs-doors">
              {menu.length === 1 ? <Door name="Food" sub="To your room" photo={foodPhoto || PHOTO.food} {...link(menu[0])} /> : menu.length ? <Door name="Food" sub="To your rooms" photo={foodPhoto || PHOTO.food} onClick={() => setWhich(true)} /> : null}
              {spa.length ? <Door name="Spa" sub="See the free times" photo={spa.find((x) => x.photo)?.photo || PHOTO.spa} onClick={() => open('spa')} /> : null}
              {acts.length ? <Door name="Things to do" sub={acts.slice(0, 2).map((x) => x.t).join(', ')} photo={acts.find((x) => x.photo)?.photo} onClick={() => open('act')} /> : null}
              <Door name="Housekeeping" sub="Cleaning, towels" photo={PHOTO.house} onClick={() => open('house')} />
            </div>
          ) : (
            <>
              {menu.length ? <section style={{ marginBottom: 40 }}>{menu.map((m) => <a key={m.code} className="hs-order" {...link(m)}><span>{menu.length > 1 ? `Order food to room ${m.room}` : 'Order food to your room'}<small>It goes on your room bill</small></span><ArrowRight size={26} /></a>)}</section> : null}
              <section><h2>What do you need?</h2><Asks b={b} list={more.house} say={say} busy={busy} tell={setToast} /></section>
            </>
          )}
        </div>
        <div>
          <button type="button" className="hs-mybill" onClick={() => open('bill')}><span>{b.bill.back > 0 ? 'You get back' : owed > 0 ? 'To pay now' : 'All paid'}<b>{owed > 0 ? formatINR(owed) : <Check size={26} strokeWidth={3} />}</b></span><span className="go">{b.bills.length > 1 ? 'See my bills' : 'See my bill'}<ChevronRight size={20} /></span></button>
          {b.bills.length ? <p className="hs-soft" style={{ marginTop: 10 }}>The desk has made {many(b.bills.length, 'bill')} for you.</p> : b.leaveAt ? <p className="hs-note" style={{ marginTop: 14 }}>The desk is making your final bill. Please bring the key.</p> : null}
          <MyList b={b} say={say} busy={busy} title="Your list" />
          {b.wifi?.name ? <section><h2>Wi-Fi</h2><p>{b.wifi.name}{b.wifi.pass ? <>, password <b className="select-all">{b.wifi.pass}</b></> : null}</p></section> : null}
          <section>{contact}</section>
        </div>
      </div>
      {which ? <GuestSheet label="Food" vars={vars} onClose={() => setWhich(false)} foot={null}><h2>To which room?</h2><p>Hello {firstName(b.name)}, {people(b.guests)}.</p>{menu.map((m) => <a key={m.code} className="hs-order" {...link(m)}><span>Room {m.room}</span><ArrowRight size={24} /></a>)}</GuestSheet> : null}
      {said}
    </div>
  );
}
