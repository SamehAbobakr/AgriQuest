-- @production-content
-- 046: Task 3 in the food-processing room (agri-eng-food-processing) — الخاتمة.
--   * مهمة من نوع 'question' بلا إجابة رئيسية (main_answer = false) وبها سؤال واحد من نوع 'ack'
--     (بدون إجابة — تأكيد فقط) حتى تكتمل المهمة بالضغط على «تحقق» دون كتابة أي شيء.
--   * نص الخاتمة: «هذه بداية فقط...» مع تلخيص مهمتي شحنة المانجو وجولة مصنع العصائر.
--   * لا تلمس المهمتين الأولى (شحنة تحت الفحص) والثانية (جولة داخل مصنع العصائر) ولا ترتيبهما.
-- آمن للتنفيذ أكثر من مرة.
do $$
declare
  r uuid; t uuid; q uuid;
  room_slug text := 'agri-eng-food-processing';
  v_title text := 'الخاتمة: هذه بداية فقط';
  v_prompt text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من هدفك.';
  v_body text;
begin
  select id into r from rooms where slug = room_slug and published;
  if r is null then
    raise exception 'لم يتم تحديد غرفة هندسة تصنيع المنتجات الزراعية (agri-eng-food-processing): نفّذ 046 بعد التأكد من وجود الغرفة';
  end if;

  v_body := $body$## الخاتمة: هذه بداية فقط

وصلت إلى نهاية رحلتك في مهمتي **شحنة المانجو** و**جولة مصنع العصائر**: تعلمت كيف تفحص شحنة المانجو وتفرز الثمار وتقدّر الكمية الصالحة للتصنيع، ثم تابعت رحلة المانجو عبر محطات المصنع الخمس حتى تصبح عبوات عصير جاهزة.

ما تعلمته هنا ليس النهاية، بل **بداية فقط**. أمامك في مجال الزراعة والهندسة الزراعية الكثير لتتعلمه وتستكشفه، فاستمر في التعلم والتطبيق ولا تتوقف عند أول نجاح.

> **هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.**

اضغط على زر **تحقق** لإتمام هذه الخاتمة؛ لا تحتاج إلى كتابة أي إجابة.$body$;

  select id into t from tasks where room_id = r and title = v_title order by position, id limit 1;
  if t is null then
    insert into tasks(room_id, position, title, body, kind, points, main_answer)
    values (r, coalesce((select max(position) from tasks where room_id = r), 0) + 1, v_title, v_body, 'question', 5, false)
    returning id into t;
  else
    update tasks set title = v_title, body = v_body, kind = 'question', points = 5, main_answer = false
    where id = t;
  end if;

  select id into q from task_questions where task_id = t and kind = 'ack' order by position, id limit 1;
  if q is null then
    insert into task_questions(task_id, position, prompt, placeholder, kind)
    values (t, coalesce((select max(position) from task_questions where task_id = t), 0) + 1, v_prompt, 'لا إجابة مطلوبة', 'ack')
    returning id into q;
  else
    update task_questions set prompt = v_prompt, placeholder = 'لا إجابة مطلوبة' where id = q;
  end if;
  insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null)
    on conflict (question_id) do update set answer = 'ack', tolerance = null;
end $$;
