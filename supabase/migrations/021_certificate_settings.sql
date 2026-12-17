-- AgriQuest: certificate design settings (logo, seal, two signatures). One row only (id = 1). Run after 020.
create table if not exists certificate_settings(
  id int primary key default 1 check (id = 1),
  logo_url text, seal_url text,
  sig1_url text, sig1_label text,
  sig2_url text, sig2_label text,
  updated_at timestamptz not null default now());
insert into certificate_settings(id) values (1) on conflict (id) do nothing;
alter table certificate_settings enable row level security;
drop policy if exists cert_settings_read on certificate_settings;
create policy cert_settings_read on certificate_settings for select to anon, authenticated using (true);
drop policy if exists cert_settings_admin on certificate_settings;
create policy cert_settings_admin on certificate_settings for all to authenticated using (is_admin()) with check (is_admin());
grant select on certificate_settings to anon, authenticated;
grant insert, update on certificate_settings to authenticated;
