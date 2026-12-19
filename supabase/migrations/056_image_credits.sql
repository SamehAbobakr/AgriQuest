-- يجمع تلقائيا مصادر الصور من محتوى الغرف المنشورة: أي صورة markdown وصفها (أو تعليقها) فيه
-- «— صورة: الاسم، الرخصة، المصدر» أو «(Flickr، CC BY)» تظهر في صفحة الخصوصية بلا تعديل يدوي.
-- الواجهة تخفي هذا السطر من تحت الصورة (src/lib/imageCredit.js) وتعرضه هناك.
create or replace function image_credits() returns jsonb
language sql stable security definer set search_path = public as $$
  with src as (
    select t.body as txt from tasks t join rooms r on r.id = t.room_id where r.published and t.body is not null
    union all
    select r.description from rooms r where r.published and r.description is not null
  ),
  imgs as (
    select m[2] as url, coalesce(nullif(m[3], ''), m[1]) as cap
    from src, regexp_matches(src.txt, '!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)', 'g') as m
  ),
  parsed as (
    select url,
      trim(regexp_replace(regexp_replace(cap, '\s*[—–-]\s*(?:الصورة|صورة)\s*:.*$', ''),
                          '\s*\([^()]*(?:CC\s*BY|Flickr|Wikimedia|ويكيميديا)[^()]*\)\s*$', '', 'i')) as label,
      coalesce((regexp_match(cap, '[—–-]\s*(?:الصورة|صورة)\s*:\s*(.*)$'))[1],
               (regexp_match(cap, '\(([^()]*(?:CC\s*BY|Flickr|Wikimedia|ويكيميديا)[^()]*)\)\s*$', 'i'))[1]) as credit
    from imgs
  )
  select coalesce(jsonb_agg(distinct jsonb_build_object('src', url, 'label', label, 'credit', trim(credit))), '[]'::jsonb)
  from parsed where credit is not null and trim(credit) <> ''
$$;
revoke execute on function image_credits() from public;
grant execute on function image_credits() to anon, authenticated;
