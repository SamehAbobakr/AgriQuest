-- مهمة «الشمس تتحول إلى طاقة» كمهمة 2 في غرفة المنشآت. آمن للتنفيذ أكثر من مرة.
do $$
declare r uuid; t uuid; n int;
  v_body text := $b$الطاقة الشمسية في الزراعة

تخيّل أنك تقف وسط مزرعة واسعة في منطقة بعيدة، حيث تمتد الحقول أمامك، وتشرق الشمس طوال النهار. على الرغم من توافر المياه في بئر قريب، فإن المزرعة لا تتصل بشبكة الكهرباء، ولا يستطيع صاحبها تشغيل طلمبة المياه لري المحاصيل بسهولة.

وبينما تتأمل المكان، تلاحظ مجموعة من الألواح الشمسية بجوار البئر. ترى كيف تستقبل أشعة الشمس، وتبدأ في تحويل ضوئها إلى طاقة كهربائية يمكن استخدامها في تشغيل المعدات الزراعية.

هنا تظهر فكرة مثيرة: هل يمكن للشمس أن تكون مصدر الطاقة الذي يروي هذه المزرعة؟

اكتشف كيف تعمل الطاقة الشمسية في الزراعة، وكيف تتحول أشعة الشمس إلى كهرباء تُستخدم في تشغيل طلمبات المياه.

في المختبر العملي، استكشف الألواح الشمسية، وجرّب تشغيل الطلمبة، وتابع رحلة المياه من البئر حتى وصولها إلى المحاصيل.

سؤال للتفكير: في أي وقت من اليوم تتوقع أن تعطي الألواح أكبر قدرة؟ جرّب في المختبر وتأكد.$b$;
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
  select id into t from tasks where room_id = r and title = 'الشمس تتحول إلى طاقة';
  if t is not null then
    -- المهمة موجودة من تشغيل سابق: نحدث نصها ونضيف العلم
    update tasks set body = v_body, lab_config = lab_config || '{"flag": true}' where id = t;
    update task_answers set answer = 'AGRI{sun_powers_the_farm}' where task_id = t;
    return;
  end if;

  -- إفساح المكان رقم 2
  update tasks set position = position + 1000 where room_id = r and position >= 2;
  update tasks set position = position - 999 where room_id = r and position >= 1000;

  insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
  values (r, 2, 'الشمس تتحول إلى طاقة',
v_body,
    'lab', 20, 'تذكّر ما الذي كان يغير قدرة الألواح أثناء اللعب.', 'multiple_choice',
    '{"scene":"solar_pump","flag":true,"multiple":false,"options":[{"id":"a","text":"الديزل"},{"id":"b","text":"ضوء الشمس عن طريق الألواح الشمسية"},{"id":"c","text":"مياه البئر"},{"id":"d","text":"شبكة كهرباء المدينة"}]}'::jsonb)
  returning id into t;

  insert into task_answers(task_id, answer, lab_key)
  values (t, 'AGRI{sun_powers_the_farm}', '{"options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},"explanation":"الألواح الشمسية حولت ضوء الشمس إلى كهرباء، والكهرباء شغلت الطلمبة فوصلت المياه للمزرعة. هذا تطبيق حقيقي للطاقة الشمسية في الزراعة."}'::jsonb);
end $$;
