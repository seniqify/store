// Training v3 (founder, 2026-12-03): 5 deep modules per role, a 10-question
// test after each, then a 25-question final exam. Mockup EfqGGjjiYHgsKVRR3Smg2k.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { COURSE, COURSE_TRACKS, courseFor, courseProgress, TEST_SIZE, FINAL_SIZE } from '../src/crm/crmTraining.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sql = read('supabase/crm-training-v3-forward.sql');
const bank = [...sql.matchAll(/^ \('([a-z0-9_]+-\d{2})', '([a-z0-9_]+)', array\[([^\]]*)\]::text\[\], '([a-z0-9_]+)', /gm)]
  .map(([, id, module, roles, lesson]) => ({ id, module, lesson, roles: roles.replace(/'/g, '').split(', ') }));

test('every role has 5 modules, and the app and the database agree on them', () => {
  for (const role of ['caller', 'field', 'ads']) {
    const c = courseFor(role);
    assert.equal(c.length, 5, role);
    assert.ok(c.every((m) => m.lessons.length >= 3 && m.minutes > 0), `${role}: every module has lessons`);
    const m = sql.match(new RegExp(`when '${role}' +then array\\[([^\\]]+)\\]`));
    assert.deepEqual(m[1].replace(/'/g, '').split(', '), COURSE_TRACKS[role], `${role}: same modules in the database`);
  }
  assert.equal(courseFor('field')[1].title, 'Your day, visits and the CRM');
  assert.equal(courseFor('ads')[0].title, 'PocketLink and our customers');
  assert.ok(courseFor('caller').flatMap((m) => m.lessons).every((l) => l.sections.every((x) => !x.roles || x.roles.includes('caller'))), 'role-only sections are filtered');
  assert.equal(TEST_SIZE, 10); assert.equal(FINAL_SIZE, 25);
});

test('the bank: 20 questions per module for each role, each pointing at a lesson of its module', () => {
  assert.ok(bank.length >= 200, `bank size ${bank.length}`);
  for (const [role, mods] of Object.entries(COURSE_TRACKS)) {
    for (const m of mods) assert.ok(bank.filter((q) => q.module === m && q.roles.includes(role)).length >= 20, `${role} ${m}`);
  }
  for (const q of bank) assert.ok(COURSE.find((m) => m.key === q.module).lessons.includes(q.lesson), `${q.id} -> ${q.lesson}`);
  const answers = [...sql.matchAll(/, (\d), '[^']*(?:''[^']*)*'\)(?:,|\n)/g)].map((x) => Number(x[1]));
  const spread = [0, 1, 2, 3].map((k) => answers.filter((a) => a === k).length);
  assert.ok(spread.every((n) => n >= bank.length / 8), `the right answers are spread over A-D: ${spread}`);
  // The answers never reach the browser: no source file holds the bank.
  const src = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? src(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  assert.ok(!src('src').some((f) => /\.(jsx?|json)$/.test(f) && read(f).includes('m_product-01')), 'no question ids in the app');
});

test('progress: read, test, wait an hour, pass, next module; final after all 5', () => {
  const now = Date.parse('2026-12-10T08:00:00Z');
  const mods = courseFor('caller');
  const allRead = (k) => mods[k].lessons.map((l) => l.key);
  let p = courseProgress({ role: 'caller', reads: [], attempts: [], now });
  assert.deepEqual(p.modules.map((m) => m.state), ['reading', 'locked', 'locked', 'locked', 'locked']);
  p = courseProgress({ role: 'caller', reads: allRead(0), attempts: [], now });
  assert.equal(p.modules[0].state, 'test');
  const failed = { kind: 'module', module: 'm_product', score: 6, total: 10, passed: false, submitted_at: new Date(now - 20 * 60000).toISOString(), deadline: new Date(now).toISOString() };
  p = courseProgress({ role: 'caller', reads: allRead(0), attempts: [failed], now });
  assert.equal(p.modules[0].state, 'wait'); assert.equal(p.modules[0].nextTry, now + 40 * 60000);
  const passed = { ...failed, score: 9, passed: true, submitted_at: new Date(now - 5 * 60000).toISOString() };
  p = courseProgress({ role: 'caller', reads: allRead(0), attempts: [failed, passed], now });
  assert.equal(p.modules[0].state, 'passed'); assert.equal(p.modules[0].best.score, 9); assert.equal(p.modules[1].state, 'reading');
  assert.equal(p.final.unlocked, false);
  const five = mods.map((m) => ({ kind: 'module', module: m.key, score: 10, total: 10, passed: true, submitted_at: new Date(now - 3600000).toISOString(), deadline: new Date(now).toISOString() }));
  p = courseProgress({ role: 'caller', reads: [], attempts: five, now });
  assert.equal(p.passedCount, 5); assert.equal(p.final.unlocked, true);
  const finalFail = { kind: 'final', module: null, score: 18, total: 25, passed: false, submitted_at: new Date(now - 60000).toISOString(), deadline: new Date(now).toISOString() };
  p = courseProgress({ role: 'caller', reads: [], attempts: [...five, finalFail], now });
  assert.equal(p.final.nextTry, Date.parse('2026-12-11T00:00:00+05:30'), 'the final can be tried again from midnight, India time');
});

test('server: graded in the database; the waits; only the final opens the work', () => {
  assert.match(sql, /order by random\(\) limit 10\) x;/);
  assert.match(sql, /if v_pos > 1 and not public\.sales_quiz_passed\(auth\.uid\(\), v_track\[v_pos - 1\]\) then/);
  assert.match(sql, /v_last > now\(\) - interval '1 hour' then\n\s+raise exception 'next try at %'/);
  assert.match(sql, /where x\.n <= 5;/, '5 from each module');
  assert.match(sql, /now\(\) \+ interval '30 minutes', v_ids\)/);
  assert.match(sql, /'try the final exam again tomorrow'/);
  assert.match(sql, /v_ok := not v_late and v_total > 0 and v_score \* 100 >= v_pct \* v_total;/);
  assert.match(sql, /if v_a\.kind = 'final' and v_ok then\n\s+update public\.sales_staff set qualified_at = coalesce\(qualified_at, now\(\)\)/);
  assert.match(sql, /'question', q\.question, 'options', q\.options\)/, 'the paper has no answers');
  assert.equal((read('supabase/crm-training-v3-verify.sql').match(/^select 'T\d/gm) || []).length, 7);
  const ui = read('src/crm/CrmTraining.jsx');
  assert.match(ui, /await quizSubmit\(paper\.attempt_id, answers\)/);
  assert.match(ui, /if \(timed && left === 0 && !busy\) Promise\.resolve\(\)\.then\(submit\)/, 'the final hands itself in at 0:00');
  assert.match(read('src/crm/CrmTeamPerson.jsx'), /courseProgress\(\{ role: s\.role, reads: training\.reads, attempts: training\.attempts \}\)/);
});
