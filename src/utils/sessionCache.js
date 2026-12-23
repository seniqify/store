/**
 * sessionCache - keep the last answer of a slow owner read for this browser
 * tab, so moving between Manage tabs does not download the same data again.
 *
 * Why: every tab used to read the whole order history on open. A busy shop
 * (8,391 rows, 2026-12-23) paid ~7.5 MB in 8 back-to-back requests per tab,
 * and Payments paid it twice; switching tabs stacked those downloads.
 *
 * Safe by construction:
 *   - `version()` is bumped by every call that can change data (src/lib/
 *     supabase.js). An answer is only reused when NOTHING changed since its
 *     read began, so an action is always followed by a real read.
 *   - Within `fastMs` of a read the answer is returned as is (no network).
 *   - Up to `reuseMs` the caller may refresh only the newest part and keep the
 *     rest (`incremental`), e.g. the first page of orders. Past that, a full read.
 *   - Two callers asking at once share one request.
 *   - `fresh: true` always reads (Refresh buttons).
 *
 * Memory only: nothing is written to the device, and a reload starts empty.
 */
export function createSessionCache({
  now = () => Date.now(),
  version = () => 0,
  fastMs = 30_000,
  reuseMs = 5 * 60_000,
  keep = (value) => value != null,
} = {}) {
  const entries = new Map();   // key -> { value, at, v }
  const flights = new Map();   // key -> { promise, v }

  function put(key, value, at, v) {
    if (keep(value)) entries.set(key, { value, at, v });
  }

  async function read(key, load, { fresh = false, incremental = false } = {}) {
    const t = now();
    const v = version();
    const e = entries.get(key);
    if (!fresh && e && e.v === v && t - e.at < fastMs) return e.value;
    const f = flights.get(key);
    if (!fresh && f && f.v === v) return f.promise;
    const base = incremental && e && e.v === v && t - e.at < reuseMs ? e.value : null;
    const promise = (async () => {
      const value = await load(base);
      put(key, value, t, v);
      return value;
    })();
    flights.set(key, { promise, v });
    try {
      return await promise;
    } finally {
      if (flights.get(key)?.promise === promise) flights.delete(key);
    }
  }

  // The kept answer, only if nothing has changed since it was read.
  function peek(key) {
    const e = entries.get(key);
    return e && e.v === version() ? e.value : null;
  }

  // Store an answer read elsewhere (a full read done by the caller itself).
  function remember(key, value, at = now(), v = version()) {
    put(key, value, at, v);
  }

  function forget() {
    entries.clear();
    flights.clear();
  }

  return { read, peek, remember, forget };
}
