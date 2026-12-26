-- 073: في جميع مختبرات العلم (flag labs) على مستوى الموقع:
-- حل المختبر يُظهر العلم (Flag) للمتعلم فقط مع الشرح، ولا يُكمل المهمة ولا يملأ خانة الإجابة تلقائيًا.
-- يجب على المتعلم نسخ العلم ولصقه في خانة الإجابة بالمهمة ثم الضغط على «تحقق» (submit_answer).
-- المختبرات التي ليس لها علم (مثل pcbuild وpathfinder وغيرها) تواصل العمل كما هي تمامًا.
-- آمن للإعادة (idempotent).

do $fn$
declare
  d text;
  old_block text := $tok$if ok then
    return _record(uid, t, true)
      || jsonb_build_object('flag', f, 'explanation', k->>'explanation');
  end if;$tok$;
  new_block text := $new$if ok then
    -- Flag labs reveal the flag ONLY; learner must copy & submit it via submit_answer.
    if coalesce((t.lab_config->>'flag')::boolean, false) and nullif(trim(f), '') is not null then
      if (select count(*) from attempts where user_id = uid and task_id = t.id and created_at > now() - interval '1 minute') >= 10 then
        raise exception 'too many attempts';
      end if;
      insert into attempts(user_id, task_id, correct) values (uid, t.id, true);
      return jsonb_build_object(
        'correct', true,
        'points', 0,
        'room_completed', false,
        'new_badges', '[]'::jsonb,
        'flag', f,
        'explanation', k->>'explanation'
      );
    end if;
    return _record(uid, t, true)
      || jsonb_build_object('flag', f, 'explanation', k->>'explanation');
  end if;$new$;
begin
  d := pg_get_functiondef('submit_lab(uuid,jsonb)'::regprocedure);
  if position('Flag labs reveal the flag ONLY' in d) > 0 then
    return;
  end if;
  if position(old_block in d) > 0 then
    d := replace(d, old_block, new_block);
  elsif position($tok$return _record(uid, t, true)$tok$ in d) > 0 then
    d := regexp_replace(
      d,
      $re$if\s+ok\s+then\s+return\s+_record\(uid,\s*t,\s*true\)\s*\|\|\s*jsonb_build_object\('flag',\s*f,\s*'explanation',\s*k->>'explanation'\);\s*end\s+if;$re$,
      new_block
    );
  else
    raise exception '073: مرساة نجاح submit_lab غير موجودة';
  end if;
  execute d;
end $fn$;
