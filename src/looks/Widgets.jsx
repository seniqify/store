import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShopApps } from '../apps/context.js';
import { inStudio, TRY_APP, tryingOn } from '../utils/tryOn.js';
import { Bars, Popups, Still } from './Blocks.jsx';
import { Sections } from './LookParts.jsx';
import { Here } from './kit.js';
import { Box } from './PageParts.jsx';
import { pageScene, plainLook } from './scene.js';
import { lookOf } from './looks.mjs';

/**
 * The widgets the team made in PocketLink Studio, on a shop that has one on. They take
 * the colours and letters of the shop's theme, or of the shop itself when it wears
 * none. Loaded only for such a shop (apps/useApps.js).
 */

/** Every widget of one sort: [[id, design]], and what it needs of the page. */
function useOwn(wid) {
  const { set, config, look: worn } = useShopApps(); const navigate = useNavigate();
  const look = useMemo(() => worn || lookOf(config) || plainLook(config), [worn, config]); const s = useMemo(() => pageScene(config, look, { go: navigate }), [config, look, navigate]);
  return [Object.entries(set).filter(([id, o]) => id.startsWith('sw-') && o.d.wid === wid), s];
}
function Page({ where = '' }) {
  const [all, s] = useOwn('page'); const mine = all.filter(([, o]) => o.where === where);
  return mine.map(([id, o]) => <Box key={id} app={id} look={s.look}><Here.Provider value={s}><Sections given={o.d.top} s={s} where="w-top" /></Here.Provider></Box>);
}
/** Before the products, the services or the rooms; and with the other widgets at the end of the page. */
export const Above = () => <Page where="top" />;
export const OwnSections = () => <Page />;
export function OwnOnProduct() {
  const [all, s] = useOwn('product');
  return all.map(([id, o]) => <div key={id} className="bk-onp"><Box app={id} look={s.look}><Here.Provider value={s}><Sections given={o.d.top} s={s} where="w-top" /></Here.Provider></Box></div>);
}
export function OwnBars() {
  const [all, s] = useOwn('bar'); return all.map(([id, o]) => <Box key={id} look={s.look}>{['', 'under'].map((p) => <Bars key={p} list={o.d.ba} place={p} s={s} path="w-bar:" />)}</Box>);
}
export function OwnOver() {
  const [bars, s] = useOwn('bar'); const [all] = useOwn('pop');
  // While something else is tried on, the popups of the shop stay away from it.
  const pops = all.filter(([id]) => !tryingOn || inStudio || TRY_APP?.id === id);
  return <>{bars.map(([id, o]) => <Box key={id} look={s.look}><Bars list={o.d.ba} place="foot" s={s} path="w-bar:" /></Box>)}{pops.map(([id, o]) => <Box key={id} look={s.look}><Popups list={o.d.po} s={s} path="w-pop:" /></Box>)}</>;
}

/** One widget alone, as a picture in the App store. `d`: its design, with the owner's words in it. */
export function ShowWidget({ d, config, look }) {
  const s = useMemo(() => pageScene(config, look), [config, look]); const bar = d.ba?.[0]; const cover = config.coverImage || s.products[0]?.image;
  return (
    <Box look={look}><Here.Provider value={s}>
      {d.top ? <Sections given={d.top} s={s} where="w-top" /> : (
        <div className="bk-show" data-at={bar ? bar.at || 'top' : undefined}>{cover && <img src={cover} alt="" loading="lazy" />}<Still pop={d.po?.[0]} bar={bar} s={s} /></div>
      )}
    </Here.Provider></Box>
  );
}
