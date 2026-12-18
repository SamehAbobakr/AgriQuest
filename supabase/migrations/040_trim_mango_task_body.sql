-- 040: حذف الأقسام 3 و4 و5 من شرح مهمة «شحنة تحت الفحص» (موجودة في الجزء العملي). آمن للتنفيذ أكثر من مرة.
update tasks t set body = regexp_replace(split_part(t.body, '## 3)', 1), '\s+$', '')
from rooms r
where r.id = t.room_id and r.slug = 'agri-eng-food-processing'
  and t.title = 'شحنة تحت الفحص' and strpos(t.body, '## 3)') > 0;
