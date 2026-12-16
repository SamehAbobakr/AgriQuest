-- 009: video title/date for rooms + "foundation" flag for specializations (map: foundations first, then specializations)
alter table rooms add column if not exists video_title text, add column if not exists video_date date;
alter table specializations add column if not exists is_foundation boolean not null default false;
