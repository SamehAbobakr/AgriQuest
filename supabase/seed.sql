with d as (insert into domains(slug,name_ar) values ('agricultural-engineering','الهندسة الزراعية') returning id),
s as (insert into specializations(domain_id,slug,name_ar) select id,'farm-machinery','الميكنة الزراعية' from d returning id),
p as (insert into paths(specialization_id,slug,name_ar,description,published) select id,'tractor-basics','أساسيات الجرار','مسار تمهيدي لفهم الجرار الزراعي',true from s returning id),
r as (insert into rooms(path_id,slug,title,description,difficulty,est_minutes,completion_points,published)
  select id,'tractor-fundamentals','أساسيات الجرار','أجزاء الجرار وحساب القدرة','easy',45,20,true from p returning id),
t as (insert into tasks(room_id,position,title,body,kind,points,hint) select id,1,'نقل الحركة','ما اسم المجموعة التي تنقل قدرة المحرك إلى العجلات؟ (Transmission)','question',10,'تتكون من القابض وعلبة التروس' from r
  union all select id,2,'حساب القدرة','عزم الدوران 400 N·m عند 2000 rpm. احسب القدرة بوحدة kW (قرّب لرقمين عشريين).','question',20,'P = 2π·n·T / 60000' from r
  union all select id,3,'العلم','أدخل العلم: AGRI{first_flag}','flag',10,null from r returning id,position)
insert into task_answers(task_id,answer,tolerance) select id, case position when 1 then 'ناقل الحركة' when 2 then '83.78' else 'AGRI{first_flag}' end, case position when 2 then 0.05 end from t;
