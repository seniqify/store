import { useEffect, useState } from 'react';

/**
 * The database's clock, ticking every second on this device. A phone's own
 * clock is often a few minutes off, and "waiting 2:10" must be right.
 * `stamp` is the `now` of the last answer.
 */
export function useServerNow(stamp) {
  const [now, setNow] = useState(() => Date.now());
  const [skew, setSkew] = useState({ stamp: null, ms: 0 });
  if (stamp && stamp !== skew.stamp) {
    const ms = new Date(stamp).getTime() - now;
    setSkew({ stamp, ms: Number.isFinite(ms) ? ms : 0 });
  }
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now + skew.ms;
}
