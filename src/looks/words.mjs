/** Two lists that every part of a design shares: where a button goes, and the small pictures. */
const list = (...a) => Object.freeze(a);
/** Where a button goes. c1 to c6: the shop's first to sixth category. */
export const GOES = list('', 'offers', 'whatsapp', 'call', 'map', 'top', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6');
/** The same in words, for Studio; the owner reads the names of their own categories. */
export const GO_NAMES = Object.freeze([['', 'To all products'], ['offers', 'To the offers'], ['whatsapp', 'To WhatsApp'], ['call', 'Calls the shop'], ['map', 'To the map'], ['top', 'Back to the top'], ...[1, 2, 3, 4, 5, 6].map((n) => [`c${n}`, `To category ${n} of the shop`])]);
export const ICONS = list('truck', 'cash', 'card', 'chat', 'shop', 'tick', 'gift', 'star', 'heart', 'leaf', 'shield', 'clock', 'phone', 'pin', 'tag', 'spark', 'box', 'back', 'hand', 'home', 'flame', 'percent', 'medal', 'smile', 'gem', 'scissors', 'shirt', 'sun', 'flower', 'food', 'sofa', 'music');
