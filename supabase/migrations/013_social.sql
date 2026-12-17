-- صورة وروابط الملف الشخصي + المتابعة. آمن للتنفيذ أكثر من مرة.
alter table profiles add column if not exists links jsonb not null default '{}';

create or replace function valid_links(l jsonb) returns boolean language sql immutable as $$
  select case when jsonb_typeof(l) <> 'object' then false else not exists(
    select 1 from jsonb_each(l) e where jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 200
      or not coalesce((e.value #>> '{}') ~* case e.key
        when 'linkedin' then '^https://([a-z0-9-]+\.)?linkedin\.com/'
        when 'github' then '^https://(www\.)?github\.com/'
        when 'facebook' then '^https://([a-z0-9-]+\.)?facebook\.com/'
        when 'x' then '^https://(www\.)?(x|twitter)\.com/'
        when 'website' then '^https://[^[:space:]]+$'
      end, false)) end $$;
alter table profiles drop constraint if exists profiles_links_ok;
alter table profiles add constraint profiles_links_ok check (valid_links(links));
alter table profiles drop constraint if exists profiles_avatar_https;
alter table profiles add constraint profiles_avatar_https check (avatar_url ~ '^https://') not valid;
grant update (links) on profiles to authenticated;

create table if not exists follows(
  follower_id uuid not null default auth.uid() references profiles on delete cascade,
  following_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key(follower_id, following_id), check (follower_id <> following_id));
create index if not exists follows_following_idx on follows(following_id);
alter table follows enable row level security;
drop policy if exists "read follows" on follows;
create policy "read follows" on follows for select using (true);
drop policy if exists "follow as self" on follows;
create policy "follow as self" on follows for insert with check (follower_id = auth.uid());
drop policy if exists "unfollow own" on follows;
create policy "unfollow own" on follows for delete using (follower_id = auth.uid());
revoke all on follows from anon, authenticated;
grant select on follows to anon, authenticated;
grant insert, delete on follows to authenticated;
