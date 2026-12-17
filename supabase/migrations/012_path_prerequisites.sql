-- AgriQuest Phase 13: path page (prerequisites section) — run after 011.
-- One text column: one prerequisite per line. Empty = the page shows "لا تحتاج معرفة سابقة".
alter table paths add column if not exists prerequisites text not null default '';

-- path_map: identical to 010 plus path.prerequisites
-- path_map: same as before + module_id on every room + the list of published modules
create or replace function path_map(p_slug text) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; rooms_json jsonb; mods_json jsonb;
begin
  select * into pth from paths where slug = p_slug and published;
  if not found then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'slug', m.slug, 'title', m.title, 'description', m.description,
           'cover_url', m.cover_url, 'position', m.position) order by m.position, m.title), '[]'::jsonb)
    into mods_json from modules m where m.path_id = pth.id and m.published;
  select coalesce(jsonb_agg(q.obj order by q.pos, q.title), '[]'::jsonb) into rooms_json from (
    select r.position as pos, r.title,
      jsonb_build_object(
        'id', r.id, 'slug', r.slug, 'title', r.title, 'description', r.description, 'cover_url', r.cover_url,
        'difficulty', r.difficulty, 'est_minutes', r.est_minutes,
        'module_id', (select m.id from modules m where m.id = r.module_id and m.published),
        'task_count', (select count(*) from tasks where room_id = r.id),
        'total_points', (select coalesce(sum(points), 0) from tasks where room_id = r.id) + r.completion_points,
        'done_count', (select count(*) from task_completions c join tasks t on t.id = c.task_id where c.user_id = uid and t.room_id = r.id),
        'joined', j.user_id is not null,
        'completed', j.completed_at is not null,
        'prereq_ids', (select coalesce(jsonb_agg(p.requires_room_id), '[]'::jsonb)
                       from room_prereqs p join rooms pr on pr.id = p.requires_room_id and pr.published where p.room_id = r.id),
        'missing', _missing_prereqs(uid, r.id),
        'state', case
          when j.completed_at is not null then 'completed'
          when pth.access_status = 'unavailable' or r.access_status = 'unavailable' then 'unavailable'
          when j.user_id is not null then 'in_progress'
          when jsonb_array_length(_missing_prereqs(uid, r.id)) > 0 then 'locked'
          else 'available' end
      ) as obj
    from rooms r left join room_joins j on j.room_id = r.id and j.user_id = uid
    where r.path_id = pth.id and r.published) q;
  return jsonb_build_object(
    'path', jsonb_build_object('id', pth.id, 'slug', pth.slug, 'name', pth.name_ar, 'description', pth.description,
      'cover_url', pth.cover_url, 'difficulty', pth.difficulty, 'access_status', pth.access_status, 'prerequisites', pth.prerequisites),
    'modules', mods_json,
    'rooms', rooms_json);
end $$;
