-- Store the specialization name at issuance, like learner_name and path_name.
-- Existing certificates remain untouched and have NULL for this new field.
alter table public.certificates add column if not exists specialty_name text;

create or replace function public.snapshot_certificate_specialty()
returns trigger language plpgsql set search_path = public as $$
begin
  select s.name_ar into new.specialty_name
  from paths p
  left join specializations s on s.id = p.specialization_id
  where p.id = new.path_id;
  return new;
end;
$$;

drop trigger if exists certificate_specialty_snapshot on public.certificates;
create trigger certificate_specialty_snapshot
before insert on public.certificates
for each row execute function public.snapshot_certificate_specialty();

-- Include the stored value in the certificate display payload.
create or replace function public.verify_certificate(p_code text)
returns jsonb language sql stable security definer set search_path=public as $$
  select case when c.id is null then null
    else jsonb_build_object('valid', not c.revoked, 'revoked', c.revoked, 'code', c.code,
      'learner_name', c.learner_name, 'path_name', c.path_name,
      'specialty_name', c.specialty_name, 'issued_at', c.issued_at, 'est_minutes', c.est_minutes) end
  from (select 1) x left join certificates c on c.code = upper(trim(p_code))
$$;
