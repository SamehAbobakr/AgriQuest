-- 007: optional YouTube video per room (shown at the top of the room, like TryHackMe)
alter table rooms add column if not exists video_url text;
