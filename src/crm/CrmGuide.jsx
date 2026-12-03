// PocketLink Guide: a class on PocketLink itself, read like a teacher talking
// (guideContent.js). Overview → chapter → lesson; each lesson read is saved
// (sales_training, g_... keys), so a manager sees who has read the guide.
// Separate from Training, which teaches the job and has the tests.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCrm } from './crmContext.js';
import { trainingDone, markModuleDone } from './crmService.js';
import { GUIDE, GUIDE_LESSONS, GUIDE_MINUTES, guideProgress } from './guideContent.js';
import SHOTS from './trainingShots.json';
import { Icon, Spinner } from './ui.jsx';
import { btn, card } from './crmStyles.js';

const hours = (m) => (m >= 90 ? `about ${Math.round(m / 30) / 2} hours` : `about ${m} minutes`);

function Check({ c }) {
  const [pick, setPick] = useState(null);
  if (!c) return null;
  const right = pick === c.answer;
  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4 space-y-2" aria-label="Quick question">
      <h3 className="m-0 font-extrabold text-blue-950">Quick question</h3>
      <p className="m-0 font-bold text-[15px]">{c.q}</p>
      <div className="space-y-1.5">
        {c.options.map((o, i) => (
          <button key={o} type="button" onClick={() => setPick(i)} aria-pressed={pick === i}
            className={`w-full text-left rounded-xl border-2 px-3 py-2.5 text-[14.5px] bg-white ${pick === i ? (right ? 'border-green-700' : 'border-red-500') : 'border-gray-200'}`}>{o}</button>
        ))}
      </div>
      {pick != null && <p role="status" className={`m-0 text-[14px] font-bold ${right ? 'text-green-800' : 'text-red-700'}`}>{right ? 'Right! ' : 'Not quite. '}<span className="font-normal text-gray-800">{c.why}</span></p>}
    </section>
  );
}

function Section({ s }) {
  if (s.say) {
    return (
      <blockquote className="m-0 rounded-2xl bg-[#0f1f18] text-white px-5 py-4">
        <p className="m-0 text-[12px] font-bold uppercase tracking-wide text-green-300">In simple words</p>
        <p className="m-0 mt-1 text-[17px] leading-relaxed font-bold">{s.say}</p>
      </blockquote>
    );
  }
  if (s.story) {
    return (
      <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <p className="m-0 flex items-center gap-2 font-extrabold text-amber-950"><Icon name="book" size={17} />A story: {s.story.title}</p>
        <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-amber-950">{s.story.text}</p>
      </aside>
    );
  }
  if (s.try) {
    return (
      <aside className="rounded-2xl border-2 border-dashed border-green-600 bg-green-50 p-4">
        <p className="m-0 flex items-center gap-2 font-extrabold text-green-900"><Icon name="phone" size={17} />Try it now</p>
        <p className="m-0 mt-1 text-[15px] leading-relaxed text-green-950">{s.try}</p>
      </aside>
    );
  }
  if (s.note) {
    return (
      <aside className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
        <p className="m-0 flex items-center gap-2 font-extrabold text-gray-900"><Icon name="shield" size={17} />Teacher’s note</p>
        <p className="m-0 mt-1 text-[15px] leading-relaxed text-gray-800">{s.note}</p>
      </aside>
    );
  }
  if (s.flow) {
    return (
      <section className="space-y-2">
        {s.flow.h && <h3 className="m-0 font-extrabold">{s.flow.h}</h3>}
        <ol className="m-0 p-0 list-none flex flex-col md:flex-row md:flex-wrap gap-2 md:items-stretch">
          {s.flow.steps.map((t, i) => (
            <li key={t} className="flex md:flex-col items-center gap-2 md:flex-1 md:min-w-[130px]">
              <span className="flex-1 md:w-full h-full flex items-center gap-2.5 rounded-xl bg-white border border-gray-200 px-3 py-2.5 text-[14px] leading-snug">
                <span className="w-6 h-6 shrink-0 rounded-full bg-green-700 text-white text-[12px] font-extrabold grid place-items-center">{i + 1}</span>{t}
              </span>
              {i < s.flow.steps.length - 1 && <span aria-hidden="true" className="text-gray-400 md:hidden">↓</span>}
            </li>
          ))}
        </ol>
      </section>
    );
  }
  if (s.compare) {
    return (
      <section className="space-y-2">
        {s.compare.h && <h3 className="m-0 font-extrabold">{s.compare.h}</h3>}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4">
            <p className="m-0 font-extrabold text-red-900">Before</p>
            <ul className="m-0 mt-1.5 p-0 list-none space-y-1.5 text-[14.5px] text-red-950">{s.compare.before.map((x) => <li key={x} className="flex gap-2"><Icon name="x" size={16} className="mt-0.5 shrink-0" />{x}</li>)}</ul>
          </div>
          <div className="rounded-2xl bg-green-50 border border-green-200 p-4">
            <p className="m-0 font-extrabold text-green-900">With PocketLink</p>
            <ul className="m-0 mt-1.5 p-0 list-none space-y-1.5 text-[14.5px] text-green-950">{s.compare.after.map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{x}</li>)}</ul>
          </div>
        </div>
      </section>
    );
  }
  if (s.qa) {
    return (
      <section className="space-y-2">
        {s.qa.h && <h3 className="m-0 font-extrabold">{s.qa.h}</h3>}
        <dl className={`${card} m-0 overflow-hidden`}>
          {s.qa.items.map(([q, a]) => (
            <div key={q} className="px-4 py-3 border-t border-gray-100 first:border-0 sm:grid sm:grid-cols-[200px_1fr] sm:gap-4">
              <dt className="font-extrabold text-[14.5px]">{q}</dt>
              <dd className="m-0 text-[14.5px] leading-relaxed text-gray-800">{a}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }
  if (s.shot) {
    const sh = SHOTS[s.shot];
    if (!sh) return null;
    return (
      <figure className="m-0 space-y-2">
        {s.h && <h3 className="m-0 font-extrabold">{s.h}</h3>}
        <img src={`/crm-training/${s.shot}.webp`} alt={s.caption || s.h || ''} width={sh.w} height={sh.h} loading="lazy" className="block w-full max-w-[320px] h-auto rounded-2xl border border-gray-200 shadow-sm" />
        {s.caption && <figcaption className="text-[14px] text-gray-600">{s.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <section className="space-y-1.5">
      {s.h && <h3 className="m-0 font-extrabold text-[16px]">{s.h}</h3>}
      {s.p && <p className="m-0 text-[15.5px] leading-relaxed text-gray-800">{s.p}</p>}
      {s.list && <ul className="m-0 list-disc pl-5 space-y-1 text-[15px] leading-relaxed text-gray-800">{s.list.map((x) => <li key={x}>{x}</li>)}</ul>}
      {s.how && (
        <ol className="m-0 p-0 list-none space-y-2">
          {s.how.map((x, k) => (
            <li key={x} className="flex gap-2.5 text-[15px] leading-relaxed text-gray-800">
              <span aria-hidden="true" className="w-6 h-6 shrink-0 rounded-full bg-green-700 text-white text-[12px] font-extrabold grid place-items-center">{k + 1}</span>{x}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function CrmGuide() {
  const { me, path } = useCrm();
  const [params, setParams] = useSearchParams();
  const [reads, setReads] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const d = await trainingDone();
    setReads(d.filter((x) => x.staff_id === me.user_id && x.module.startsWith('g_')).map((x) => x.module));
  }, [me.user_id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const prog = useMemo(() => guideProgress(reads || []), [reads]);
  const go = (p) => { setParams(p); window.scrollTo?.(0, 0); };

  if (!reads) return <Spinner />;
  const lesson = GUIDE_LESSONS.find((l) => l.key === params.get('l'));
  const chapter = GUIDE.find((c) => c.key === (lesson?.chapter || params.get('c')));

  // A lesson
  if (lesson) {
    const idx = GUIDE_LESSONS.findIndex((l) => l.key === lesson.key);
    const prev = GUIDE_LESSONS[idx - 1];
    const next = GUIDE_LESSONS[idx + 1];
    const isRead = reads.includes(lesson.key);
    const finish = async () => {
      setBusy(true);
      try {
        if (!isRead) { await markModuleDone(me.user_id, lesson.key); await load(); }
        go(next ? { l: next.key } : {});
      } finally { setBusy(false); }
    };
    return (
      <div className="px-4 lg:px-7 py-5">
        <article className="max-w-3xl space-y-5">
          <div className="space-y-2">
            <div className="text-[13px] text-gray-600 flex flex-wrap gap-1"><button type="button" className="font-bold text-green-700" onClick={() => go({})}>Guide</button><span>›</span><button type="button" className="font-bold text-green-700" onClick={() => go({ c: chapter.key })}>{lesson.chapterNo}. {chapter.title}</button></div>
            <div className="flex gap-1" role="img" aria-label={`Lesson ${idx + 1} of ${GUIDE_LESSONS.length} in the guide`}>
              {GUIDE.map((c) => <span key={c.key} className={`flex-1 h-1.5 rounded-full ${c.key === chapter.key ? 'bg-amber-500' : prog.chapters.find((x) => x.key === c.key).done ? 'bg-green-600' : 'bg-gray-200'}`} />)}
            </div>
            <p className="m-0 text-[12.5px] text-gray-500">Chapter {lesson.chapterNo} of {GUIDE.length} · lesson {lesson.lessonNo} of {chapter.lessons.length} · about {lesson.minutes} minutes{isRead ? ' · read' : ''}</p>
          </div>
          <header className="flex items-start gap-3">
            <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-full bg-[#0f1f18] text-green-300 grid place-items-center"><Icon name="guide" size={22} /></span>
            <h1 className="m-0 text-[26px] leading-tight font-extrabold">{lesson.title}</h1>
          </header>
          <div className={`${card} p-5 space-y-5`}>
            {lesson.sections.map((s, i) => <Section key={i} s={s} />)}
          </div>
          {lesson.recap?.length > 0 && (
            <section className="rounded-2xl bg-green-50 border border-green-200 p-4">
              <h3 className="m-0 font-extrabold text-green-900">Remember</h3>
              <ul className="m-0 mt-1 p-0 list-none space-y-1 text-[14.5px] text-green-900">{lesson.recap.map((x) => <li key={x} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0" />{x}</li>)}</ul>
            </section>
          )}
          <Check key={lesson.key} c={lesson.check} />
          <div className="flex gap-2 sticky bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] lg:bottom-4">
            {prev && <button type="button" className={btn.ghost} onClick={() => go({ l: prev.key })}>‹ Back</button>}
            <button type="button" className={`${btn.primary} flex-1`} disabled={busy} onClick={finish}>
              {busy ? 'Saving…' : next ? (next.chapter !== lesson.chapter ? `Next chapter: ${next.chapterTitle} ›` : 'Next lesson ›') : 'Finish the guide'}
            </button>
          </div>
        </article>
      </div>
    );
  }

  // A chapter
  if (chapter) {
    const ci = GUIDE.indexOf(chapter);
    const st = prog.chapters[ci];
    const firstUnread = chapter.lessons.find((l) => !reads.includes(l.key)) || chapter.lessons[0];
    return (
      <div className="px-4 lg:px-7 py-5">
        <section className="max-w-3xl space-y-4">
          <button type="button" className="text-sm font-bold text-green-700" onClick={() => go({})}>‹ Guide</button>
          <header>
            <p className="m-0 text-[13px] font-bold text-green-700">Chapter {ci + 1} of {GUIDE.length}</p>
            <h1 className="m-0 text-[26px] font-extrabold">{chapter.title}</h1>
            <p className="m-0 text-[15px] text-gray-600">{chapter.blurb}</p>
          </header>
          <ol className={`${card} m-0 p-0 list-none overflow-hidden`}>
            {chapter.lessons.map((l, k) => {
              const read = reads.includes(l.key);
              return (
                <li key={l.key} className="border-t border-gray-100 first:border-0">
                  <button type="button" onClick={() => go({ l: l.key })} className="w-full flex items-center gap-3 px-4 py-3.5 text-left bg-transparent">
                    <span className={`w-8 h-8 rounded-full grid place-items-center text-[12.5px] font-extrabold ${read ? 'bg-green-700 text-white' : 'bg-gray-100 text-gray-700'}`}>{read ? <Icon name="check" size={15} /> : k + 1}</span>
                    <span className="flex-1 min-w-0"><span className="block font-bold text-[15px]">{l.title}</span><span className="block text-[12.5px] text-gray-500">About {l.minutes} minutes{read ? ' · read' : ''}</span></span>
                    <Icon name="back" size={16} className="rotate-180 text-gray-400" />
                  </button>
                </li>
              );
            })}
          </ol>
          <button type="button" className={btn.primary} onClick={() => go({ l: firstUnread.key })}>{st.done ? 'Read it again' : st.read ? 'Continue' : 'Start the chapter'}</button>
        </section>
      </div>
    );
  }

  // The overview
  return (
    <div className="px-4 lg:px-7 py-5 space-y-4">
      <section className="rounded-2xl bg-[#0f1f18] text-white p-5 lg:p-6 max-w-5xl flex flex-wrap items-center gap-5" style={{ backgroundImage: 'radial-gradient(circle at 88% 0%, rgba(16,185,129,0.3), transparent 50%)' }}>
        <span aria-hidden="true" className="w-14 h-14 rounded-2xl bg-white/10 grid place-items-center text-green-300"><Icon name="guide" size={28} /></span>
        <div className="flex-[1_1_300px] min-w-0">
          <h1 className="m-0 text-[26px] font-extrabold">PocketLink Guide</h1>
          <p className="m-0 mt-1 text-[14.5px] text-gray-200 max-w-xl">A class on PocketLink, from the first idea to every tool: what it is, why shops need it, and how each part works. {GUIDE.length} chapters, {GUIDE_LESSONS.length} short lessons, {hours(GUIDE_MINUTES)}.</p>
          <div className="mt-3 flex items-center gap-3">
            <div role="img" aria-label={`${prog.read} of ${prog.total} lessons read`} className="flex-1 max-w-[260px] h-2 rounded-full bg-white/15 overflow-hidden"><div className="h-full bg-green-400" style={{ width: `${prog.pct}%` }} /></div>
            <span className="text-[13px] text-green-200 font-bold">{prog.read} of {prog.total} read</span>
          </div>
        </div>
        {prog.next
          ? <button type="button" className={`${btn.primary} bg-green-500 text-green-950`} onClick={() => go({ l: prog.next.key })}>{prog.read ? `Continue: ${prog.next.title}` : 'Start the first lesson'}</button>
          : <span className="font-bold text-green-200">You finished the guide. Well done!</span>}
      </section>
      <p className="m-0 max-w-5xl text-[13.5px] text-gray-600">Read it in order, one or two lessons at a time. This is different from <Link to={path('training')} className="font-bold">Training</Link>, which teaches your job and has the tests.</p>
      <div className="grid md:grid-cols-2 gap-3 max-w-5xl">
        {GUIDE.map((c, i) => {
          const st = prog.chapters[i];
          const mins = c.lessons.reduce((a, l) => a + l.minutes, 0);
          return (
            <button key={c.key} type="button" onClick={() => go({ c: c.key })} className={`${card} p-4 text-left flex items-start gap-3 hover:border-green-300`}>
              <span className={`w-10 h-10 shrink-0 rounded-xl grid place-items-center font-extrabold ${st.done ? 'bg-green-700 text-white' : st.read ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-700'}`}>{st.done ? <Icon name="check" size={18} /> : i + 1}</span>
              <span className="flex-1 min-w-0">
                <span className="block font-extrabold text-[16px]">{c.title}</span>
                <span className="block text-[13.5px] text-gray-600 mt-0.5">{c.blurb}</span>
                <span className="block text-[12.5px] text-gray-500 mt-1">{c.lessons.length} {c.lessons.length === 1 ? 'lesson' : 'lessons'} · about {mins} min{st.read ? ` · ${st.read} of ${st.total} read` : ''}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
