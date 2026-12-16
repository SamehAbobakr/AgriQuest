-- مهمة «وراء أبواب مزارع الإنتاج الحيواني» (أسرار منشآت الإنتاج الحيواني) كمهمة 4 في غرفة المنشآت، وشارة «مهندس المنشآت الحيوانية». آمن للتنفيذ أكثر من مرة.

-- 1) دعم شارات «إكمال مهمة محددة» (مكرر بأمان لو كانت 024 منفذة بالفعل)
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

-- 2) المهمة الرابعة في غرفة المنشآت
do $$
declare r uuid; t uuid; n int;
  v_title text := 'وراء أبواب مزارع الإنتاج الحيواني';
  v_body text := $b$أسرار منشآت الإنتاج الحيواني — Livestock Housing & Farm Buildings

تخيّل أنك تدخل مزرعة إنتاج حيواني حديثة، وعلى امتداد المكان ترى مباني واسعة تضم أبقارًا وأغنامًا ودواجن، لكنك تلاحظ أن كل مجموعة تعيش داخل منشأة مختلفة عن الأخرى.

تتساءل: لماذا لا تُربّى جميع الحيوانات داخل مبنى واحد؟ ولماذا تختلف طريقة تصميم حظائر الأبقار عن عنابر الدواجن؟

الحقيقة أن تصميم المنشأة له تأثير كبير على صحة الحيوانات وراحتها وكفاءة الإنتاج. فالإضاءة والتهوية ودرجة الحرارة والمساحة المتاحة ليست مجرد تفاصيل في المبنى، بل عوامل أساسية يجب مراعاتها عند تصميم منشآت الإنتاج الحيواني.

دعنا نكتشف كيف تُصمم هذه المنشآت، وما الذي يجعل كل منشأة مناسبة لنوع معين من الحيوانات.

في المختبر العملي «صمّم مزرعة مناسبة!»: أمامك 4 صور حقيقية لمنشآت مزارع مختلفة (أبقار، دواجن، أغنام، ماعز). وصّل كل صورة بالمنشأة المناسبة، واكتشف مكونات كل منشأة ووظيفة كل مكوّن، وبعدها واجه مشكلة ارتفاع الحرارة واختر التصرف المناسب.$b$;
  v_cfg jsonb := $j${
    "scene":"livestock","flag":true,"multiple":false,
    "options":[
      {"id":"a","text":"زيادة كمية العلف في المعالف"},
      {"id":"b","text":"تحسين التهوية وفتح المراوح وتوفير الظل ومياه الشرب الباردة"},
      {"id":"c","text":"إغلاق جميع فتحات التهوية لمنع دخول الحرارة"},
      {"id":"d","text":"زيادة عدد الحيوانات داخل نفس المساحة"}
    ]
  }$j$::jsonb;
  v_key jsonb := $k${
    "options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},
    "explanation":"التهوية الجيدة والمراوح وتوفير الظل ومياه الشرب الباردة تخفض الحرارة والرطوبة داخل المنشأة وتقلل الإجهاد الحراري. أما إغلاق الفتحات أو زيادة كثافة الحيوانات فيزيدان الحرارة والرطوبة ويضاعفان المشكلة."
  }$k$::jsonb;
  v_flag text := 'AGRI{barn_design_protects_animals}';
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
    -- إفساح المكان رقم 4
    update tasks set position = position + 1000 where room_id = r and position >= 4;
    update tasks set position = position - 999 where room_id = r and position >= 1000;

    insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
    values (r, 4, v_title, v_body, 'lab', 20, 'فكّر: ما الذي يخفّض الحرارة والرطوبة داخل المنشأة؟', 'multiple_choice', v_cfg)
    returning id into t;

    insert into task_answers(task_id, answer, lab_key) values (t, v_flag, v_key);
  end if;
end $$;

-- 3) شارة «مهندس المنشآت الحيوانية»: تمنح عند إكمال مهمة منشآت الإنتاج الحيواني
insert into badges(slug, name_ar, description, icon, category, rarity, condition_type, threshold, position, active, condition_key)
values ('livestock-engineer', 'مهندس المنشآت الحيوانية', 'أكملت مهمة منشآت الإنتاج الحيواني واكتشفت كيف يُصمَّم المبنى المناسب لكل حيوان', 'Building2', 'هندسة', 'rare', 'task_completed', 1, 13, true, 'وراء أبواب مزارع الإنتاج الحيواني')
on conflict (slug) do update set
  name_ar = excluded.name_ar, description = excluded.description, icon = excluded.icon, category = excluded.category,
  rarity = excluded.rarity, condition_type = excluded.condition_type, threshold = excluded.threshold,
  position = excluded.position, active = excluded.active, condition_key = excluded.condition_key;

-- منح الشارة لمن أكمل المهمة بالفعل (مفيدة عند إعادة التنفيذ)
do $$ declare p record; begin for p in select id from profiles loop perform _award_badges(p.id); end loop; end $$;
