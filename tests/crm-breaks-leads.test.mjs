// Sales CRM part 7 (founder, 2026-12-09 "60 minutes total 30 min lunch and 15 - 15
// min small break, go ahead with a b c"):
//   A. breaks: one lunch, short breaks; break minutes are not quiet time
//   B. Ads & leads see only leads the ads team or the ad forms brought in;
//      a caller's lead left with nobody goes back to them
//   C. a worked lead moves on: overdue follow-up cleared, New -> Contacted
// The SQL runs on local Postgres outside this suite (on top of parts 1-6, the
// department scope and team leads: breaks, visibility, sales_log, undo and redo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  workRule, workRuleFromForm, breakNow, breaksLeft, breakLine, quietNow, buildQueue, followupColumns, istInstant, istDate,
} from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fwd = read('supabase/crm-breaks-leads-forward.sql');
const back = read('supabase/crm-breaks-leads-ROLLBACK.sql');
const verify = read('supabase/crm-breaks-leads-verify.sql');

test('A: the break allowance defaults to lunch 30 + 2 short of 15, and Settings can change it', () => {
  assert.deepEqual(workRule({}).breaks, { lunch_min: 30, short_min: 15, short_count: 2 });
  assert.deepEqual(workRule({ work_rule: { breaks: { lunch_min: 45 } } }).breaks, { lunch_min: 45, short_min: 15, short_count: 2 });
  const r = workRuleFromForm({ lunch_min: '40', short_min: '200', short_count: '-1' });
  assert.deepEqual(r.breaks, { lunch_min: 40, short_min: 60, short_count: 0 });
  assert.deepEqual(workRuleFromForm({}).breaks, { lunch_min: 30, short_min: 15, short_count: 2 });
});

test('A: the break someone is on now, with time left or over', () => {
  const now = Date.UTC(2026, 11, 9, 8, 0);
  assert.equal(breakNow(null, now), null);
  assert.equal(breakNow({ open_kind: null }, now), null);
  const on = breakNow({ open_kind: 'lunch', open_since: new Date(now - 12 * 60000).toISOString(), open_allow: 30 }, now);
  assert.deepEqual({ ...on, since: 0 }, { kind: 'lunch', label: 'Lunch', since: 0, min: 12, allow: 30, left: 18, over: 0 });
  const long = breakNow({ open_kind: 'short', open_since: new Date(now - 21 * 60000).toISOString(), open_allow: 15 }, now);
  assert.equal(long.over, 6);
  assert.equal(long.left, 0);
});

test('A: break minutes left today (part 9: minutes, not a count of breaks)', () => {
  const rule = workRule({});
  assert.deepEqual(breaksLeft(null, rule), { lunch: true, short: true, lunchLeft: 30, shortLeft: 30, lunchPool: 30, shortPool: 30 });
  const tapped = breaksLeft({ lunch_n: 1, short_n: 1, lunch_min: 0, short_min: 0 }, rule);
  assert.ok(tapped.lunch && tapped.short && tapped.lunchLeft === 30, 'a 2-second lunch leaves the lunch');
  assert.equal(breaksLeft({ lunch_n: 2, lunch_min: 30 }, rule).lunch, false);
  assert.equal(breaksLeft({ short_n: 1, short_min: 18 }, rule).shortLeft, 12);
  assert.equal(breaksLeft({ short_n: 3, short_min: 31 }, rule).short, false);
  const none = breaksLeft(null, workRule({ work_rule: { breaks: { lunch_min: 0, short_min: 0 } } }));
  assert.equal(none.lunch, false);
  assert.equal(none.short, false);
});

test('A: a day\'s breaks in one line', () => {
  assert.equal(breakLine(null), '');
  assert.equal(breakLine({ breaks: 0 }), '');
  assert.equal(breakLine({ breaks: 3, lunch_n: 1, short_n: 2, lunch_min: 30, short_min: 28, total_min: 58, over_min: 0 }), '58 m (lunch 30 m, short 28 m)');
  assert.equal(breakLine({ breaks: 1, lunch_n: 1, short_n: 0, lunch_min: 45, total_min: 45, over_min: 15 }), '45 m (lunch 45 m) · 15 m over');
});

test('A: nobody is "quiet" while on a break, and quiet counts from the end of the last one', () => {
  const today = istDate(Date.UTC(2026, 11, 9, 6));
  const staff = { active: true, role: 'caller', shift_start: '09:30', shift_end: '18:30' };
  const row = { first_seen_at: new Date(istInstant(today, 9, 30)).toISOString() };
  const work = { last_work_at: new Date(istInstant(today, 12, 30)).toISOString() };
  const rule = workRule({});
  const now = istInstant(today, 14, 0);
  assert.equal(quietNow({ staff, row, work, rule, today, now }).min, 90);
  const onLunch = { open_kind: 'lunch', open_since: new Date(istInstant(today, 13, 40)).toISOString(), open_allow: 30 };
  assert.equal(quietNow({ staff, row, work, rule, today, brk: onLunch, now }), null);
  const back = { open_kind: null, last_end: new Date(istInstant(today, 13, 30)).toISOString() };
  assert.equal(quietNow({ staff, row, work, rule, today, brk: back, now }), null, '30 minutes since lunch ended: not yet quiet');
  const later = istInstant(today, 14, 45);
  assert.equal(quietNow({ staff, row, work, rule, today, brk: back, now: later }).min, 75);
});

test('C: worked leads with no next time get their own group in the queue and on Follow-ups', () => {
  const now = Date.UTC(2026, 11, 9, 6);
  const leads = [
    { id: 'due', stage: 'new', next_action_at: new Date(now - 3600000).toISOString(), assigned_to: 'u' },
    { id: 'fresh', stage: 'new', next_action_at: null, last_activity_at: null, created_at: new Date(now).toISOString(), assigned_to: 'u' },
    { id: 'worked', stage: 'contacted', next_action_at: null, last_activity_at: new Date(now - 600000).toISOString(), assigned_to: 'u' },
    { id: 'won', stage: 'won', next_action_at: null, last_activity_at: new Date(now).toISOString(), assigned_to: 'u' },
  ];
  const q = buildQueue(leads, now);
  assert.deepEqual(q.now.map((l) => l.id), ['due']);
  assert.deepEqual(q.fresh.map((l) => l.id), ['fresh']);
  assert.deepEqual(q.nostep.map((l) => l.id), ['worked']);
  const c = followupColumns(leads, now);
  assert.deepEqual(c.today.map((l) => l.id), ['due'], 'due an hour ago is still Today (Late is an earlier day)');
  assert.deepEqual(c.none.map((l) => l.id), ['worked']);
});

test('the SQL: breaks, visibility and moving on, with an exact undo', () => {
  assert.match(fwd, /create table if not exists public\.sales_breaks/);
  assert.match(fwd, /create unique index if not exists sales_breaks_one_open on public\.sales_breaks \(staff_id\) where ended_at is null/);
  assert.match(fwd, /create or replace function public\.sales_break\(p_action text, p_kind text default null\)/);
  assert.match(fwd, /lunch break already taken today/);
  assert.match(fwd, /make_interval\(mins => public\.sales_break_allow\(b\.kind\)\)/, 'a break counts only up to its allowance');
  assert.match(fwd, /or public\.sales_ads_sees\(source, created_by, verified_by\)\);/);
  assert.doesNotMatch(fwd.slice(fwd.indexOf('create policy sales_leads_read')), /^\s+or \(public\.sales_is_ads\(\) and \(source in/m);
  assert.match(fwd, /Given back to the person who added it/);
  assert.match(fwd, /when next_action_at <= now\(\) then null else next_action_at end/);
  assert.match(fwd, /then 'contacted' end;/);
  assert.match(back, /drop table if exists public\.sales_breaks;/);
  assert.match(back, /next_action_at   = case when p_next_at is not null or p_stage in \('won', 'lost'\) then p_next_at else next_action_at end,/);
  assert.match(back, /or \(public\.sales_is_ads\(\) and \(source in \('facebook', 'instagram', 'google', 'website', 'whatsapp'\)/);
  assert.equal((verify.match(/then 'PASS' else 'FAIL' end/g) || []).length, 9);
  for (const t of [fwd, back]) {
    assert.ok(t.trimEnd().endsWith('commit;'));
    assert.ok(/\nbegin;\n/.test(t));
  }
});
