import { mix } from './looks.mjs';

// The key's tag and the buttons. White can be read on all of them.
const KEYS = { safar: '#b3261e', haveli: '#8c2f39', sahyadri: '#a3542b', samudra: '#c9452b' };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');
/** The theme's colours and letters for everything under .hs, the booking steps too. */
export const stayLookVars = (k) => ({
  '--board': k.br, '--fob': KEYS[k.plan], '--act': k.plan === 'samudra' ? KEYS.samudra : k.br, '--ink': k.ink, '--soft': mix(k.ink, '#ffffff', 0.34), '--rule': mix(k.br, '#ffffff', 0.82), '--wash': k.sf, '--mid': mix(k.br, '#ffffff', 0.86), '--shade': rgb(mix(k.br, '#000000', 0.55)),
  '--sun': k.ac, '--page': k.bg, '--head': `'${k.fh}','Mukta',system-ui,sans-serif`, '--text': `'${k.fb}','Mukta',system-ui,sans-serif`, '--hw': String(k.hw), '--hs': String(k.hs),
});
/** What a guest of this kind of place asks first: it stands before the rooms. */
export const firstPart = (look) => ({ safar: 'far', sahyadri: 'acts', samudra: 'acts' }[look.plan] || null);
