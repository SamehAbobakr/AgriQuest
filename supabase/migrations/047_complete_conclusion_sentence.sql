-- @production-content
-- 047: إكمال جملة الخاتمة في المهمة الثالثة بغرفة تصنيع المنتجات الزراعية (agri-eng-food-processing).
--   * يستبدل الجملة المقطوعة بنقاط «هذه بداية فقط تحتاج لتعلم أشياء كثيرة استمر فى التعلم ...........»
--     بجملة كاملة: «هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.»
--   * يحدّث نص السؤال (ack) بنفس الجملة الكاملة دون تغيير نوعه أو نقاطه أو ترتيب المهام.
--   * يعمل على قاعدة طُبّق عليها 046 القديم، وآمن لإعادة التنفيذ. لا ينشئ مهمة جديدة.
do $$
declare
  r uuid; t uuid; q uuid;
  room_slug text := 'agri-eng-food-processing';
  v_title text := 'الخاتمة: هذه بداية فقط';
  v_quote text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من أن تصبح مهندسًا زراعيًا متميزًا.';
  v_prompt text := 'هذه بداية فقط؛ تحتاج لتعلم أشياء كثيرة، استمر في التعلم ولا تتوقف، فكل خطوة تتعلمها اليوم تقربك من هدفك.';
  v_body text;
begin
  select id into r from rooms where slug = room_slug;
  if r is null then
    raise notice '047: food-processing room not found, skipped.';
    return;
  end if;

  select id into t from tasks
   where room_id = r and title = v_title and kind = 'question' and main_answer = false
   order by position, id limit 1;
  if t is null then
    select id into t from tasks
     where room_id = r and kind = 'question' and main_answer = false and body like '%هذه بداية فقط%'
     order by position, id limit 1;
  end if;
  if t is null then
    raise notice '047: conclusion task not found, skipped.';
    return;
  end if;

  v_body := $body$## الخاتمة: هذه بداية فقط

وصلت إلى نهاية رحلتك في مهمتي **شحنة المانجو** و**جولة مصنع العصائر**: تعلمت كيف تفحص شحنة المانجو وتفرز الثمار وتقدّر الكمية الصالحة للتصنيع، ثم تابعت رحلة المانجو عبر محطات المصنع الخمس حتى تصبح عبوات عصير جاهزة.

ما تعلمته هنا ليس النهاية، بل **بداية فقط**. أمامك في مجال الزراعة والهندسة الزراعية الكثير لتتعلمه وتستكشفه، فاستمر في التعلم والتطبيق ولا تتوقف عند أول نجاح.

> **$quote$**

اضغط على زر **تحقق** لإتمام هذه الخاتمة؛ لا تحتاج إلى كتابة أي إجابة.$body$;
  v_body := replace(v_body, '$quote$', v_quote);

  update tasks set body = v_body where id = t;

  select id into q from task_questions where task_id = t and kind = 'ack' order by position, id limit 1;
  if q is not null then
    update task_questions set prompt = v_prompt, placeholder = 'لا إجابة مطلوبة' where id = q;
    insert into task_question_answers(question_id, answer, tolerance) values (q, 'ack', null)
      on conflict (question_id) do update set answer = 'ack', tolerance = null;
  end if;
end $$;
