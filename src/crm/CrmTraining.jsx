// Training v3 (founder, 2026-12-03: "deep 5 modules, each with its own test
// of 10 questions, then a final exam with a mix of all"; mockup
// EfqGGjjiYHgsKVRR3Smg2k). Each role reads 5 modules of lessons
// (crmTraining.js COURSE); a module's 10-question test opens when all its
// lessons are read and the module before it is passed; after all 5, a
// 25-question final exam (30 minutes). Everything is graded on the server
// (sales_quiz_start / sales_final_start / sales_quiz_submit). Passing the final
// opens their work; the manager then signs them off in Team. A manager can
// read every role's modules and sees everyone's progress.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCrm, initials } from './crmContext.js';
import { trainingDone, markModuleDone, quizStart, finalStart, quizSubmit, quizAttempts } from './crmService.js';
import { istTime } from './crmLogic.js';
import { courseFor, courseProgress, TRACK_LABEL, TEST_SIZE, FINAL_SIZE, FINAL_MINUTES, RETRY_HOURS } from './crmTraining.js';
import { GUIDE_LESSONS, guideProgress } from './guideContent.js';
import SHOTS from './trainingShots.json';
import IncentiveExplainer from './CrmIncentiveExplainer.jsx';
import { Icon, Spinner, Notice } from './ui.jsx';
import { btn, card } from './crmStyles.js';

const ROLES = ['caller', 'field', 'ads'];
const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';
const timeOf = (ms) => istTime(new Date(ms).toISOString());
const OPENS = { caller: 'your call queue opens', field: 'check-ins open', ads: 'Check leads opens' };
const saved = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

/** A real CRM screen with numbered markers, and what each number means. */
function Shot({ name, h, caption, steps = [] }) {
  const s = SHOTS[name];
  if (!s) return null;
  return (
    <figure className="space-y-2 m-0">
      {h && <h3 className="font-extrabold">{h}</h3>}
      <div className="flex flex-col md:flex-row gap-4 items-start">
        <div className="relative w-full max-w-[320px] mx-auto md:mx-0 shrink-0 rounded-2xl border border-gray-200 overflow-hidden shadow-sm bg-white">
          <img src={`/crm-training/${name}.webp`} alt={caption || h || ''} width={s.w} height={s.h} loading="lazy" className="block w-full h-auto" />
          {s.marks.map((mk) => (
            <span key={mk.n} aria-hidden="true" style={{ left: `${mk.x}%`, top: `${mk.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-amber-400 text-amber-950 text-[12px] font-extrabold grid place-items-center ring-2 ring-white shadow">{mk.n}</span>
          ))}
        </div>
        <figcaption className="flex-1 min-w-0 space-y-2">
          {caption && <p className="text-[14px] text-gray-700">{caption}</p>}
          {steps.length > 0 && (
            <ol className="space-y-2">
              {steps.map((t, i) => (
                <li key={t} className="flex gap-2.5 text-[14px] leading-relaxed text-gray-800">
                  <span aria-hidden="true" className="w-6 h-6 shrink-0 rounded-full bg-amber-400 text-amber-950 text-[12px] font-extrabold grid place-items-center">{i + 1}</span>
                  <span><span className="sr-only">Marker {i + 1}: </span>{t}</span>
                </li>
              ))}
            </ol>
          )}
        </figcaption>
      </div>
    </figure>
  );
}

function SelfCheck({ c }) {
  const [pick, setPick] = useState(null);
  if (!c) return null;
  const right = pick === c.answer;
  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2" aria-label="Quick check">
      <h3 className="font-extrabold text-blue-950">Quick check (not counted)</h3>
      <p className="font-bold text-[14.5px]">{c.q}</p>
      <div className="space-y-1.5">
        {c.options.map((o, i) => (
          <button key={o} type="button" onClick={() => setPick(i)} aria-pressed={pick === i}
            className={`w-full text-left rounded-xl border-2 px-3 py-2.5 text-[14px] bg-white ${pick === i ? (right ? 'border-green-700' : 'border-red-500') : 'border-gray-200'}`}>{o}</button>
        ))}
      </div>
      {pick != null && <p role="status" className={`text-[13.5px] font-bold ${right ? 'text-green-800' : 'text-red-700'}`}>{right ? 'Right. ' : 'Not quite. '}<span className="font-normal text-gray-800">{c.why}</span></p>}
    </section>
  );
}

// ── A lesson ────────────────────────────────────────────────────────────────
function LessonView({ mod, index, role, isRead, canMark, onRead, go }) {
  const { settings } = useCrm();
  const [busy, setBusy] = useState(false);
  const l = mod.lessons[index];
  const prev = mod.lessons[index - 1];
  const next = mod.lessons[index + 1];
  const finish = async () => {
    setBusy(true);
    try { if (canMark && !isRead) await onRead(l.key); go(next ? { m: mod.key, l: next.key } : { m: mod.key }); } finally { setBusy(false); }
  };
  return (
    <article className="max-w-3xl space-y-4">
      <div className="space-y-2">
        <button type="button" className="text-sm font-bold text-green-700" onClick={() => go({ m: mod.key })}>‹ {mod.title}</button>
        <div className="flex gap-1" role="img" aria-label={`Lesson ${index + 1} of ${mod.lessons.length}`}>
          {mod.lessons.map((x, i) => <span key={x.key} className={`flex-1 h-1.5 rounded-full ${i < index ? 'bg-green-600' : i === index ? 'bg-amber-500' : 'bg-gray-200'}`} />)}
        </div>
        <p className="text-[12.5px] text-gray-500 m-0">Lesson {index + 1} of {mod.lessons.length} · about {l.minutes} minutes{isRead ? ' · read' : ''}</p>
      </div>
      <div className={`${card} p-5 space-y-5`}>
        <h1 className="text-2xl font-extrabold m-0">{l.title}</h1>
        <p className="text-[15.5px] leading-relaxed text-gray-800 m-0">{l.intro}</p>
        {l.sections.map((s, i) => {
          if (s.widget === 'incentive') {
            return (
              <section key={`w${i}`} className="space-y-2">
                <h3 className="font-extrabold">How the incentive works</h3>
                <IncentiveExplainer cfg={settings?.incentive} role={role === 'ads' ? 'ads' : undefined} />
              </section>
            );
          }
          if (s.shot) return <Shot key={s.shot} name={s.shot} h={s.h} caption={s.caption} steps={s.steps} />;
          return (
            <section key={s.h} className="space-y-1.5">
              <h3 className="font-extrabold">{s.h}</h3>
              {s.p && <p className="text-[14.5px] leading-relaxed text-gray-800 m-0">{s.p}</p>}
              {s.list && <ul className="list-disc pl-5 space-y-1 text-[14.5px] leading-relaxed text-gray-800">{s.list.map((x) => <li key={x}>{x}</li>)}</ul>}
              {s.how && (
                <ol className="space-y-2 p-0 m-0 list-none">
                  {s.how.map((x, k) => (
                    <li key={x} className="flex gap-2.5 text-[14.5px] leading-relaxed text-gray-800">
                      <span aria-hidden="true" className="w-6 h-6 shrink-0 rounded-full bg-green-700 text-white text-[12px] font-extrabold grid place-items-center">{k + 1}</span>{x}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
        {l.mistakes?.length > 0 && (
          <section className="rounded-xl bg-red-50 border border-red-200 p-4">
            <h3 className="font-extrabold text-red-900 m-0">Never / common mistakes</h3>
            <ul className="mt-1 space-y-1 text-[14px] text-red-900 p-0 list-none">{l.mistakes.map((x) => <li key={x} className="flex gap-2"><Icon name="x" size={16} className="mt-0.5 shrink-0" />{x}</li>)}</ul>
          </section>
        )}
        <SelfCheck c={l.check} />
        <section className="rounded-xl bg-green-50 border border-green-200 p-4">
          <h3 className="font-extrabold text-green-900 m-0">Remember</h3>
          <ul className="mt-1 space-y-1 text-[14px] text-green-900 p-0 list-none">{l.points.map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{x}</li>)}</ul>
        </section>
      </div>
      <div className="flex gap-2 sticky bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] lg:bottom-4">
        {prev && <button type="button" className={btn.ghost} onClick={() => go({ m: mod.key, l: prev.key })}>‹ Lesson {index}</button>}
        <button type="button" className={`${btn.primary} flex-1`} disabled={busy} onClick={finish}>
          {busy ? 'Saving…' : next ? `Next: lesson ${index + 2} ›` : canMark ? 'Done: back to the module' : 'Back to the module'}
        </button>
      </div>
    </article>
  );
}

// ── A test or the final exam: one question at a time ───────────────────────
function Paper({ paper, title, onDone, onCancel }) {
  const key = `pl_quiz_${paper.attempt_id}`;
  const [answers, setAnswers] = useState(() => saved(key) || {});
  const [i, setI] = useState(0);
  const [flags, setFlags] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const timed = paper.kind === 'final';
  const left = Math.max(0, Date.parse(paper.deadline) - now);
  const qs = paper.questions;
  const q = qs[i];
  useEffect(() => { save(key, answers); }, [key, answers]);
  useEffect(() => {
    if (!timed) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timed]);

  const submit = useCallback(async () => {
    setBusy(true); setErr('');
    try { const r = await quizSubmit(paper.attempt_id, answers); try { localStorage.removeItem(key); } catch { /* ignore */ } onDone(r); }
    catch (x) { setErr(x.message); setBusy(false); }
  }, [paper.attempt_id, answers, key, onDone]);
  useEffect(() => { if (timed && left === 0 && !busy) Promise.resolve().then(submit); }, [timed, left, busy, submit]);

  const answered = qs.filter((x) => answers[x.id] != null).length;
  const pick = (k) => setAnswers({ ...answers, [q.id]: k });
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  return (
    <section className="max-w-2xl space-y-4" aria-label={title}>
      <div className={`${timed ? 'bg-[#0f1f18] text-white' : card} rounded-2xl p-4 space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <span><b className="block text-[15px]">{title}</b><span className={`text-[12.5px] ${timed ? 'text-green-200' : 'text-gray-600'}`}>Question {i + 1} of {qs.length} · pass {Math.ceil((paper.pass_pct / 100) * qs.length)} of {qs.length}</span></span>
          {timed && <span role="timer" aria-live="off" className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-full font-extrabold tabular-nums ${left < 5 * 60000 ? 'bg-red-500/90' : 'bg-white/10'}`}><Icon name="clock" size={15} />{mm}:{String(ss).padStart(2, '0')} left</span>}
        </div>
        <div className={`grid gap-1 ${qs.length > 12 ? 'grid-cols-[repeat(13,minmax(0,1fr))]' : 'grid-cols-10'}`}>
          {qs.map((x, k) => (
            <button key={x.id} type="button" aria-label={`Question ${k + 1}${answers[x.id] != null ? ', answered' : ''}${flags[x.id] ? ', marked' : ''}`} onClick={() => setI(k)}
              className={`h-2.5 rounded-sm border-0 p-0 ${k === i ? (timed ? 'bg-white' : 'bg-amber-500') : flags[x.id] ? 'bg-amber-400' : answers[x.id] != null ? 'bg-green-500' : timed ? 'bg-white/20' : 'bg-gray-200'}`} />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {q.module && paper.kind === 'final' && <span className={`${chip} bg-sky-100 text-sky-900`}>{q.moduleTitle}</span>}
        <h2 className="text-[19px] font-extrabold leading-snug m-0">{q.question}</h2>
        <div role="radiogroup" aria-label="Answers" className="space-y-2.5">
          {q.options.map((o, k) => (
            <button key={o} type="button" role="radio" aria-checked={answers[q.id] === k} onClick={() => pick(k)}
              className={`w-full flex items-start gap-3 text-left rounded-2xl px-3.5 py-3 text-[14.5px] ${answers[q.id] === k ? 'border-2 border-green-700 bg-green-50 font-bold' : 'border border-gray-200 bg-white'}`}>
              <span className={`w-7 h-7 shrink-0 rounded-full grid place-items-center text-[13px] font-extrabold ${answers[q.id] === k ? 'bg-green-700 text-white' : 'bg-gray-100 text-gray-600'}`}>{'ABCDE'[k]}</span>
              <span className="leading-snug pt-0.5">{o}</span>
            </button>
          ))}
        </div>
        {timed && <button type="button" className={btn.small} onClick={() => setFlags({ ...flags, [q.id]: !flags[q.id] })}>{flags[q.id] ? 'Marked to look at again' : 'Mark to look at again'}</button>}
      </div>
      {err && <Notice>{err}</Notice>}
      <div className="flex gap-2">
        <button type="button" className={btn.ghost} disabled={i === 0} onClick={() => setI(i - 1)}>‹ Back</button>
        {i < qs.length - 1
          ? <button type="button" className={`${btn.primary} flex-1`} onClick={() => setI(i + 1)}>Next question ›</button>
          : <button type="button" className={`${btn.primary} flex-1`} disabled={busy || answered < qs.length} onClick={submit}>{busy ? 'Checking…' : answered < qs.length ? `${qs.length - answered} not answered yet` : 'Hand in'}</button>}
      </div>
      <p className="text-[12.5px] text-gray-500 m-0">{timed ? `You can go back and change answers until you hand in. At 0:00 it is handed in by itself.` : 'Your answers are checked when you hand in.'} {onCancel && <button type="button" className="font-bold text-gray-600 underline" onClick={onCancel}>Leave for now</button>}</p>
    </section>
  );
}

function Result({ r, mod, course, role, go, onAgain }) {
  const final = r.kind === 'final';
  const titleOf = (k) => course.find((m) => m.key === k)?.title || k;
  const lessonTitle = (modKey, lessonKey) => course.find((m) => m.key === modKey)?.lessons.find((l) => l.key === lessonKey);
  const nextMod = !final && course[course.findIndex((m) => m.key === r.module) + 1];
  return (
    <section className="max-w-2xl space-y-4">
      <div className="rounded-2xl bg-[#0f1f18] text-white p-5 text-center space-y-1.5">
        <span className={`mx-auto w-14 h-14 rounded-full grid place-items-center ${r.passed ? 'bg-green-500' : 'bg-amber-400 text-amber-950'}`}><Icon name={r.passed ? 'check' : 'book'} size={28} /></span>
        <div className="text-[13px] font-bold text-green-200">{final ? 'Final exam' : `${mod?.title || ''} · test`}</div>
        <div className="text-[34px] font-extrabold tracking-tight">{r.score} of {r.total}</div>
        <div className="text-[14px] text-gray-200">{r.passed
          ? (final ? 'Passed. Well done!' : nextMod ? `Passed. ${nextMod.title} is open now.` : 'Passed. The final exam is open now.')
          : r.late ? 'Handed in after the time: not counted. Try again.'
          : `Not passed yet: you need ${Math.ceil((r.pass_pct / 100) * r.total)}. ${final ? 'Try again tomorrow, with new questions.' : `Next try at ${timeOf(Date.parse(r.next_try_at))}, with new questions.`}`}</div>
      </div>
      {final && r.by_module && (
        <section className={`${card} p-4`}>
          <h2 className="m-0 mb-1 text-[15px] font-extrabold">By module</h2>
          {course.map((m) => r.by_module[m.key] && (
            <div key={m.key} className="flex items-center gap-2 py-2 border-t border-gray-100 text-[13.5px]">
              <span className="flex-1 min-w-0">{m.title}</span><b>{r.by_module[m.key].right}/{r.by_module[m.key].total}</b>
            </div>
          ))}
        </section>
      )}
      {final && r.passed && <Notice kind="ok">Your manager signs you off next, after watching your work (Team shows them you passed). Then {OPENS[role] || 'your work opens'}.</Notice>}
      {(r.wrong || []).length > 0 && (
        <section className={`${card} p-4 space-y-3`}>
          <h2 className="m-0 text-[15px] font-extrabold">{r.wrong.length === 1 ? 'The one you missed' : `The ${r.wrong.length} you missed`}</h2>
          {r.wrong.map((w) => {
            const ls = lessonTitle(w.module, w.lesson);
            return (
              <div key={w.id} className="space-y-1.5 border-t border-gray-100 pt-3 first:border-0 first:pt-0">
                <p className="m-0 text-[14px] font-bold">{w.question}</p>
                {w.chosen != null && <p className="m-0 text-[13px] rounded-lg bg-red-50 text-red-900 px-2.5 py-1.5"><b>Your answer:</b> {w.options[w.chosen]}</p>}
                <p className="m-0 text-[13px] rounded-lg bg-green-50 text-green-900 px-2.5 py-1.5"><b>Right answer:</b> {w.options[w.answer]}</p>
                {w.why && <p className="m-0 text-[12.5px] text-gray-600">{w.why}</p>}
                {ls && <button type="button" className="text-[13px] font-bold text-green-700 text-left" onClick={() => go({ m: w.module, l: w.lesson })}>Read again: {ls.title} ›</button>}
              </div>
            );
          })}
          {final && <p className="m-0 text-[12.5px] text-gray-500">From: {[...new Set(r.wrong.map((w) => titleOf(w.module)))].join(', ')}.</p>}
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        {r.passed && nextMod && <button type="button" className={btn.primary} onClick={() => go({ m: nextMod.key })}>Start {nextMod.title}</button>}
        {r.passed && !final && !nextMod && <button type="button" className={btn.primary} onClick={() => go({ final: '1' })}>Go to the final exam</button>}
        {r.late && <button type="button" className={btn.primary} onClick={onAgain}>Start again</button>}
        <button type="button" className={btn.ghost} onClick={() => go({})}>Back to training</button>
      </div>
    </section>
  );
}

// ── The page ────────────────────────────────────────────────────────────────
export default function CrmTraining() {
  const { me, staff, refreshMe, path } = useCrm();
  const isManager = me.role === 'manager';
  const [params, setParams] = useSearchParams();
  const role = isManager ? (ROLES.includes(params.get('t')) ? params.get('t') : 'caller') : me.role;
  const course = useMemo(() => courseFor(role), [role]);
  const [reads, setReads] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [paper, setPaper] = useState(null);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    const [d, a] = await Promise.all([trainingDone(), quizAttempts()]);
    setReads(d); setAttempts(a);
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const go = useCallback((p) => {
    setResult(null); setPaper(null); setErr('');
    setParams({ ...(isManager && role !== 'caller' ? { t: role } : {}), ...p });
  }, [setParams, isManager, role]);

  const myReads = useMemo(() => (reads || []).filter((d) => d.staff_id === me.user_id).map((d) => d.module), [reads, me.user_id]);
  const mine = useMemo(() => attempts.filter((a) => a.staff_id === me.user_id), [attempts, me.user_id]);
  const prog = useMemo(() => courseProgress({ role, reads: myReads, attempts: isManager ? [] : mine, now }), [role, myReads, mine, isManager, now]);
  const mod = course.find((m) => m.key === params.get('m'));
  const lessonIdx = mod ? mod.lessons.findIndex((l) => l.key === params.get('l')) : -1;
  const testKey = params.get('test');
  const wantFinal = params.get('final') === '1';

  const begin = async (kind, key) => {
    setBusy(true); setErr('');
    try {
      const p = kind === 'final' ? await finalStart() : await quizStart(key);
      const titled = { ...p, questions: p.questions.map((q) => ({ ...q, moduleTitle: course.find((m) => m.key === q.module)?.title })) };
      setPaper(titled);
    } catch (x) {
      setErr(/next try at/.test(x.message) ? `Not yet: ${x.message.replace(/^.*next try/, 'next try')}, with new questions.`
        : /tomorrow/.test(x.message) ? 'You tried the final exam today. Try again tomorrow, with new questions.' : x.message);
    } finally { setBusy(false); }
  };
  const finished = async (r) => {
    setPaper(null); setResult(r);
    await load();
    if (r.kind === 'final' && r.passed) refreshMe?.();
  };

  if (!reads) return <Spinner />;
  const wrap = (child) => <div className="px-4 lg:px-7 py-5 space-y-4">{child}</div>;

  // A result, a paper, the final exam page, a lesson, a module
  if (result) return wrap(<Result r={result} mod={course.find((m) => m.key === result.module)} course={course} role={role} go={go} onAgain={() => { setResult(null); begin(result.kind, result.module); }} />);
  if (paper) return wrap(<Paper paper={paper} title={paper.kind === 'final' ? 'Final exam' : `${course.find((m) => m.key === paper.module)?.title} · test`} onDone={finished} onCancel={paper.kind === 'final' ? null : () => setPaper(null)} />);
  if (testKey && !isManager) {
    const m = course.find((x) => x.key === testKey);
    const st = prog.modules.find((x) => x.key === testKey);
    if (!m || !st) return wrap(<Notice>Unknown test.</Notice>);
    return wrap(
      <section className={`${card} p-5 max-w-2xl space-y-3`}>
        <button type="button" className="text-sm font-bold text-green-700" onClick={() => go({ m: m.key })}>‹ {m.title}</button>
        <h1 className="m-0 text-2xl font-extrabold">{m.title}: test</h1>
        <p className="m-0 text-[14.5px] text-gray-700">{TEST_SIZE} questions from this module, one answer each. Pass {Math.ceil(0.8 * TEST_SIZE)} of {TEST_SIZE}. Not passed: read the lessons it points to and try again after {RETRY_HOURS} hour, with new questions.</p>
        {st.state === 'locked' ? <Notice kind="warn">Pass the module before this one first.</Notice>
          : st.read < st.lessons ? <Notice kind="warn">Read all {st.lessons} lessons first ({st.read} done).</Notice>
          : <button type="button" className={btn.primary} disabled={busy || !!st.nextTry} onClick={() => begin('module', m.key)}>{busy ? 'Starting…' : st.nextTry ? `Next try at ${timeOf(st.nextTry)}` : st.open ? 'Continue the test' : st.passed ? 'Take it again (practice)' : 'Start the test'}</button>}
        {err && <Notice>{err}</Notice>}
      </section>,
    );
  }
  if (wantFinal && !isManager) {
    const f = prog.final;
    return wrap(
      <section className="rounded-2xl bg-[#0f1f18] text-white p-5 max-w-2xl space-y-3">
        <button type="button" className="text-sm font-bold text-green-200" onClick={() => go({})}>‹ Training</button>
        <h1 className="m-0 text-2xl font-extrabold">Final exam</h1>
        <p className="m-0 text-[14.5px] text-gray-200">{FINAL_SIZE} questions, 5 from each module, all mixed. {FINAL_MINUTES} minutes. Pass 20 of {FINAL_SIZE}. Not passed: try again the next day, with new questions. Once you start, the clock runs.</p>
        {!f.unlocked ? <p className="m-0 font-bold text-green-200">Opens when all 5 module tests are passed ({prog.passedCount} of 5 so far).</p>
          : f.passed ? <p className="m-0 font-bold text-green-200">You passed it{f.best ? ` (${f.best.score}/${f.best.total})` : ''}.</p>
          : <button type="button" className={`${btn.primary} bg-green-500 text-green-950`} disabled={busy || !!f.nextTry} onClick={() => begin('final')}>{busy ? 'Starting…' : f.nextTry ? 'Try again tomorrow' : f.open ? 'Continue the exam' : 'Start the final exam'}</button>}
        {err && <Notice>{err}</Notice>}
      </section>,
    );
  }
  if (mod && lessonIdx >= 0) {
    return wrap(<LessonView mod={mod} index={lessonIdx} role={role} isRead={myReads.includes(mod.lessons[lessonIdx].key)} canMark={!isManager}
      onRead={async (k) => { await markModuleDone(me.user_id, k); await load(); }} go={go} />);
  }
  if (mod) {
    const st = prog.modules.find((x) => x.key === mod.key);
    const firstUnread = mod.lessons.find((l) => !myReads.includes(l.key)) || mod.lessons[0];
    return wrap(
      <section className="max-w-3xl space-y-4">
        <button type="button" className="text-sm font-bold text-green-700" onClick={() => go({})}>‹ Training</button>
        <header>
          <h1 className="m-0 text-2xl font-extrabold">{mod.title}</h1>
          <p className="m-0 text-[13.5px] text-gray-600">{mod.lessons.length} lessons · about {mod.minutes} minutes{isManager ? '' : ` · ${st.read} of ${st.lessons} read`}</p>
        </header>
        <ol className={`${card} p-0 m-0 list-none overflow-hidden`}>
          {mod.lessons.map((l, k) => {
            const read = myReads.includes(l.key);
            return (
              <li key={l.key} className="border-t border-gray-100 first:border-0">
                <button type="button" onClick={() => go({ m: mod.key, l: l.key })} className="w-full flex items-center gap-3 px-4 py-3 text-left bg-transparent">
                  <span className={`w-8 h-8 rounded-full grid place-items-center text-[12.5px] font-extrabold ${read ? 'bg-green-700 text-white' : 'bg-gray-100 text-gray-700'}`}>{read ? <Icon name="check" size={15} /> : k + 1}</span>
                  <span className="flex-1 min-w-0"><span className="block font-bold text-[14.5px]">{l.title}</span><span className="block text-[12.5px] text-gray-500">About {l.minutes} min</span></span>
                  <Icon name="back" size={16} className="rotate-180 text-gray-400" />
                </button>
              </li>
            );
          })}
        </ol>
        {!isManager && (
          <div className={`${card} p-4 flex flex-wrap items-center gap-3`}>
            <div className="flex-1 min-w-[220px]">
              <h2 className="m-0 font-extrabold">The test: {TEST_SIZE} questions</h2>
              <p className="m-0 text-[13px] text-gray-600">{st.passed ? `Passed ${st.best?.score}/${st.best?.total}.` : st.state === 'locked' ? 'Opens after the module before it.' : st.read < st.lessons ? `Read all lessons first (${st.read} of ${st.lessons}).` : st.nextTry ? `Not passed yet (${st.best?.score}/${st.best?.total}). Next try at ${timeOf(st.nextTry)}.` : 'Ready when you are.'}</p>
            </div>
            {st.read < st.lessons && st.state !== 'locked'
              ? <button type="button" className={btn.primary} onClick={() => go({ m: mod.key, l: firstUnread.key })}>Continue reading</button>
              : <button type="button" className={btn.primary} disabled={st.state === 'locked'} onClick={() => go({ test: mod.key })}>{st.passed ? 'See the test' : 'Go to the test'}</button>}
          </div>
        )}
      </section>,
    );
  }

  // The overview
  const stateChip = (st) => (st.state === 'passed' ? <span className={`${chip} bg-green-100 text-green-800`}>Passed {st.best?.score}/{st.best?.total}</span>
    : st.state === 'locked' ? <span className={`${chip} bg-gray-100 text-gray-600`}>Locked</span>
    : st.state === 'wait' ? <span className={`${chip} bg-amber-100 text-amber-900`}>Next try {timeOf(st.nextTry)}</span>
    : st.state === 'test' ? <span className={`${chip} bg-blue-100 text-blue-800`}>Test ready</span>
    : <span className={`${chip} bg-amber-100 text-amber-900`}>Reading {st.read}/{st.lessons}</span>);
  return wrap(
    <>
      <header>
        <h1 className="text-2xl font-extrabold m-0">Training{isManager ? ` · ${TRACK_LABEL[role]}` : ''}</h1>
        <p className="text-sm m-0 mb-1 max-w-3xl"><Link to={path('guide')} className="font-bold">New to PocketLink? Read the PocketLink Guide first ›</Link></p>
        <p className="text-sm text-gray-600 m-0 max-w-3xl">{TRACK_LABEL[role]} · 5 modules. Each ends with a {TEST_SIZE}-question test; pass {Math.ceil(0.8 * TEST_SIZE)} of {TEST_SIZE} to open the next. Pass all 5 and the {FINAL_SIZE}-question final exam opens. {isManager ? 'You can read every role’s modules; tests are for the team.' : `After it, your manager signs you off and ${OPENS[role] || 'your work opens'}.`}</p>
      </header>
      {isManager && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Which role">
          {ROLES.map((r) => (
            <button key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setParams(r === 'caller' ? {} : { t: r })}
              className={`h-10 px-4 rounded-full border text-[13.5px] font-bold ${role === r ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-700'}`}>{TRACK_LABEL[r]}</button>
          ))}
        </div>
      )}
      {!isManager && (me.signed_off_at ? <Notice kind="ok"><b>You are signed off.</b> Read the lessons again whenever you like.</Notice>
        : (me.qualified_at || prog.final.passed) ? <Notice kind="ok"><b>You passed.</b> Your manager signs you off after watching your work.</Notice>
        : me.must_train ? <Notice kind="warn"><b>Finish the training to start.</b> Read each module, pass its test, then the final exam.</Notice> : null)}
      {!isManager && (
        <section aria-label="Your progress" className={`${card} p-4 flex flex-wrap gap-3`}>
          {prog.modules.map((st, k) => (
            <div key={st.key} className="flex items-center gap-2 flex-[1_1_140px] min-w-0">
              <span className={`w-8 h-8 shrink-0 rounded-full grid place-items-center text-[13px] font-extrabold ${st.passed ? 'bg-green-600 text-white' : st.state === 'locked' ? 'bg-gray-100 text-gray-400' : 'bg-amber-100 text-amber-900 border-2 border-amber-500'}`}>{st.passed ? <Icon name="check" size={15} /> : k + 1}</span>
              <span className="min-w-0"><b className="block text-[13px]">Module {k + 1}</b><span className="block text-[12px] text-gray-600">{st.passed ? `${st.best?.score}/${st.best?.total}` : st.state === 'locked' ? 'locked' : st.state === 'reading' ? 'reading' : 'test'}</span></span>
            </div>
          ))}
          <div className="flex items-center gap-2 flex-[1_1_140px] min-w-0">
            <span className={`w-8 h-8 shrink-0 rounded-full grid place-items-center text-[13px] font-extrabold ${prog.final.passed ? 'bg-green-600 text-white' : prog.final.unlocked ? 'bg-amber-100 text-amber-900 border-2 border-amber-500' : 'bg-gray-100 text-gray-400'}`}>F</span>
            <span><b className="block text-[13px]">Final exam</b><span className="block text-[12px] text-gray-600">{prog.final.passed ? `${prog.final.best?.score}/${prog.final.best?.total}` : prog.final.unlocked ? 'open' : 'locked'}</span></span>
          </div>
        </section>
      )}
      <div className="space-y-3 max-w-5xl">
        {course.map((m, k) => {
          const st = prog.modules[k];
          const locked = !isManager && st.state === 'locked';
          return (
            <section key={m.key} className={`${card} p-4 flex flex-wrap items-center gap-4 ${locked ? 'opacity-75' : ''} ${!isManager && ['reading', 'test', 'wait'].includes(st.state) ? 'border-amber-400 ring-2 ring-amber-100' : ''}`}>
              <span className={`w-10 h-10 shrink-0 rounded-xl grid place-items-center font-extrabold ${st.passed ? 'bg-green-100 text-green-800' : locked ? 'bg-gray-100 text-gray-400' : 'bg-amber-100 text-amber-900'}`}>{k + 1}</span>
              <div className="flex-[1_1_320px] min-w-0">
                <div className="flex flex-wrap items-center gap-2"><h2 className="m-0 text-[17px] font-extrabold">{m.title}</h2>{!isManager && stateChip(st)}</div>
                <p className="m-0 text-[12.5px] text-gray-500">{m.lessons.length} lessons · about {m.minutes} minutes</p>
                <p className="m-0 mt-1.5 text-[13px] text-gray-700">{m.learn.join(' · ')}</p>
              </div>
              <button type="button" className={st.passed || isManager ? btn.ghost : btn.primary} disabled={locked} onClick={() => go({ m: m.key })}>
                {isManager ? 'Read' : st.passed ? 'Read again' : locked ? `Opens after module ${k}` : st.read ? 'Continue' : 'Start'}
              </button>
            </section>
          );
        })}
      </div>
      {!isManager && (
        <section className="rounded-2xl bg-[#0f1f18] text-white p-4 flex flex-wrap items-center gap-3 max-w-5xl">
          <div className="flex-[1_1_320px] min-w-0">
            <h2 className="m-0 text-[18px] font-extrabold">Final exam</h2>
            <p className="m-0 text-[13.5px] text-gray-300">{FINAL_SIZE} questions, 5 from each module, mixed · {FINAL_MINUTES} minutes · pass 20 of {FINAL_SIZE}.</p>
          </div>
          <button type="button" className={`${btn.primary} bg-green-500 text-green-950`} disabled={!prog.final.unlocked} onClick={() => go({ final: '1' })}>{prog.final.passed ? 'Passed' : prog.final.unlocked ? 'Open the final exam' : 'Opens after all 5 tests'}</button>
        </section>
      )}
      {isManager && <TeamProgress staff={staff} reads={reads} attempts={attempts} me={me} path={path} />}
    </>,
  );
}

function TeamProgress({ staff, reads, attempts, me, path }) {
  const rows = staff.filter((s) => s.active && !s.deleted_at && s.user_id !== me.user_id && ROLES.includes(s.role));
  return (
    <section className={`${card} overflow-hidden max-w-5xl`}>
      <h2 className="px-4 pt-3 pb-2 font-extrabold m-0">The team</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[620px]">
          <thead><tr className="text-left text-[12px] uppercase tracking-wide text-gray-500">
            <th className="px-4 py-2 font-bold">Person</th><th className="px-2 py-2 font-bold">Guide</th><th className="px-2 py-2 font-bold">Module tests</th><th className="px-2 py-2 font-bold">Final exam</th><th className="px-4 py-2 font-bold">Status</th>
          </tr></thead>
          <tbody>
            {rows.map((s) => {
              const p = courseProgress({ role: s.role, reads: reads.filter((d) => d.staff_id === s.user_id).map((d) => d.module), attempts: attempts.filter((a) => a.staff_id === s.user_id) });
              return (
                <tr key={s.user_id} className="border-t border-gray-100">
                  <td className="px-4 py-3"><Link to={path(`team/${s.user_id}`)} className="flex items-center gap-2.5 no-underline text-gray-900"><span aria-hidden="true" className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-[11px] font-extrabold">{initials(s.name)}</span><span><span className="block font-bold">{s.name}</span><span className="block text-[12px] text-gray-500">{TRACK_LABEL[s.role]}</span></span></Link></td>
                  <td className="px-2 py-3">{guideProgress(reads.filter((d) => d.staff_id === s.user_id).map((d) => d.module)).read} of {GUIDE_LESSONS.length}</td>
                  <td className="px-2 py-3">{p.passedCount} of 5 passed{p.modules.find((m) => !m.passed && m.tries) ? ` · ${p.modules.find((m) => !m.passed && m.tries).tries} tries on ${p.modules.find((m) => !m.passed && m.tries).title}` : ''}</td>
                  <td className="px-2 py-3">{p.final.best ? `${p.final.best.score}/${p.final.best.total}${p.final.tries > 1 ? ` (${p.final.tries} tries)` : ''}` : '—'}</td>
                  <td className="px-4 py-3">{s.signed_off_at ? <span className={`${chip} bg-green-100 text-green-800`}>Signed off</span>
                    : s.qualified_at ? <span className={`${chip} bg-blue-100 text-blue-800`}>Passed · to sign off</span>
                    : s.must_train ? <span className={`${chip} bg-amber-100 text-amber-900`}>Training</span>
                      : <span className={`${chip} bg-gray-100 text-gray-700`}>Not required</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-[12px] text-gray-500 border-t border-gray-100 m-0">New people must pass before their work opens. Change who must train, and sign people off, on their page in Team.</p>
    </section>
  );
}
