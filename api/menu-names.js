// Menu languages: writes a restaurant's dish and category names the way they are
// said in Marathi, Hindi, Kannada, Telugu and Tamil, for the guest's table page.
//
// The owner reads them and corrects them (Manage › Menu › Menu languages);
// nothing is saved here. A few items per request, so each answer comes quickly.
//
// Owner-only: the store PIN is checked first (verify_store_pin, throttled per
// IP and per store), then the plan. Requires ANTHROPIC_API_KEY.
import Anthropic from '@anthropic-ai/sdk';
import { planWorks } from '../shared/plan-stage.mjs';
import { LANGS } from '../src/utils/menuText.js';
import { cleanWritten } from '../src/utils/menuNames.js';
import { SB, ANON } from './meta/_meta.js';
import { cleanSlug, cleanHashedPin, clientIp, verifyOwnerPin } from './domains/_auth.js';

const MODEL = 'claude-opus-5-5';
const MAX_ITEMS = 8;

async function loadStore(slug) {
  try {
    const r = await fetch(`${SB}/rest/v1/stores?slug=eq.${slug}&select=config:public_config&limit=1`, {
      headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
    });
    if (!r.ok) return null;
    return (await r.json())[0]?.config || null;
  } catch { return null; }
}

// Any active paid plan, as for AI Auto-fill.
function isPaid(config) {
  const plan = config?.plan;
  if (!plan || plan === 'free') return false;
  const exp = config?.planExpiresAt;
  return exp ? planWorks(config) /* runs, or ended under 7 days ago (grace) */ : true;
}

const SYSTEM = `You write restaurant menus in Indian languages. You are given dishes and menu headings from one restaurant, and you write each one the way people who read that language say it, and the way it is printed on menus in their own town. A guest who reads only that language orders from what you write.

How to write a name:
- Most dish names are said the same everywhere, so write the sound in the script: Paneer Tikka is पनीर टिक्का, ಪನೀರ್ ಟಿಕ್ಕಾ, పనీర్ టిక్కా, பன்னீர் டிக்கா. English menu words people use every day (Starters, Main course, Special, Butter, Fry) are also written by sound.
- Use the everyday local word where the language has one for that food. Masala Chaas is मसाला ताक in Marathi, मसाला छाछ in Hindi, ಮಸಾಲಾ ಮಜ್ಜಿಗೆ, మసాలా మజ్జిగ, மசாலா மோர். Dal is डाळ in Marathi and दाल in Hindi. Biryani is बिर्याणी in Marathi and बिरयानी in Hindi. Veg is व्हेज in Marathi and वेज in Hindi.
- A thali, a full meal on one plate, is थाळी in Marathi and थाली in Hindi, but ಊಟ in Kannada, భోజనం in Telugu and சாப்பாடு in Tamil. Never write its sound in Telugu or Tamil: there the word means a wedding necklace.
- Marathi and Hindi are different languages. Use Marathi words and spelling for Marathi, not Hindi ones.
- Keep numbers as digits. "(2 pcs)" is (2 नग) in Marathi, (2 पीस) in Hindi and (2) in the others.
- Write only what the restaurant wrote. Never add an ingredient, a taste, praise, or whether it is veg.
- English: the name as it is printed in English. If it is already in English, copy it exactly.

"about" is the dish's description. Write it as one short natural line of at most 14 words, with the same facts and nothing new. When the description is empty, leave every "about" empty.

Plain text only: no quotes, no emoji, no notes. Answer for every id you are given.`;

function schemaFor(langs) {
  const words = {
    type: 'object',
    properties: Object.fromEntries(langs.map((c) => [c, { type: 'string', description: LANGS.find((l) => l.code === c).en }])),
    required: langs,
    additionalProperties: false,
  };
  return {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string', description: 'The id you were given.' }, names: words, about: words },
          required: ['id', 'names', 'about'],
          additionalProperties: false,
        },
      },
    },
    required: ['items'],
    additionalProperties: false,
  };
}

const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'method' }); return; }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const slug = cleanSlug(body.slug);
    const hashedPin = cleanHashedPin(body.hashedPin);
    const langs = LANGS.map((l) => l.code).filter((c) => Array.isArray(body.langs) && body.langs.includes(c));
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS)
      .map((x) => ({ id: line(x?.id, 80), kind: x?.kind === 'category' ? 'menu heading' : 'dish', name: line(x?.name, 120), description: line(x?.about, 300), under: line(x?.category, 60) }))
      .filter((x) => x.id && x.name);
    if (!slug || !hashedPin || !langs.length || !items.length) { res.status(400).json({ error: 'bad_request' }); return; }

    if (!(await verifyOwnerPin({ supabaseUrl: SB }, slug, hashedPin, clientIp(req)))) { res.status(403).json({ error: 'pin' }); return; }
    const config = await loadStore(slug);
    if (!config) { res.status(404).json({ error: 'store' }); return; }
    if (config.businessType !== 'restaurant') { res.status(403).json({ error: 'kind' }); return; }
    if (!isPaid(config)) { res.status(403).json({ error: 'plan' }); return; }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) { res.status(503).json({ error: 'not_configured' }); return; }

    const anthropic = new Anthropic({ apiKey, timeout: 100000, maxRetries: 1 });
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: schemaFor(langs) } },
      messages: [{ role: 'user', content: `Write these ${items.length} for the menu.\n${JSON.stringify(items)}` }],
    });
    // A half-finished answer is not used: the owner can press the button again.
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') { res.status(200).json({ error: 'busy' }); return; }

    const text = (response.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    let out;
    try { out = JSON.parse(text); } catch { out = null; }
    const asked = new Set(items.map((x) => x.id));
    const written = {};
    for (const row of Array.isArray(out?.items) ? out.items : []) {
      if (!asked.has(row?.id)) continue;
      const w = cleanWritten(row, langs);
      if (Object.keys(w.names).length) written[row.id] = w;
    }
    if (!Object.keys(written).length) { res.status(200).json({ error: 'busy' }); return; }
    res.status(200).json({ items: written });
  } catch (e) {
    console.error('menu-names', e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : e?.name || 'error');
    res.status(200).json({ error: 'busy' });
  }
}
