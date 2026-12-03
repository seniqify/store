// Builds supabase/crm-training-v3-forward.sql (schema + functions + the bank)
// from forward-head.sql and questions.mjs. To change a question: edit
// questions.mjs, run `node supabase/training-v3/gen.mjs`, apply the new SQL
// (the bank is upserted by id; keep ids stable).
import { readFileSync, writeFileSync } from 'node:fs';
import { BANK } from './questions.mjs';

const REPO = new URL('../../', import.meta.url);
const DIR = new URL('.', import.meta.url);
const ROLES = {
  m_product: ['caller', 'field', 'ads'], m_day: ['caller', 'field'], m_first_call: ['caller'], m_counter: ['field'],
  m_close: ['caller', 'field'], m_after: ['caller', 'field'],
  m_ads_sources: ['ads'], m_ads_check: ['ads'], m_ads_quality: ['ads'], m_ads_rules: ['ads'],
};
const TRACKS = {
  caller: ['m_product', 'm_day', 'm_first_call', 'm_close', 'm_after'],
  field: ['m_product', 'm_day', 'm_counter', 'm_close', 'm_after'],
  ads: ['m_product', 'm_ads_sources', 'm_ads_check', 'm_ads_quality', 'm_ads_rules'],
};
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
// The bank was written with the right answer mostly second: shuffle each
// question's options in a fixed order (seeded by its id), so the right letter
// is spread out. Ladders of numbers or prices keep their order.
function seeded(str) { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
const ladder = (opts) => opts.every((o) => /^(Rs )?[\d,.%]+(\b|$)/.test(o) || /^(None|One|Two|Three|Ten|Five)\b/.test(o));
function shuffle(id, options, answer) {
  if (ladder(options)) return { options, answer };
  const rnd = seeded(id);
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return { options: order.map((i) => options[i]), answer: order.indexOf(answer) };
}
const rows = [];
const problems = [];
for (const [mod, list] of Object.entries(BANK)) {
  list.forEach(([lesson, question, written, rightIdx, why, roles], i) => {
    const id = `${mod}-${String(i + 1).padStart(2, '0')}`;
    const { options, answer } = shuffle(id, written, rightIdx);
    const r = roles || ROLES[mod];
    if (!(answer >= 0 && answer < options.length)) problems.push(`${id}: answer out of range`);
    if (options.length !== 4) problems.push(`${id}: ${options.length} options`);
    if (new Set(options).size !== options.length) problems.push(`${id}: duplicate options`);
    for (const t of [question, why, ...options]) if (/[^\x20-\x7E]/.test(t)) problems.push(`${id}: not ASCII: ${t}`);
    if (question.length > 400 || why.length > 400) problems.push(`${id}: too long`);
    rows.push({ id, mod, lesson, question, options, answer, why, roles: r });
  });
}
// Each role needs at least 10 questions in each of its modules (20 for a full bank).
for (const [role, mods] of Object.entries(TRACKS)) {
  for (const m of mods) {
    const n = rows.filter((r) => r.mod === m && r.roles.includes(role)).length;
    if (n < 20) problems.push(`${role} ${m}: only ${n} questions`);
  }
}
// The right answer should not always be the same letter.
const spread = [0, 1, 2, 3].map((k) => rows.filter((r) => r.answer === k).length);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }

const values = rows.map((r) => ` (${q(r.id)}, ${q(r.mod)}, array[${r.roles.map(q).join(', ')}]::text[], ${q(r.lesson)}, ${q(r.question)}, ${q(JSON.stringify(r.options))}, ${r.answer}, ${q(r.why)})`).join(',\n');
const head = readFileSync(new URL('forward-head.sql', DIR), 'utf8').replace(/\r\n/g, '\n');
const sql = `${head}insert into public.sales_quiz_questions (id, module, roles, lesson, question, options, answer, why) values
${values}
on conflict (id) do update set module = excluded.module, roles = excluded.roles, lesson = excluded.lesson, question = excluded.question,
  options = excluded.options, answer = excluded.answer, why = excluded.why, active = true;

commit;
`;
writeFileSync(new URL('supabase/crm-training-v3-forward.sql', REPO), sql);
console.log(`${rows.length} questions; right answer by letter A-D: ${spread.join(' / ')}`);
