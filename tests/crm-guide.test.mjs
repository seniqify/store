// PocketLink Guide (founder, 2026-12-03): a teacher-style course on
// PocketLink itself, separate from Training.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIDE, GUIDE_LESSONS, GUIDE_MINUTES, guideProgress } from '../src/crm/guideContent.js';
import { PRICE } from '../src/utils/planLimits.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SHOTS = JSON.parse(read('src/crm/trainingShots.json'));
const TYPES = ['p', 'h', 'list', 'how', 'say', 'story', 'flow', 'compare', 'qa', 'try', 'note', 'shot', 'caption'];

test('12 chapters, every lesson complete and well formed', () => {
  assert.equal(GUIDE.length, 12);
  assert.ok(GUIDE_LESSONS.length >= 35, `${GUIDE_LESSONS.length} lessons`);
  assert.ok(GUIDE_MINUTES >= 180, `${GUIDE_MINUTES} minutes`);
  const keys = GUIDE_LESSONS.map((l) => l.key);
  assert.equal(new Set(keys).size, keys.length, 'lesson keys are unique');
  for (const l of GUIDE_LESSONS) {
    assert.match(l.key, /^g_[a-z0-9_]{2,37}$/, `${l.key}: saved in sales_training, so it must fit its key rule`);
    assert.ok(l.title && l.minutes > 0 && l.sections.length >= 2, `${l.key}: title, minutes, sections`);
    assert.ok(l.recap?.length >= 1, `${l.key}: recap`);
    assert.ok(l.check && l.check.answer >= 0 && l.check.answer < l.check.options.length && l.check.why, `${l.key}: a quick question with a right answer`);
    for (const s of l.sections) {
      assert.ok(Object.keys(s).every((k) => TYPES.includes(k)), `${l.key}: section type ${Object.keys(s)}`);
      if (s.shot) assert.ok(SHOTS[s.shot], `${l.key}: screenshot ${s.shot} exists`);
      if (s.flow) assert.ok(s.flow.steps.length >= 3);
      if (s.compare) assert.ok(s.compare.before.length && s.compare.after.length);
      if (s.qa) assert.ok(s.qa.items.every((x) => x.length === 2 && x[0] && x[1]));
    }
  }
  assert.ok(GUIDE_LESSONS.some((l) => l.sections.some((s) => s.try)), 'it has hands-on tasks');
});

test('facts: the live price, never an old one; covers the main tools', () => {
  const text = JSON.stringify(GUIDE);
  assert.ok(text.includes(`₹${PRICE.quarterly.toLocaleString('en-IN')}`) && text.includes(`₹${PRICE.yearly.toLocaleString('en-IN')}`), 'today’s prices');
  for (const old of ['₹699', '₹1,099', '₹9,999', '₹1,499']) assert.ok(!text.includes(old), `no old price ${old}`);
  for (const word of ['Razorpay', 'Delhivery', 'Shadowfax', 'Coins', 'RTO', 'Hisaab', 'kitchen screen', 'Marketplace', 'Manage', 'abandoned', 'review', 'coupon', 'QR']) {
    assert.ok(text.toLowerCase().includes(word.toLowerCase()), `covers ${word}`);
  }
  assert.ok(text.includes('0% commission') || text.includes('No commission'), 'commission explained');
});

test('progress: what is read, and where to continue', () => {
  let p = guideProgress([]);
  assert.equal(p.read, 0); assert.equal(p.next.key, GUIDE_LESSONS[0].key); assert.equal(p.chapters[0].done, false);
  p = guideProgress(GUIDE.flatMap((c) => c.lessons.map((l) => l.key)).slice(0, 3));
  assert.equal(p.read, 3); assert.equal(p.next.key, GUIDE_LESSONS[3].key); assert.equal(p.chapters[0].done, true);
  p = guideProgress(GUIDE_LESSONS.map((l) => l.key));
  assert.equal(p.pct, 100); assert.equal(p.next, null);
});

test('wiring: menu for every role, route, icon, links', () => {
  const styles = read('src/crm/crmStyles.js');
  assert.equal((styles.match(/\['guide', 'PocketLink Guide', 'guide'\]/g) || []).length, 4, 'every role has the Guide');
  assert.match(read('src/crm/CrmApp.jsx'), /<Route path="guide" element=\{<CrmGuide \/>\} \/>/);
  assert.match(read('src/crm/ui.jsx'), /\n {2}guide: </);
  const page = read('src/crm/CrmGuide.jsx');
  assert.match(page, /await markModuleDone\(me\.user_id, lesson\.key\)/, 'reading is saved');
  assert.match(page, /x\.module\.startsWith\('g_'\)/);
  const tr = read('src/crm/CrmTraining.jsx');
  assert.match(tr, /New to PocketLink\? Read the PocketLink Guide first/);
  assert.match(tr, /guideProgress\(reads\.filter\(\(d\) => d\.staff_id === s\.user_id\)/, 'managers see who read it');
});
