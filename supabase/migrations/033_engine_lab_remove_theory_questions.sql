-- 033: حذف الأسئلة النظرية الثلاثة من لاب «اكتشف ما يحدث داخل محرك الجرار» (المهمة الثانية في غرفة هندسة القوى والآلات).
--   * يبقى في اللاب: اكتشاف الأجزاء الأربعة + المحاكاة المتحركة + التحدي العملي. المحذوف: أسئلة الوقود وPTO والسؤال الإضافي.
--   * العلم AQ{engine_power} والأسئلة الخمسة أسفل الشرح (من 031) كما هي. من أكمل المهمة سابقا تبقى مكتملة له.
-- شروط التنفيذ: بعد 032. آمن للتنفيذ أكثر من مرة.

create or replace function submit_lab(p_task uuid, p_response jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); t tasks; k jsonb; f text; ok boolean := false;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into t from tasks where id = p_task and kind = 'lab';
  if not found then raise exception 'task not found'; end if;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  select answer into f from task_answers where task_id = p_task;
  select lab_key into k from task_answers where task_id = p_task; k := coalesce(k, '{}'::jsonb);
  begin
    case t.lab_type
    when 'image_match' then
      ok := jsonb_typeof(k->'items') = 'object' and not exists(select 1 from jsonb_each(k->'items') e
              where (p_response->>e.key) is distinct from (e.value->>'option'));
    when 'drag_drop' then
      ok := jsonb_typeof(k->'slots') = 'object' and not exists(select 1 from jsonb_each(k->'slots') e
              where (p_response->>e.key) is distinct from (e.value->>'item'));
    when 'multiple_choice' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}');
    when 'tractor' then
      ok := jsonb_typeof(k->'options') = 'object' and jsonb_typeof(p_response->'selected') = 'array'
        and exists(select 1 from jsonb_each(k->'options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(v order by v) from (select distinct jsonb_array_elements_text(p_response->'selected') v) s), '{}')
        and coalesce(k->>'word', '') <> '' and _norm_ar(p_response->>'word') = _norm_ar(k->>'word')
        and jsonb_typeof(k->'order') = 'array' and coalesce(p_response->'order', '[]'::jsonb) = k->'order';
    when 'engine' then
      -- التحدي العملي + اكتشاف الأجزاء الأربعة (بدون أسئلة نظرية)
      ok := jsonb_typeof(k->'challenge_options') = 'object' and exists(select 1 from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true')
        and coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.value->>'correct' = 'true'), '{}')
          = coalesce((select array_agg(e.key order by e.key) from jsonb_each(k->'challenge_options') e where e.key = p_response->>'challenge' and e.value->>'correct' = 'true'), '{}')
        -- يجب اكتشاف كل الأجزاء الأربعة في صورة المحرك المقطوع
        and jsonb_typeof(k->'parts') = 'array' and jsonb_array_length(k->'parts') > 0
        and jsonb_typeof(p_response->'parts') = 'array'
        and (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(p_response->'parts') v)
          = (select coalesce(array_agg(distinct v order by v), '{}') from jsonb_array_elements_text(k->'parts') v);
    when 'calc' then
      ok := abs(replace(p_response->>'value', ',', '.')::numeric - (k->>'answer')::numeric) <= coalesce((k->>'tolerance')::numeric, 0);
    when 'diagnosis' then
      ok := coalesce(k->'diagnoses'->(p_response->>'diagnosis')->>'correct', '') = 'true'
        and (not exists(select 1 from jsonb_each(coalesce(k->'fixes', '{}'::jsonb)) e where e.value->>'correct' = 'true')
             or coalesce(k->'fixes'->(p_response->>'fix')->>'correct', '') = 'true');
    when 'simulation' then
      ok := jsonb_typeof(k->'controls') = 'object' and not exists(select 1 from jsonb_each(k->'controls') e
              where not coalesce(((p_response->'values'->>e.key)::numeric
                between coalesce((e.value->>'min')::numeric, '-Infinity'::numeric) and coalesce((e.value->>'max')::numeric, 'Infinity'::numeric)), false));
    when 'hotspots' then
      ok := jsonb_typeof(k->'prompts') = 'object' and not exists(select 1 from jsonb_each(k->'prompts') e
              where not coalesce((
                ((p_response->e.key->>'x')::numeric between (e.value->>'x')::numeric and (e.value->>'x')::numeric + (e.value->>'w')::numeric)
                and ((p_response->e.key->>'y')::numeric between (e.value->>'y')::numeric and (e.value->>'y')::numeric + (e.value->>'h')::numeric)), false));
    else ok := false;
    end case;
  exception when others then ok := false;
  end;
  ok := coalesce(ok, false);
  if ok and f is not null then
    return jsonb_build_object('correct', true, 'flag', f, 'explanation', k->>'explanation');
  end if;
  return _record(uid, t, ok) || jsonb_build_object('explanation', case when ok then k->>'explanation' end);
end $$;

do $$
declare t uuid; v_body text;
begin
  select id into t from tasks where lab_type = 'engine' order by position, id limit 1;
  if t is null then raise exception 'لا توجد مهمة محرك الجرار'; end if;

  -- مفتاح الإجابة: حذف خيارات الأسئلة النظرية وتحديث الشرح
  update task_answers set lab_key = (coalesce(lab_key, '{}'::jsonb) - 'q1_options' - 'q2_options' - 'q3_options')
    || jsonb_build_object('explanation', 'داخل الأسطوانة يتحرك المكبس لأعلى وأسفل (حركة ترددية) مستقبلًا قوة الاحتراق مباشرة، وينقل ذراع التوصيل هذه الحركة إلى عمود المرفق الذي يحوّلها إلى حركة دورانية تدير ناقل الحركة ثم العجلات.')
  where task_id = t;

  -- إعدادات اللاب: حذف نصوص الأسئلة النظرية وخياراتها
  update tasks set
    lab_config = coalesce(lab_config, '{}'::jsonb) - 'q1_prompt' - 'q2_prompt' - 'q3_prompt' - 'q1_options' - 'q2_options' - 'q3_options',
    hint = 'المكبس يتحرك لأعلى وأسفل داخل الأسطوانة، وذراع التوصيل ينقل الحركة إلى العمود الذي يدور.'
  where id = t;

  -- نص المهمة
  select body into v_body from tasks where id = t;
  v_body := replace(v_body, 'أجب عن **التحدي العملي** ثم **الأسئلة النظرية**، وعند نجاحك في كل الخطوات سيظهر لك',
    'أجب عن **التحدي العملي**، وعند نجاحك سيظهر لك');
  update tasks set body = v_body where id = t;
end $$;
