-- AgriQuest Phase 3 demo data: 3 more rooms in "tractor-basics" with prerequisites (run after seed.sql and 003)
do $$
declare p uuid; base uuid; eng uuid; hyd uuid; mnt uuid; prc uuid; t uuid;
begin
  select id into p from paths where slug = 'tractor-basics';
  select id into base from rooms where slug = 'tractor-fundamentals';
  if p is null or base is null then raise exception 'run seed.sql first'; end if;
  if exists(select 1 from rooms where slug = 'tractor-engine') then return; end if;

  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published)
    values (p,'tractor-engine','محرك الجرار','دورة عمل محرك الديزل ومكوناته','medium',60,40,2,true) returning id into eng;
  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published)
    values (p,'tractor-hydraulics','هيدروليك الجرار','المضخة والصمامات والأسطوانات','medium',45,40,3,true) returning id into hyd;
  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published)
    values (p,'tractor-maintenance','صيانة الجرار','الصيانة الوقائية وتشخيص الأعطال','hard',90,80,4,true) returning id into mnt;
  insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,position,published,access_status)
    values (p,'tractor-precision','الزراعة الدقيقة بالجرار','غرفة قيد التجهيز (مثال على «غير متاحة مؤقتًا»)','hard',60,80,5,true,'unavailable') returning id into prc;

  insert into tasks(room_id,position,title,body,kind,points,hint) values (eng,1,'أشواط المحرك','كم شوطًا في دورة محرك الديزل الرباعي الأشواط؟ (اكتب رقمًا)','question',10,'سحب، ضغط، قدرة، عادم') returning id into t;
  insert into task_answers(task_id,answer) values (t,'4');
  insert into tasks(room_id,position,title,body,kind,points,hint) values (hyd,1,'قلب النظام','ما اسم المكوّن الذي يحوّل القدرة الميكانيكية إلى ضغط هيدروليكي؟ (بالإنجليزية)','question',10,'يبدأ بالحرف P') returning id into t;
  insert into task_answers(task_id,answer) values (t,'pump');
  insert into tasks(room_id,position,title,body,kind,points,hint) values (mnt,1,'حماية المحرك','ما اسم الفلتر الذي ينقّي الهواء الداخل إلى المحرك؟ (بالإنجليزية)','question',10,'كلمتان') returning id into t;
  insert into task_answers(task_id,answer) values (t,'air filter');
  insert into tasks(room_id,position,title,body,kind,points,hint) values (prc,1,'تحديد المواقع','ما اختصار نظام التحديد العالمي للمواقع؟','question',10,null) returning id into t;
  insert into task_answers(task_id,answer) values (t,'gps');

  insert into room_prereqs(room_id,requires_room_id) values (eng,base),(hyd,base),(mnt,eng),(mnt,hyd),(prc,mnt);
end $$;
