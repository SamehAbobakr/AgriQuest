-- AgriQuest Phase 6: certificates. Only for a COMPLETE learning path (never a single room).
-- Issued by issue_certificate() after the server re-checks completion; the name/path/hours are snapshotted at issue time.
-- The hours are the sum of admin-defined ESTIMATED room durations, not measured study time.
create table certificates(id uuid primary key default gen_random_uuid(), code text unique not null,
  user_id uuid not null references profiles on delete cascade, path_id uuid references paths on delete set null,
  learner_name text not null, path_name text not null, est_minutes int not null,
  issued_at timestamptz not null default now(), revoked boolean not null default false,
  unique(user_id, path_id));
alter table certificates enable row level security;
create policy "own certificates" on certificates for select using (user_id = auth.uid());
create policy admin_certs on certificates for all to authenticated using (is_admin()) with check (is_admin());
revoke insert, update, delete on certificates from authenticated, anon;
grant select on certificates to authenticated;
grant update (revoked) on certificates to authenticated;

create function issue_certificate(p_path uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); pth paths; n int; mins int; c certificates; nm text; v_code text; tries int := 0;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into pth from paths where id = p_path and published;
  if not found then raise exception 'path unavailable'; end if;
  select * into c from certificates where user_id = uid and path_id = p_path;
  if not found then
    select count(*), coalesce(sum(est_minutes), 0) into n, mins from rooms where path_id = p_path and published;
    if n = 0 then raise exception 'path has no rooms'; end if;
    if exists(select 1 from rooms r where r.path_id = p_path and r.published and not exists(
         select 1 from room_joins j where j.user_id = uid and j.room_id = r.id and j.completed_at is not null))
    then raise exception 'path not completed'; end if;
    select coalesce(nullif(trim(full_name), ''), username) into nm from profiles where id = uid;
    loop
      v_code := 'AGQ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
      begin
        insert into certificates(code, user_id, path_id, learner_name, path_name, est_minutes) values (v_code, uid, p_path, nm, pth.name_ar, mins) returning * into c;
        exit;
      exception when unique_violation then
        select * into c from certificates where user_id = uid and path_id = p_path;
        if found then exit; end if;
        tries := tries + 1; if tries > 5 then raise; end if;
      end;
    end loop;
  end if;
  return jsonb_build_object('code', c.code, 'revoked', c.revoked);
end $$;

create function my_certificates() returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'path_name', path_name, 'issued_at', issued_at, 'est_minutes', est_minutes, 'revoked', revoked, 'path_id', path_id)
    order by issued_at desc), '[]'::jsonb) from certificates where user_id = auth.uid() $$;

-- public: anyone with the code can verify (name, path, date and estimated hours are what the certificate itself shows)
create function verify_certificate(p_code text) returns jsonb language sql stable security definer set search_path=public as $$
  select case when c.id is null then null
    else jsonb_build_object('valid', not c.revoked, 'revoked', c.revoked, 'code', c.code, 'learner_name', c.learner_name,
      'path_name', c.path_name, 'issued_at', c.issued_at, 'est_minutes', c.est_minutes) end
  from (select 1) x left join certificates c on c.code = upper(trim(p_code)) $$;

revoke execute on function issue_certificate, my_certificates, verify_certificate from public, anon;
grant execute on function issue_certificate, my_certificates to authenticated;
grant execute on function verify_certificate to anon, authenticated;
