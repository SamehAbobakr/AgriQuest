-- 078: فهرس مركب مُغطّى (covering partial index) لجلب أحدث إشعارات الغرف بسرعة عبر Index-Only Scan
-- دون مسح جدول الغرف بالكامل أو تحميل أعمدة غير لازمة.
-- آمن للإعادة (idempotent).

create index if not exists rooms_releases_feed_idx
  on rooms (published_at desc nulls last, created_at desc)
  include (id, slug, title)
  where published is true;

-- تحسين استعلامات تنظيف/فرز سجل القراءة للمستخدم
create index if not exists notification_reads_user_read_at_idx
  on notification_reads (user_id, read_at desc);
