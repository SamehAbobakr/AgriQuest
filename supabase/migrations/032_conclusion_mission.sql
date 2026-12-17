-- 032: المهمة الثالثة في غرفة «هندسة القوى والآلات»: الخاتمة (ملخص المهمتين + «هذه مجرد البداية»).
--   * نوع سؤال جديد 'ack' (بدون إجابة، على طريقة TryHackMe «No answer needed»): خانة بلا كتابة وزر إرسال فقط.
--     عند الضغط تُحسب الإجابة صحيحة تلقائيا وتظهر الخانة باهتة مع «إجابة صحيحة».
--   * المهمة: 5 نقاط XP، شرح فقط (بدون علم أو لاب)، وسؤال واحد من نوع ack.
-- شروط التنفيذ: بعد 031. آمن للتنفيذ أكثر من مرة.

-- 1) السماح بنوع السؤال الجديد
alter table task_questions drop constraint if exists task_questions_kind_check;
alter table task_questions add constraint task_questions_kind_check check (kind in ('text', 'number', 'flag', 'ack'));

-- 2) submit_question: نفس تعريف 030 مع فرع 'ack' (لا يحتاج صف إجابة سرية)
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  if q.kind = 'ack' then
    ok := true;
  else
    select * into a from task_question_answers where question_id = q.id;
    if not found then raise exception 'question has no answer'; end if;
    if a.tolerance is not null then
      begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
      exception when others then ok := false; end;
    elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
    else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
    end if;
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, case when q.kind = 'ack' then '' else trim(p_answer) end) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;

-- 3) مهمة الخاتمة
do $$
declare r uuid; t uuid; q uuid; v_body text;
  v_title text := 'الخاتمة: هذه مجرد البداية';
  room_slug text := 'agri-eng-power-machinery';
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    select rm.id into r from rooms rm join paths p on p.id = rm.path_id
      where p.name_ar like '%قوى%' or p.name_ar like '%آلات%' or p.name_ar like '%الات%'
      order by rm.position, rm.id limit 1;
  end if;
  if r is null then raise exception 'لم يتم تحديد غرفة هندسة القوى والآلات: اكتب room_slug أعلى الملف'; end if;

  v_body := $b$## ماذا أنجزت في هذه الغرفة؟

أنهيت مهمتين تكشفان كيف تتحول **طاقة الوقود** إلى **حركة** تجرّ بها الجرارات والآلات الزراعية أحمالها:

| المهمة | ماذا تعلمت؟ |
|---|---|
| **1) رحلة القوة داخل الجرار** | القوة تبدأ من **المحرك** لا من العجلات، وتمر بالترتيب: المحرك ← القابض ← ناقل الحركة ← التروس التفاضلية ← العجلات المحركة. والقابض يوصل القوة ويفصلها. |
| **2) ما يحدث داخل محرك الجرار** | دورة **الأربعة أشواط** (سحب، انضغاط، قدرة، عادم)، والفرق بين **الديزل** والبنزين، والعلاقة بين **العزم** و**السرعة** و**القدرة**. |

## هذه مجرد البداية

ما تعلمته هنا هو الأساس فقط؛ ما زال أمامك الكثير لتتعلمه وتستكشفه في عالم القوى والآلات الزراعية، مثل: أنواع المحركات وأنظمة الوقود، وصيانة الجرار والآلات الموصولة به، وكفاءة استهلاك الوقود، والآلات التي تعمل بعمود الـ PTO، والتقنيات الحديثة كالجرارات الذكية والتحكم الدقيق.

> **نصيحة:** كل ما تعلمته يصبح أرسخ حين تطبّقه على جرار حقيقي. اسأل مهندسًا أو ميكانيكيًا، وجرّب أن تتتبع رحلة القوة بنفسك، وواصل رحلتك مع بقية غرف المسار.

اضغط **إرسال** في الأسفل لتؤكد أنك أنهيت الرحلة.$b$;

  select id into t from tasks where room_id = r and title = v_title limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_title, v_body, 'question', 5, false)
    returning id into t;
  else
    update tasks set body = v_body, points = 5, main_answer = false where id = t;
  end if;

  if not exists(select 1 from task_questions where task_id = t) then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, 1, 'أفهم أن ما تعلمته في مهمتي الجرار والمحرك هو بداية رحلتي، وسأواصل التعلم والاستكشاف!', 'لا إجابة مطلوبة', 'ack')
    returning id into q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null);
  end if;
end $$;
