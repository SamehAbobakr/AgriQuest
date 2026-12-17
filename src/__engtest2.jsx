import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import RichText from './components/RichText';
import LabConsole, { labInit } from './components/labs/Lab';

const BODY = "## كيف يتحوّل الوقود إلى حركة داخل الجرار؟\n\nالجرار الزراعي آلة ضخمة، لكن كل حركتها تبدأ من **محرك** يحوّل الطاقة المخزنة في الوقود إلى **حركة ميكانيكية**. في هذه المهمة ستتعرّف على رحلة الطاقة من خزان الوقود حتى العجلات، ثم تدخل المختبر لتستكشف أجزاء المحرك بنفسك.\n\n![محرك ديزل حقيقي داخل جرار زراعي أخضر وغطاء المحرك مفتوح](/labs/engine-diesel.jpg \"محرك ديزل حقيقي لجرار زراعي (Oliver Super 77) — الصورة: Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز\")\n\n## 1) من الوقود إلى الحركة\n\nفي محرك الجرار (محرك **الديزل**) يختلط **السولار** بالهواء المضغوط داخل **الأسطوانة**، فيشتعل ويحترق. تتحوّل طاقة الاحتراق إلى **طاقة حرارية** وضغط شديد يدفع **المكبس** لأسفل، فتتحول إلى **حركة ميكانيكية** تنقلها الأجزاء حتى تصل إلى العجلات.\n\n| المرحلة | ما الذي يحدث؟ | النتيجة |\n|---|---|---|\n| 1. الاحتراق | يشتعل السولار مع الهواء المضغوط داخل الأسطوانة | طاقة حرارية وضغط شديد |\n| 2. حركة المكبس | الضغط يدفع المكبس لأسفل داخل الأسطوانة | **حركة ترددية** (أعلى/أسفل) |\n| 3. دوران عمود المرفق | ذراع التوصيل ينقل حركة المكبس إلى عمود المرفق | **حركة دورانية** |\n| 4. نقل الحركة | القابض وناقل الحركة والتروس التفاضلية تنقل الدوران وتضبطه | عزم مناسب لجرّ المعدات |\n| 5. العجلات | العجلات المحركة تدور وتدفع الجرار | الجرار يتحرك ويجرّ الآلات |\n\n> **لماذا السولار غالبًا في الجرارات؟** لأن محرك الديزل يعطي **عزمًا كبيرًا** عند السرعات المنخفضة، ويستهلك **وقودًا أقل** في الأحمال الثقيلة مثل الحرث والجرّ، وهو مناسب للعمل الشاق الطويل في الحقول.\n\n### خلاصة القسم\n\n**سولار + هواء ← احتراق داخل الأسطوانة ← حركة ترددية للمكبس ← حركة دورانية لعمود المرفق ← ناقل الحركة ← العجلات.**\n\n## 2) هل كل قوة المحرك تذهب إلى العجلات؟\n\n**لا.** جزء من قدرة المحرك يمر عبر ناقل الحركة لتحريك العجلات، وجزء آخر يخرج من **عمود الإدارة الخلفي (PTO — Power Take-Off)** في مؤخرة الجرار؛ وهو عمود دوّار يوصَل بمأخذ القدرة في الآلة الزراعية لتشتغل بنفس المحرك.\n\n![عمود الإدارة الخلفي PTO في مؤخرة جرار موصولًا بآلة زراعية](/labs/tractor-pto.jpg \"عمود الإدارة الخلفي (PTO) موصولًا بآلة زراعية خلف الجرار — الصورة: MarkusHagenlocher، رخصة CC BY-SA 3.0، ويكيميديا كومنز\")\n\n| وجهة القدرة | كيف تصل؟ | أمثلة |\n|---|---|---|\n| **العجلات** (نقل الحركة) | المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات | تحريك الجرار وجرّ المحاريث والمقطورات |\n| **عمود الإدارة الخلفي (PTO)** | عمود دوّار في مؤخرة الجرار يوصَل بمأخذ القدرة في الآلة | الرشاشات، المحشات، آلات فرم المخلفات |\n\n> **تذكّر:** PTO اختصار **Power Take-Off** أي «مأخذ القدرة». وظيفته **نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية**، وليس زيادة سرعة الجرار أو تبريد المحرك أو توجيه العجلات.\n\n## 3) الأجزاء التي ستستكشفها داخل المحرك\n\nهذه هي الأجزاء الأربعة الرئيسية التي ستبحث عنها في صورة المحرك المقطوع داخل المختبر:\n\n| الجزء | الاسم بالإنجليزية | صورته الحقيقية | وظيفته ببساطة |\n|---|---|---|---|\n| **المكبس** | Piston | ![المكبس داخل الأسطوانة](/labs/engine-piston.jpg) | يتحرك لأعلى وأسفل داخل الأسطوانة، ويستقبل قوة الاحتراق |\n| **الأسطوانة** | Cylinder | ![تجويف الأسطوانة والصمامات](/labs/engine-cylinder.jpg) | التجويف الذي يحدث فيه الاحتراق ويتحرك داخله المكبس |\n| **ذراع التوصيل** | Connecting Rod | ![ذراع التوصيل](/labs/engine-connecting-rod.jpg) | يربط المكبس بعمود المرفق وينقل إليه الحركة |\n| **عمود المرفق** | Crankshaft | ![عمود المرفق وثقل الموازنة](/labs/engine-crankshaft.jpg) | يحوّل الحركة الترددية للمكبس إلى حركة دورانية |\n\n## 4) دورك في المختبر العملي\n\nالشرح انتهى، ودورك الآن في **المختبر**:\n\n- اضغط على **النقاط المرقّمة** في صورة المحرك المقطوع لتكتشف الأجزاء الأربعة: صورة مقربة لكل جزء واسمه بالعربي والإنجليزي ووظيفته.\n- شاهد **المحاكاة المتحركة** للمكبس وذراع التوصيل وعمود المرفق، وتأكد بنفسك كيف تتحول الحركة الترددية إلى حركة دورانية.\n- أجب عن **التحدي العملي** ثم **الأسئلة النظرية**، وعند نجاحك في كل الخطوات سيظهر لك **العلم** لتكتبه في خانة الإجابة بالأسفل.";
const CFG = {
  "scene": "engine",
  "flag": true,
  "q1_prompt": "ما الوقود المستخدم غالبًا في محركات الجرارات الزراعية؟",
  "q1_options": [
    {
      "id": "a",
      "text": "البنزين"
    },
    {
      "id": "b",
      "text": "السولار"
    },
    {
      "id": "c",
      "text": "الغاز الطبيعي"
    },
    {
      "id": "d",
      "text": "الكهرباء"
    }
  ],
  "q2_prompt": "ما وظيفة عمود الإدارة الخلفي (PTO)؟",
  "q2_options": [
    {
      "id": "a",
      "text": "زيادة سرعة الجرار على الطريق"
    },
    {
      "id": "b",
      "text": "نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية"
    },
    {
      "id": "c",
      "text": "تبريد المحرك"
    },
    {
      "id": "d",
      "text": "توجيه العجلات الأمامية"
    }
  ],
  "q3_prompt": "أي جزء يتحرك لأعلى وأسفل داخل الأسطوانة ويستقبل قوة الاحتراق مباشرة؟",
  "q3_options": [
    {
      "id": "a",
      "text": "المكبس (Piston)"
    },
    {
      "id": "b",
      "text": "عمود المرفق (Crankshaft)"
    },
    {
      "id": "c",
      "text": "الأسطوانة (Cylinder)"
    },
    {
      "id": "d",
      "text": "عمود الإدارة الخلفي (PTO)"
    }
  ],
  "challenge_prompt": "أي جزء داخل المحرك يحوّل الحركة الترددية للمكبس (أعلى/أسفل) إلى حركة دورانية؟",
  "challenge_options": [
    {
      "id": "piston",
      "text": "المكبس (Piston)"
    },
    {
      "id": "cylinder",
      "text": "الأسطوانة (Cylinder)"
    },
    {
      "id": "rod",
      "text": "ذراع التوصيل (Connecting Rod)"
    },
    {
      "id": "crankshaft",
      "text": "عمود المرفق (Crankshaft)"
    }
  ]
};
const KEY = {
  "q1_options": {
    "a": {
      "correct": false
    },
    "b": {
      "correct": true
    },
    "c": {
      "correct": false
    },
    "d": {
      "correct": false
    }
  },
  "q2_options": {
    "a": {
      "correct": false
    },
    "b": {
      "correct": true
    },
    "c": {
      "correct": false
    },
    "d": {
      "correct": false
    }
  },
  "q3_options": {
    "a": {
      "correct": true
    },
    "b": {
      "correct": false
    },
    "c": {
      "correct": false
    },
    "d": {
      "correct": false
    }
  },
  "challenge_options": {
    "piston": {
      "correct": false
    },
    "cylinder": {
      "correct": false
    },
    "rod": {
      "correct": false
    },
    "crankshaft": {
      "correct": true
    }
  },
  "parts": [
    "piston",
    "cylinder",
    "rod",
    "crankshaft"
  ],
  "explanation": "الوقود الغالب في محركات الجرارات الزراعية هو السولار (الديزل)؛ لأن محرك الديزل يعطي عزمًا كبيرًا ويستهلك وقودًا أقل عند الأحمال الثقيلة. ووظيفة عمود الإدارة الخلفي (PTO) هي نقل القدرة من المحرك لتشغيل بعض الآلات الزراعية مثل الرشاشات والمحشات وآلات الفرم، وليس زيادة السرعة أو التبريد أو التوجيه. وداخل الأسطوانة يتحرك المكبس لأعلى وأسفل (حركة ترددية) مستقبلًا قوة الاحتراق مباشرة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات."
};
const M1 = "رحلة القوة داخل الجرار — How a Tractor Works\n\nهل تساءلت يومًا كيف يستطيع جرار زراعي ضخم أن يجرّ محراثًا في الحقل؟ القوة لا تبدأ من العجلات، بل من المحرك.\n\nفي هذا المختبر ستقوم بجولة استكشافية داخل جرار حقيقي:\n1) اختر نوع الجرار (صغير، متوسط، أو كبير) وتعرّف على استخدامه.\n2) اضغط على أجزاء الجرار الأربعة: المحرك، القابض، ناقل الحركة، والعجلات الخلفية لتكتشف صورة كل جزء ووظيفته.";
const TASK = { id: 't', title: 'اكتشف ما يحدث داخل محرك الجرار', kind: 'lab', lab_type: 'engine', points: 20, hint: 'تلميح تجريبي', lab_config: CFG };
const FLAG = 'AQ{engine_power}';
const PARAMS = new URLSearchParams(location.search);
const RELOADED = PARAMS.get('solved') === '1';

const okSingle = (opts, pick) => {
  const right = Object.keys(opts || {}).filter((k) => opts[k] && opts[k].correct === true).sort();
  const chosen = (pick != null && opts && opts[pick] && opts[pick].correct === true) ? [pick] : [];
  return right.length > 0 && right.join('|') === chosen.join('|');
};
const okParts = (need, got) => Array.isArray(need) && need.length > 0 && Array.isArray(got) && [...new Set(got)].sort().join('|') === [...new Set(need)].sort().join('|');
const validate = (r) => okSingle(KEY.q1_options, r && r.q1) && okSingle(KEY.q2_options, r && r.q2) && okSingle(KEY.q3_options, r && r.q3) && okSingle(KEY.challenge_options, r && r.challenge) && okParts(KEY.parts, r && r.parts);

function FlagForm({ solved, onSolve, res }) {
  const [answer, setAnswer] = useState(''); const [fb, setFb] = useState('');
  function submitFlag(e) {
    e.preventDefault(); if (solved) return;
    if ((answer || '').trim() === FLAG && res && res.flag) { onSolve(); setFb('إجابة صحيحة (+20 XP)'); setAnswer(''); }
    else if ((answer || '').trim() === FLAG && !(res && res.flag)) setFb('اكتب العلم فقط بعد ظهوره من المختبر');
    else setFb('إجابة غير صحيحة، حاول مرة أخرى');
  }
  return (<><form className="row ans-row" onSubmit={submitFlag}>
    <input id="flagin" dir="ltr" style={{ textAlign: 'right' }} disabled={solved} placeholder="AQ{...}" value={solved ? FLAG : answer} onChange={(e) => setAnswer(e.target.value)} />
    {solved ? <span className="btn solved-btn" role="status">إجابة صحيحة</span> : <button className="btn" id="flagsend">إرسال</button>}
  </form>{fb && <p id="flagfb" role="status" className={'fb ' + (fb.startsWith('إجابة صحيحة') ? 'good' : 'bad')}>{fb}</p>}</>);
}

function App() {
  const [val, setVal] = useState(() => labInit(TASK));
  const [res, setRes] = useState(null); const [busy, setBusy] = useState(false);
  const [solved, setSolved] = useState(RELOADED); const [xp, setXp] = useState(RELOADED ? 20 : 0); const [completions, setCompletions] = useState(RELOADED ? 1 : 0);
  function onSend(task, response) {
    setBusy(true); window.__lastResponse = response;
    setTimeout(() => {
      const ok = validate(response);
      setRes(ok ? { ok: true, text: 'إجابة صحيحة! ظهر لك العلم', explanation: KEY.explanation, flag: FLAG } : { ok: false, text: 'إجابة غير صحيحة، حاول مرة أخرى' });
      setBusy(false);
    }, 100);
  }
  const wide = window.innerWidth >= 1000;
  return (<div className="wrap" style={{ maxWidth: 1240, padding: '18px 16px 60px' }}>
    <div style={{ display: wide ? 'grid' : 'block', gridTemplateColumns: wide ? 'minmax(0,1.15fr) minmax(0,.85fr)' : undefined, gap: 16, alignItems: 'start' }}>
      <div>
        <article className="task done" style={{ margin: 0 }}>
          <div className="task-h"><span className="tn">المهمة <bdi>2</bdi></span><span className="dot" /><span className="tt">اكتشف ما يحدث داخل محرك الجرار</span><span className="tr"><span className="chip"><bdi>20 XP</bdi></span></span></div>
          <div className="task-wrap open"><div><div className="task-b" id="brief">
            <RichText text={BODY} />
            <p className="muted">جاوب على السؤال العملي في المختبر ليظهر لك العلم، ثم اكتبه هنا.</p>
            <FlagForm solved={solved} res={res} onSolve={() => { setSolved(true); setXp((x) => x + 20); setCompletions((c) => c + 1); }} />
            {res && res.ok && res.explanation && <div className="note-ok" id="expl"><strong>الشرح:</strong> {res.explanation}</div>}
          </div></div></div>
        </article>
        <div id="plaincheck" className="task-b" style={{ marginTop: 12, borderRadius: 8 }}><RichText text={M1} /></div>
      </div>
      <div id="labwrap" style={{ background: '#141c2c', borderRadius: 12, padding: 12 }}>
        <LabConsole task={TASK} solved={solved} val={val} set={setVal} res={res} busy={busy} onSend={onSend} />
      </div>
    </div>
    <div id="stats" data-xp={xp} data-completions={completions} data-solved={String(solved)} style={{ marginTop: 12 }}>XP: {xp} | completions: {completions} | solved: {String(solved)}</div>
  </div>);
}
createRoot(document.getElementById('root')).render(<App />);
