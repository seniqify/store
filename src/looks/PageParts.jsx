import { Bars, Popups } from './Blocks.jsx';
import { Sections } from './LookParts.jsx';
import { Here } from './kit.js';
import { lookVars } from './looks.mjs';
import './page.css';

/**
 * Sections, popups and banners on a page for services or rooms. The page itself is
 * one of the ready ones (ServiceLook.jsx, StayLook.jsx) and keeps its own styles;
 * what the team added stands in boxes of its own (.pg), with the styles the sections
 * have on a shop that sells products. Loaded only when a theme brings any of it.
 *
 * `s`: { config, look, products (services, or kinds of rooms), photos: true, toProducts,
 * category, open, toWord, steps, faq }.
 */
export const Box = ({ look, app, children }) => <div className="pg" data-app={app} data-look={look.id} data-made="" data-fill={look.fill ? '' : undefined} style={lookVars(look)}>{children}</div>;

/** The sections that stand before the list of the page (top) or after it. */
export function PageSections({ where, s }) {
  const list = s.look[where]; return list?.length ? <Box look={s.look}><Here.Provider value={s}><Sections given={list} s={s} where={where} /></Here.Provider></Box> : null;
}
export const PageBars = ({ place, s }) => (s.look.ba ? <Box look={s.look}><Bars list={s.look.ba} place={place} s={s} /></Box> : null);
export const PageOver = ({ s }) => (s.look.po || s.look.ba ? <Box look={s.look}><Bars list={s.look.ba} place="foot" s={s} /><Popups list={s.look.po} s={s} /></Box> : null);
