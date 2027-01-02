import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Star } from 'lucide-react';
import { reviewStats } from '../utils/reviewService';
import { isValidUpiVpa } from '../utils/upiLink';
import { showBrandBadge, effectivePlan } from '../utils/planLimits';
import { managePath, pocketlinkPath } from '../utils/storeUrls';
import { DAY_FULL, DAY_ORDER, formatTime, normaliseHours } from '../utils/storeHours';
import { hoursOf, useReviews } from './live.js';
import { useFit } from './useFit.js';

/** What every footer of a theme has, a ready one and one made of pieces. */

function CopyLine({ label, value }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(false), 1500); return () => clearTimeout(t); }, [done]);
  return <li><span>{label}</span><b>{value}</b><button type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => setDone(true))} aria-label={`Copy ${label}`}>{done ? <Check size={14} /> : <Copy size={14} />}</button></li>;
}
/** The shop's UPI ID and bank account, each with a button to copy it. Nothing when it gave none. */
export function Money({ config: { upi, bank } }) {
  const pay = [...(isValidUpiVpa(upi) ? [['UPI ID', upi]] : []), ...(bank?.accountNumber ? [['Name', bank.accountName], ['Account', bank.accountNumber], ['IFSC', bank.ifsc], ['Bank', bank.bankName]].filter(([, v]) => v) : [])];
  return pay.length > 0 ? <div className="lkf-pay"><h3>Payment details</h3><ul>{pay.map(([l, v]) => <CopyLine key={l} label={l} value={String(v)} />)}</ul></div> : null;
}

/** The opening times of the whole week; `hole`: what stands there for a shop that gave none. */
export function Hours({ config, hole = null }) {
  const [today] = useState(() => new Date(Date.now() + 198e5).getUTCDay()); const h = normaliseHours(hoursOf(config)); if (!h.enabled) return hole;
  const say = (d) => (d.closed ? 'Closed' : `${formatTime(d.open)} to ${formatTime(d.close)}`);
  return <div className="lkp-hours"><h3>Opening times</h3><ul>{DAY_ORDER.map((d) => <li key={d} data-now={d === today || undefined}><span>{DAY_FULL[d]}</span><b>{say(h.days[d])}</b></li>)}</ul></div>;
}

export function Rating({ slug }) {
  const all = useReviews(slug); const r = all && reviewStats(all);
  return r?.count > 0 ? <p className="lkf-stars"><Star size={16} fill="currentColor" />{r.avg} from {r.count} {r.count === 1 ? 'review' : 'reviews'}</p> : null;
}

/** The shop's name as wide as the page: its first word when that says enough. */
export function BigName({ name, made, most }) {
  const first = (name || '').split(' ')[0]; const big = first.length >= 4 && first.length <= 11 ? first : name || '';
  const end = useFit(Boolean(made), big.length, most);
  return <p ref={end} className="lkf-big" aria-hidden="true" style={{ '--n': Math.max(4, big.length) }}>{made ? <span>{big}</span> : big}</p>;
}

/** Always the last lines: whose shop it is, the rules, and who made it. */
export function EndLines({ config }) {
  return (
    <>
      <div className="lkf-end">
        <span>© {new Date().getFullYear()} {config.businessName}</span>
        <span><a href={pocketlinkPath('/terms')} target="_blank" rel="noopener noreferrer">Terms</a><a href={pocketlinkPath('/privacy')} target="_blank" rel="noopener noreferrer">Privacy</a>{config.slug && <a href={managePath(config.slug)}>Manage</a>}</span>
      </div>
      {showBrandBadge(effectivePlan(config)) && <p className="lkf-made"><a href="https://www.pocketlink.store" target="_blank" rel="noopener noreferrer">Made with PocketLink<ArrowRight size={13} /></a></p>}
    </>
  );
}
