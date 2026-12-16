-- مهمة «الشمس تتحول إلى طاقة» كمهمة 2 في غرفة المنشآت. آمن للتنفيذ أكثر من مرة.
do $$
declare r uuid; t uuid; n int;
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
  if exists(select 1 from tasks where room_id = r and title = 'الشمس تتحول إلى طاقة') then return; end if;

  -- إفساح المكان رقم 2
  update tasks set position = position + 1000 where room_id = r and position >= 2;
  update tasks set position = position - 999 where room_id = r and position >= 1000;

  insert into tasks(room_id, position, title, body, kind, points, hint, lab_type, lab_config)
  values (r, 2, 'الشمس تتحول إلى طاقة',
$b$القصة
مزرعة بعيدة لا تصل إليها الكهرباء، والزرع عطشان. صاحبها يحتاج إلى تشغيل طلمبة ترفع المياه من البئر.

الاكتشاف
بجوار البئر ألواح شمسية. ببساطة: الألواح الشمسية تحول ضوء الشمس إلى كهرباء.

مهمتك
افتح المختبر، واضغط على الألواح لتشغيل الطلمبة، وشاهد المياه تصل إلى المزرعة، ثم أجب عن السؤال.$b$,
    'lab', 20, 'ما الذي ضغطت عليه لتشغيل الطلمبة؟ ومن أين تأخذ طاقتها؟', 'multiple_choice',
    '{"scene":"solar_pump","multiple":false,"options":[{"id":"a","text":"الديزل"},{"id":"b","text":"ضوء الشمس عن طريق الألواح الشمسية"},{"id":"c","text":"مياه البئر"},{"id":"d","text":"شبكة كهرباء المدينة"}]}'::jsonb)
  returning id into t;

  insert into task_answers(task_id, lab_key)
  values (t, '{"options":{"a":{"correct":false},"b":{"correct":true},"c":{"correct":false},"d":{"correct":false}},"explanation":"الألواح الشمسية حولت ضوء الشمس إلى كهرباء، والكهرباء شغلت الطلمبة فوصلت المياه للمزرعة. هذا تطبيق حقيقي للطاقة الشمسية في الزراعة."}'::jsonb);
end $$;
