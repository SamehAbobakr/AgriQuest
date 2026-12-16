-- 008: optional image + links per task (shown inside the task body)
-- links: one per line, "العنوان | https://..."  (or just the URL)
alter table tasks add column if not exists image_url text, add column if not exists links text;
