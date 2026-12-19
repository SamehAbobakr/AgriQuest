import { useState } from 'react';

// «مختبر اكتشاف المسار التعليمي» (lab_type = 'pathfinder'):
// 8 مواقف عملية، لكل اختيار درجات على الأقسام الأربعة، وفي النهاية نسبة التوافق مع كل قسم + القسم الأنسب.
// لا توجد إجابة صحيحة أو خاطئة. المحتوى كله (الأقسام والمواقف والدرجات) يأتي من tasks.lab_config،
// والحساب هنا في المتصفح لأنه مجرد اختبار ميول. التحقق في submit_lab (058) = كل المواقف مُجابة باختيار صالح.
// حالة اللاب (يملكها Room): { phase: 'welcome' | 'quiz' | 'results', idx, answers: [رقم الخيار أو null] }.
// الألوان من ملف اللاب الأصلي (أزرق ملكي/سماوي على كحلي)، وكلها داخل .pf في styles.css.

// نفس حساب الملف الأصلي: نسبة القسم = مجموع درجاته ÷ أعلى مجموع ممكن له، والترتيب بالنسبة ثم بالدرجة الخام.
export function scoreAnswers(cfg, answers) {
  const depts = cfg?.departments || [];
  const qs = cfg?.questions || [];
  const raw = Object.fromEntries(depts.map((d) => [d.id, 0]));
  const max = Object.fromEntries(depts.map((d) => [d.id, 0]));
  qs.forEach((q, qi) => {
    const qMax = {};
    (q.options || []).forEach((o) => Object.entries(o.scores || {}).forEach(([k, v]) => { if (v > (qMax[k] || 0)) qMax[k] = v; }));
    Object.entries(qMax).forEach(([k, v]) => { if (k in max) max[k] += v; });
    const pick = answers?.[qi];
    const chosen = Number.isInteger(pick) ? q.options?.[pick] : null;
    if (chosen) Object.entries(chosen.scores || {}).forEach(([k, v]) => { if (k in raw) raw[k] += v; });
  });
  return depts
    .map((d) => ({ ...d, raw: raw[d.id], percent: Math.min(100, Math.round((raw[d.id] / (max[d.id] || 1)) * 100)) }))
    .sort((a, b) => b.percent - a.percent || b.raw - a.raw);
}

function Welcome({ cfg, total, done, onStart }) {
  const depts = cfg.departments || [];
  return (
    <section className="pf-card pf-welcome pf-in">
      <h4 className="pf-h2">أي قسم في الهندسة الزراعية يناسبك أكثر؟</h4>
      <p className="pf-lead">
        أجب على <b>{total} مواقف عملية</b> لتحليل ميولك الهندسية وتحديد نسبة توافقك مع الأقسام الأربعة بدقة. لا توجد إجابة صحيحة أو خاطئة.
      </p>
      <ul className="pf-depts">
        {depts.map((d) => (
          <li key={d.id}>{d.name}</li>
        ))}
      </ul>
      {done && <p className="pf-note" role="status">أنجزت هذه المهمة من قبل. يمكنك إعادة الاختبار متى شئت لتجربته من جديد.</p>}
      <button type="button" className="pf-btn pf-btn-lg" onClick={onStart}>
        {done ? 'أعد الاختبار' : 'ابدأ الاختبار'}
      </button>
    </section>
  );
}

function Question({ q, idx, total, answers, onPick, onPrev, onNext }) {
  const chosen = answers[idx];
  const last = idx === total - 1;
  return (
    <section className="pf-card pf-in">
      <div className="pf-meta"><span className="pf-tag">موقف عملي {idx + 1} من {total}</span></div>
      <div className="pf-q">
        <span className="pf-q-bar" aria-hidden />
        <h4 className="pf-q-text" id={`pf-q-${idx}`}>{q.text}</h4>
      </div>
      <div className="pf-opts" role="radiogroup" aria-labelledby={`pf-q-${idx}`}>
        {q.options.map((o, i) => {
          const on = chosen === i;
          return (
            <button type="button" role="radio" aria-checked={on} key={o.label + i} className={`pf-opt${on ? ' on' : ''}`} onClick={() => onPick(i)}>
              <span className="pf-opt-l" aria-hidden>{o.label}</span>
              <span className="pf-opt-t">{o.text}</span>
              <span className="pf-opt-r" aria-hidden />
            </button>
          );
        })}
      </div>
      <div className="pf-nav">
        <button type="button" className="pf-btn pf-btn-ghost" onClick={onPrev} disabled={idx === 0}>السابق</button>
        <span className="pf-nav-hint">اختر إجابة ثم اضغط التالي</span>
        <button type="button" className="pf-btn" onClick={onNext} disabled={chosen == null}>
          {last ? 'عرض النتيجة' : 'التالي'}
        </button>
      </div>
    </section>
  );
}

function Results({ cfg, ranked, answers, done, onReset }) {
  const [review, setReview] = useState(false);
  const top = ranked[0];
  if (!top) return null;
  return (
    <section className="pf-results pf-in">
      <div className="pf-top">
        <div className="pf-top-row">
          <div className="pf-top-id">
            <div>
              <span className="pf-tag pf-tag-sm">التخصص الأنسب لك</span>
              <h4 className="pf-top-name">{top.name}</h4>
            </div>
          </div>
          <div className="pf-pct"><span>نسبة التوافق</span><b><bdi>{top.percent}%</bdi></b></div>
        </div>
        <p className="pf-top-desc">{top.desc}</p>
        <div className="pf-why"><b>لماذا يناسبك؟ </b>{top.why}</div>
      </div>

      <div className="pf-card">
        <div className="pf-sec-h"><span className="pf-sec-bar" aria-hidden /><h4>نسبة توافقك مع الأقسام الأربعة</h4></div>
        <ul className="pf-bars">
          {ranked.map((d, i) => (
            <li key={d.id}>
              <div className="pf-bar-top">
                <span className="pf-bar-name"><span className={i === 0 ? 'top' : ''}>{d.name}</span>{i === 0 && <em>الأعلى</em>}</span>
                <b className={i === 0 ? 'top' : ''}><bdi>{d.percent}%</bdi></b>
              </div>
              <div className="pf-track" role="progressbar" aria-label={d.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.percent}>
                <i className={i === 0 ? 'top' : ''} style={{ '--w': `${d.percent}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {!done && <p className="pf-note" role="status">لتسجيل المهمة اضغط «سجّل النتيجة وأكمل المهمة» أسفل المختبر.</p>}

      <div className="pf-actions">
        <button type="button" className="pf-btn" onClick={onReset}>إعادة الاختبار</button>
        <button type="button" className="pf-btn pf-btn-alt" aria-expanded={review} onClick={() => setReview((v) => !v)}>{review ? 'إخفاء إجاباتي' : 'مراجعة إجاباتي'}</button>
      </div>

      {review && (
        <ol className="pf-review" aria-label="مراجعة إجاباتك">
          {cfg.questions.map((q, i) => {
            const o = q.options[answers[i]];
            return (
              <li key={i}>
                <div className="pf-rv-q"><b>{i + 1}.</b> {q.text}</div>
                {o && <div className="pf-rv-a"><span className="pf-rv-l">{o.label}</span><span>{o.text}</span></div>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function PathFinderLab({ cfg, val, set }) {
  const qs = cfg?.questions || [];
  const total = qs.length;
  const phase = val.phase || 'welcome';
  const answers = Array.from({ length: total }, (_, i) => (Number.isInteger(val.answers?.[i]) ? val.answers[i] : null));
  const idx = Math.min(Math.max(val.idx || 0, 0), Math.max(total - 1, 0));
  const done = !!val._done;
  const ranked = phase === 'results' ? scoreAnswers(cfg, answers) : [];

  if (!total || !(cfg.departments || []).length) return <p className="err">إعداد المختبر غير مكتمل.</p>;

  const fresh = () => Array(total).fill(null);
  const start = () => set({ ...val, phase: 'quiz', idx: 0, answers: fresh() });
  const pick = (i) => set({ ...val, answers: answers.map((a, n) => (n === idx ? i : a)) });
  const prev = () => { if (idx > 0) set({ ...val, idx: idx - 1 }); };
  const next = () => {
    if (answers[idx] == null) return;
    if (idx < total - 1) set({ ...val, idx: idx + 1 });
    else set({ ...val, phase: 'results' });
  };

  const inQuiz = phase === 'quiz';
  const moduleLabel = cfg.module_label || 'مقدمة إلى الهندسة الزراعية';
  return (
    <div className="pf" dir="rtl">
      <div className="pf-strip">
        <span className="pf-badge">{moduleLabel}</span>
        <span className="pf-live"><i aria-hidden />نشط</span>
      </div>
      <header className="pf-head">
        <div className="pf-head-id">
          <div>
            <h3 className="pf-h1">اكتشف مسارك التعليمي</h3>
            <p className="pf-sub">مختبر تحديد قسم الهندسة الزراعية</p>
          </div>
        </div>
        {inQuiz && <span className="pf-count" aria-live="polite"><bdi>{idx + 1} / {total}</bdi></span>}
      </header>
      {inQuiz && (
        <div className="pf-progress" role="progressbar" aria-label="تقدمك في الاختبار" aria-valuemin={0} aria-valuemax={total} aria-valuenow={idx + 1}>
          <i style={{ width: `${((idx + 1) / total) * 100}%` }} />
        </div>
      )}
      <div className="pf-main">
        {phase === 'welcome' && <Welcome cfg={cfg} total={total} done={done} onStart={start} />}
        {inQuiz && <Question key={idx} q={qs[idx]} idx={idx} total={total} answers={answers} onPick={pick} onPrev={prev} onNext={next} />}
        {phase === 'results' && <Results cfg={cfg} ranked={ranked} answers={answers} done={done} onReset={start} />}
      </div>
      <footer className="pf-foot"><span>مسار: {moduleLabel}</span><span>{(cfg.departments || []).length} أقسام تخصصية</span></footer>
    </div>
  );
}
