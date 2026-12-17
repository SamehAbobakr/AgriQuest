-- مهمة «أين يختبئ المحصول بعد الحصاد؟» (أسرار تخزين المحاصيل) كمهمة 3 في غرفة المنشآت، وشارة «حارس المحاصيل». آمن للتنفيذ أكثر من مرة.

-- 1) دعم شارات مرتبطة بإكمال مهمة محددة (condition_key = عنوان المهمة بالضبط)
alter table badges add column if not exists condition_key text;
alter table badges drop constraint if exists badges_condition_type_check;
alter table badges add constraint badges_condition_type_check check (condition_type in
  ('rooms_joined','rooms_completed','flags_completed','tasks_completed','hard_rooms_completed','paths_completed','streak_days','active_days','level_reached','xp_reached','task_completed'));

create or replace function _award_badges(uid uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare b badges; res jsonb := '[]'::jsonb; met boolean;
begin
  for b in select * from badges where active loop
    if b.condition_type = 'task_completed' then
      met := exists(select 1 from task_completions c join tasks t on t.id = c.task_id
        where c.user_id = uid and t.title = b.condition_key);
    else
      met := _badge_value(uid, b.condition_type) >= b.threshold;
    end if;
    if met then
      insert into user_badges(user_id, badge_id) values (uid, b.id) on conflict do nothing;
      if found then res := res || jsonb_build_array(jsonb_build_object('slug', b.slug, 'name', b.name_ar, 'icon', b.icon)); end if;
    end if;
  end loop;
  return res;
end $$;
revoke execute on function _award_badges(uuid) from public, anon, authenticated;

-- 2) المهمة الثالثة في غرفة المنشآت
do $$
declare r uuid; t uuid; n int;
  v_title text := 'أين يختبئ المحصول بعد الحصاد؟';
  v_body text := $b$أسرار تخزين المحاصيل — Agricultural Storage | التخزين الزراعي

تخيّل أنك وصلت إلى منشأة زراعية ضخمة بعد موسم حصاد ناجح. أمامك شاحنات محمّلة بأطنان من القمح، وقد امتلأت الحقول بالمحصول الذي انتظره المزارعون طوال الموسم.

لكن هل تنتهي رحلة القمح بمجرد حصاده؟

في الواقع، تبدأ مرحلة لا تقل أهمية عن الزراعة نفسها؛ فالمحصول قد يتعرض للتلف بسبب الرطوبة أو ارتفاع درجة الحرارة أو الحشرات، وقد تتحول شهور من العمل إلى خسارة كبيرة إذا لم يُخزّن بطريقة صحيحة.

أمامك صوامع ضخمة ومخازن مجهزة، لكل منها دور في حماية المحصول والحفاظ على جودته.

اكتشف كيف تُخزّن المحاصيل، ولماذا تُعد الصوامع والمنشآت التخزينية جزءًا أساسيًا من منظومة الأمن الغذائي.

في المختبر العملي «أنقذ شحنة القمح!»: اضغط على أجزاء الصومعة والمخزن لتكتشفها، ثم اختر الظروف المناسبة لتخزين شحنة القمح، وشاهد نتيجة قرارك: هل بقي المحصول سليمًا أم تعرض للتلف؟$b$;
  v_cfg jsonb := $j${
    "scene":"grain_silo","flag":true,"multiple":false,
    "spots":[
      {"id":"body","x":25,"y":20,"name":"جسم الصومعة","info":"وعاء معدني أسطواني محكم يحمي الحبوب من المطر والرطوبة والقوارض."},
      {"id":"grain","x":25,"y":57,"name":"الحبوب المخزنة","info":"شحنة القمح التي يجب أن تبقى جافة وباردة حتى موعد الاستخدام."},
      {"id":"sensor","x":37,"y":37,"name":"حساس الرطوبة والحرارة","info":"يراقب الظروف داخل الصومعة وينبه عند ارتفاع الرطوبة أو الحرارة."},
      {"id":"fans","x":20,"y":82,"name":"مراوح التهوية","info":"تدفع الهواء بين الحبوب لتقليل الرطوبة ومنع التكتل والعفن."},
      {"id":"storage","x":78,"y":65,"name":"المخزن","info":"مكان تخزين الأكياس بعيدًا عن الرطوبة والحشرات، مع تهوية جيدة ومتابعة مستمرة."}
    ],
    "options":[
      {"id":"a","text":"تجاهل القراءة وتخزين القمح"},
      {"id":"b","text":"فحص حالة الحبوب واتخاذ إجراءات التجفيف والتهوية المناسبة"},
      {"id":"c","text":"زيادة كمية القمح داخل الصومعة"}
    ]
  }$j$::jsonb;
  v_key jsonb := $k${
    "options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false}},
    "explanation":"ارتفاع الرطوبة داخل الحبوب ينذر بالعفن والتكتل وارتفاع الحرارة، لذا فالصواب فحص حالة الحبوب ثم تجفيفها وتهويتها قبل التخزين. تجاهل القراءة أو زيادة الكمية يزيدان الخطر."
  }$k$::jsonb;
  v_flag text := 'AGRI{grain_guard_keeps_it_dry}';
  -- لو ظهر خطأ «لم يتم تحديد الغرفة» اكتب هنا slug الغرفة (الجزء الأخير من رابطها)
  room_slug text := null;
begin
  if room_slug is not null then
    select id into r from rooms where slug = room_slug;
  else
    select count(*) into n from rooms where title like '%منش%';
    if n = 1 then select id into r from rooms where title like '%منش%'; end if;
  end if;
  if r is null then raise exception 'لم يتم تحديد الغرفة: اكتب room_slug أعلى الملف'; end if;

  select id into t from tasks where room_id = r and title = v_title;
  if t is not null then
    update tasks set body = v_body, lab_config = v_cfg where id = t;
    update task_answers set answer = v_flag, lab_key = v_key where task_id = t;
  else
    -- إفساح المكان رقم 3
    update tasks set position = position + 1000 where room_id = r and position >= 3;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 3, v_title, v_body, 'lab', 20, 'تذكّر ماذا يحدث للحبوب عندما ترتفع الرطوبة داخلها.', 'multiple_choice', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- 3) شارة «حارس المحاصيل»: تمنح عند إكمال مهمة تخزين المحاصيل
insert into badges(slug, name_ar, description, icon, category, rarity, condition_type, threshold, position, active, condition_key)
values ('crop-guardian', 'حارس المحاصيل', 'أكملت مهمة تخزين المحاصيل وحميت شحنة القمح من التلف', 'ShieldCheck', 'تحد', 'rare', 'task_completed', 1, 12, true, 'أين يختبئ المحصول بعد الحصاد؟')
on conflict (slug) do update set
  name_ar = excluded.name_ar, description = excluded.description, icon = excluded.icon, category = excluded.category,
  rarity = excluded.rarity, condition_type = excluded.condition_type, threshold = excluded.threshold,
  position = excluded.position, active = excluded.active, condition_key = excluded.condition_key;

-- منح الشارة لمن أكمل المهمة بالفعل (مفيدة عند إعادة التنفيذ)
do $$ declare p record; begin for p in select id from profiles loop perform _award_badges(p.id); end loop; end $$;
