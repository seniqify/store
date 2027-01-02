import { Bars, Popups } from './Blocks.jsx';

/** What lies over the page of a theme made in Studio: its popups, and the banner at the foot of the screen. */
export const LookOver = ({ s }) => (s.look.po || s.look.ba ? <><Bars list={s.look.ba} place="foot" s={s} /><Popups list={s.look.po} s={s} /></> : null);
