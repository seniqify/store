/** The cart's "add one more" line for a Buy X Get Y sale. */
export function nudgeText(n) {
  if (n.kind === 'gift') return `Add ${n.add} more to get ${n.giftName} free`;
  if (n.kind === 'mix') return `Add ${n.add} more from "${n.offerName}", the cheaper ${n.add === 1 ? 'one is' : 'ones are'} free`;
  return `Add ${n.add} more ${n.name}, ${n.add === 1 ? 'it is' : 'they are'} free`;
}
