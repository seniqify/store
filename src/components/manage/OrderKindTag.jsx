import { UtensilsCrossed, BedDouble, ShoppingBag, Bike } from 'lucide-react';

/** "Table 5", "Room 101", "Takeaway" or "Delivery" on a restaurant's order (orderKind). */
const LOOK = {
  table:    { Icon: UtensilsCrossed, color: '#9a3412', bg: '#ffedd5' },
  room:     { Icon: BedDouble,       color: '#9a3412', bg: '#ffedd5' },
  stay:     { Icon: BedDouble,       color: '#115e59', bg: '#ccfbf1' },
  takeaway: { Icon: ShoppingBag,     color: '#6b21a8', bg: '#f3e8ff' },
  delivery: { Icon: Bike,            color: '#075985', bg: '#e0f2fe' },
};

export default function OrderKindTag({ kind, big = false }) {
  const { Icon, color, bg } = LOOK[kind.key] || LOOK.delivery;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-bold whitespace-nowrap flex-shrink-0 ${big ? 'text-[11px] px-2.5 py-1' : 'h-5 px-2 text-[11px]'}`}
          style={{ background: bg, color }}>
      <Icon size={big ? 12 : 11} strokeWidth={2.5} aria-hidden="true" />{kind.label}
    </span>
  );
}
