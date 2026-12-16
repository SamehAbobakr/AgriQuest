-- غرفة «اكتشف الصوبة». آمن للتنفيذ أكثر من مرة.
do $$
declare p uuid; r uuid; t uuid;
begin
  if exists(select 1 from rooms where slug='greenhouse-explore') then return; end if;
  select id into p from paths order by (slug = 'plant-basics') desc limit 1;
  if p is null then raise exception 'no paths: run seed.sql first'; end if;
  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published)
    values (p,'greenhouse-explore','اكتشف الصوبة الزراعية','جولة تفاعلية داخل صوبة.','easy',10,20,1,true) returning id into r;
  insert into tasks(room_id,position,title,body,kind,points,hint,lab_type,lab_config)
    values (r,1,'أسرار الصوبة','وصلت إلى مزرعة حديثة، ووجدت مبنى ضخمًا مليئًا بالنباتات، لكنه مختلف عن أي حقل زراعي رأيته من قبل. درجة الحرارة والرطوبة والإضاءة والمياه يتم التحكم فيها بعناية. مهمتك اليوم: اكتشف أسرار هذا المكان، واعرف كيف يستطيع المهندس الزراعي توفير بيئة مناسبة للنبات.','lab',20,'فكر: ما الذي يفصل النبات عن الجو الخارجي؟','multiple_choice','{"multiple": false, "image_url": "/labs/greenhouse.svg", "spots": [{"id": "frame", "x": 14, "y": 33.6, "name": "الهيكل المعدني", "info": "يحمل الغطاء ويثبت الصوبة أمام الرياح."}, {"id": "cover", "x": 32, "y": 27, "name": "الغطاء البلاستيكي أو الزجاجي", "info": "يمرر الضوء، ويحمي من الرياح والأمطار والآفات، ويساعد على ضبط الحرارة والرطوبة."}, {"id": "plants", "x": 24, "y": 82, "name": "النباتات وصفوف الزراعة", "info": "تنظم في صفوف لتحصل على الضوء والهواء وتسهل خدمتها."}, {"id": "service", "x": 50, "y": 72, "name": "الممرات وأنظمة الخدمة", "info": "الممر للمرور والحصاد، وخطوط الري توصل الماء، والمراوح تجدد الهواء."}], "options": [{"id": "a", "text": "الهيكل المعدني"}, {"id": "b", "text": "الغطاء البلاستيكي أو الزجاجي"}, {"id": "c", "text": "صفوف الزراعة"}, {"id": "d", "text": "الممرات"}]}'::jsonb) returning id into t;
  insert into task_answers(task_id,lab_key) values (t,'{"options": {"a": {"correct": false}, "b": {"correct": true}, "c": {"correct": false}, "d": {"correct": false}}, "explanation": "الغطاء يفصل النباتات عن الجو الخارجي ويسمح بدخول الضوء، ومعه أنظمة التهوية والري يمكن ضبط بيئة النمو. الهيكل يحمل الغطاء."}'::jsonb);
end $$;
