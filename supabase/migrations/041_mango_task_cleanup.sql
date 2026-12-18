-- 041: وصف قصير تحت كل صورة مانجو (بدون اسم المصور) + «افتح المختبر» آخر الشرح. شغّله بعد 040. آمن للتكرار.
update tasks t set body = regexp_replace(
  regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(t.body, '!\[[^\]]*\]\((/labs/mango-fruits\.jpg)(\s+"[^"]*")?\)', '![مانجو سليمة وناضجة](\1)', 'g'),
        '!\[[^\]]*\]\((/labs/mango-unripe\.jpg)(\s+"[^"]*")?\)', '![مانجو غير ناضجة](\1)', 'g'),
      '!\[[^\]]*\]\((/labs/mango-rotten\.jpg)(\s+"[^"]*")?\)', '![مانجو فاسدة (متعفنة)](\1)', 'g'),
    '\s*\*\*افتح المختبر وابدأ الفحص\.\*\*\s*$', ''),
  '\s*$', E'\r\n\r\n**افتح المختبر وابدأ الفحص.**')
from rooms r
where r.id = t.room_id and r.slug = 'agri-eng-food-processing' and t.title = 'شحنة تحت الفحص';
