// PocketLink Guide (founder, 2026-12-03: "a full different training set to
// teach the employee, like a teacher teaching a student: the whole
// introduction of PocketLink, the concept, why people need it, the tools and
// their features, like a guide; it should include each and every thing").
//
// Separate from Training (crmTraining.js: the job, with tests). Read in order;
// reading is saved in sales_training under each lesson's key (g_...).
//
// A chapter: { key, title, blurb, lessons }. A lesson: { key, title, minutes,
// sections, recap: [..], check: { q, options, answer, why } }. A section is:
//   { p }                                  the teacher talking
//   { h, p } / { h, list } / { h, how }    heading + text, bullets, steps
//   { say }                                "In simple words": the line to remember
//   { story: { title, text } }             a short story
//   { flow: { h, steps } }                 a picture of steps with arrows
//   { compare: { h, before, after } }      before / after, side by side
//   { qa: { h, items: [[q, a]] } }         terms or questions with answers
//   { try }                                "Try it now": a task on the phone
//   { note }                               the teacher's warning or tip
//   { shot, h, caption }                   a real screenshot (trainingShots.json)
import { CHAPTERS_BASICS } from './guideBasics.js';
import { CHAPTERS_PRODUCT } from './guideProduct.js';
import { CHAPTERS_MORE } from './guideMore.js';

export const GUIDE = Object.freeze([...CHAPTERS_BASICS, ...CHAPTERS_PRODUCT, ...CHAPTERS_MORE]);

/** Every lesson in reading order, with its chapter. */
export const GUIDE_LESSONS = Object.freeze(GUIDE.flatMap((c, ci) => c.lessons.map((l, li) => ({ ...l, chapter: c.key, chapterTitle: c.title, chapterNo: ci + 1, lessonNo: li + 1 }))));

export const GUIDE_MINUTES = GUIDE_LESSONS.reduce((a, l) => a + (l.minutes || 0), 0);

/**
 * Where someone is in the guide, from their reads (lesson keys).
 * -> { read, total, pct, next (the first unread lesson, or null), chapters: [{ key, read, total, done }] }
 */
export function guideProgress(reads = []) {
  const set = new Set(reads);
  const read = GUIDE_LESSONS.filter((l) => set.has(l.key)).length;
  return {
    read, total: GUIDE_LESSONS.length,
    pct: Math.round((read / GUIDE_LESSONS.length) * 100),
    next: GUIDE_LESSONS.find((l) => !set.has(l.key)) || null,
    chapters: GUIDE.map((c) => {
      const r = c.lessons.filter((l) => set.has(l.key)).length;
      return { key: c.key, read: r, total: c.lessons.length, done: r === c.lessons.length };
    }),
  };
}
