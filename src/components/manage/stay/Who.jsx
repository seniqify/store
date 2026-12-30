// For whom: a guest who stays here now, or somebody who only comes for the day.
import { Field } from '../../booking/parts';
import { firstName } from '../../../utils/stay';
import { useDesk } from './ctx';
import { Pills } from './pieces';

/** What the database needs from { b, name, phone }, or null while it is not complete. */
export const whoArgs = (v) => (v.b && v.b !== 'new' ? { b: v.b } : v.b === 'new' && v.name.trim().length > 1 && (!v.phone || /^[6-9]\d{9}$/.test(v.phone)) ? { name: v.name.trim(), phone: v.phone } : null);

export function Who({ value, set }) {
  const { team } = useDesk();
  return (
    <>
      <Pills list={[...(team?.guests || []).map((g) => [g.id, `${g.rooms[0]} ${firstName(g.name)}`]), ['new', 'Does not stay here']]} value={value.b} onPick={(b) => set({ ...value, b })} />
      {value.b === 'new' ? <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field id="wh-name" label="Name" autoComplete="off" maxLength={60} value={value.name} onChange={(e) => set({ ...value, name: e.target.value })} /><Field id="wh-phone" label="Mobile (if you like)" inputMode="numeric" autoComplete="off" value={value.phone} onChange={(e) => set({ ...value, phone: e.target.value.replace(/\D/g, '').slice(-10) })} hint="They pay at the counter." /></div> : null}
    </>
  );
}
