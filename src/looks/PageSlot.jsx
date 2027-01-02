import { pageScene } from './scene.js';

/**
 * Where the additions of a theme and the widgets stand on a page for services or
 * rooms. `part`: first (over everything), mid (before the list), end (after it), over
 * (popups, and the banner at the foot). Nothing for a shop that has none of them.
 */
export default function PageSlot({ part, dress, apps, config, more }) {
  const P = dress?.parts.PageSections ? dress.parts : null; const above = part === 'mid' && apps?.parts.Above ? <apps.parts.Above /> : null;
  if (!P) return above;
  const s = pageScene(config, dress.look, more);
  if (part === 'first') return <P.PageBars s={s} />;
  if (part === 'mid') return <><P.PageBars place="under" s={s} /><P.PageSections where="top" s={s} />{above}</>;
  return part === 'end' ? <P.PageSections where="after" s={s} /> : <P.PageOver s={s} />;
}
