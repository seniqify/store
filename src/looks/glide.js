/**
 * The photo that was tapped grows into the page of its product, where the browser can do
 * that and the customer has not asked for less movement. Everywhere else the page simply
 * opens: `go` always runs, once.
 */
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const NAME = 'pl-photo';

/** The photo under the finger: the one tapped, or the one in the button or card that was. */
function tapped() {
  const t = window.event?.target; if (!t?.closest) return null;
  const img = t.tagName === 'IMG' ? t : t.closest('button, a, .pl-card')?.querySelector('img');
  return img?.complete && img.naturalWidth && img.offsetWidth ? img : null;
}

export function glide(go) {
  const from = typeof document.startViewTransition === 'function' && !still() && !document.hidden ? tapped() : null;
  if (!from) { go(); return; }
  const was = document.querySelector('.lkd'); let to = null;
  from.style.viewTransitionName = NAME;
  const run = document.startViewTransition(async () => {
    from.style.viewTransitionName = ''; go();
    // The page is there a moment later. Without it in time there is no movement, only the page.
    for (let i = 0; i < 20 && !to; i += 1) { await wait(16); const at = document.querySelector('.lkd'); if (at && at !== was) to = at.querySelector('.lkd-sl img'); }
    if (!to) return;
    for (let i = 0; i < 12 && !to.complete; i += 1) await wait(16);
    to.style.viewTransitionName = NAME;
  });
  run.ready.catch(() => {}); run.finished.catch(() => {}).finally(() => { from.style.viewTransitionName = ''; if (to) to.style.viewTransitionName = ''; });
}
