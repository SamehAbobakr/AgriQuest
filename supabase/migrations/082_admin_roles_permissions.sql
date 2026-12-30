-- 082: نظام إدارة المسؤولين والصلاحيات (RBAC + Owner + Audit + RLS)
-- يوسّع نظام profiles.role الحالي دون كسره:
--   * يضيف platform_owner (مالك المنصة، يُضبط من الخادم فقط).
--   * يضيف كتالوج الصلاحيات والأدوار والعضوية والتجاوزات الفردية وسجل التدقيق.
--   * يستبدل سياسات admin_all بسياسات مرتبطة بصلاحيات دقيقة (RLS).
--   * يضيف حراسة على نشر/إلغاء النشر + RPCs إدارية ذرية + تدقيق.
-- آمن للتشغيل مرة واحدة بعد 081. لا يعتمد على service_role في المتصفح.

-- ============================================================================
-- 1) الجداول
-- ============================================================================
create table if not exists admin_permissions (
  code text primary key,
  group_key text not null,
  group_label_ar text not null,
  label_ar text not null,
  description_ar text not null default '',
  action text not null default 'manage',
  owner_only boolean not null default false,
  sort_order int not null default 0
);

create table if not exists admin_roles (
  id uuid primary key default gen_random_uuid(),
  key text unique not null check (key ~ '^[a-z0-9_-]+$'),
  name_ar text not null,
  name_en text,
  description text,
  is_system boolean not null default false,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists admin_role_permissions (
  role_id uuid not null references admin_roles(id) on delete cascade,
  permission_code text not null references admin_permissions(code) on delete cascade,
  primary key (role_id, permission_code)
);

create table if not exists admin_members (
  user_id uuid primary key references profiles(id) on delete cascade,
  role_id uuid references admin_roles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'suspended')),
  notes text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  suspended_at timestamptz,
  suspended_by uuid references profiles(id) on delete set null
);
create index if not exists admin_members_role_idx on admin_members(role_id);
create index if not exists admin_members_status_idx on admin_members(status);

create table if not exists admin_user_permission_overrides (
  user_id uuid not null references profiles(id) on delete cascade,
  permission_code text not null references admin_permissions(code) on delete cascade,
  effect text not null check (effect in ('allow', 'deny')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, permission_code)
);

create table if not exists admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_username text,
  actor_full_name text,
  actor_email text,
  action text not null,
  section text not null default 'admins',
  target_type text,
  target_id text,
  target_label text,
  before_data jsonb,
  after_data jsonb,
  success boolean not null default true,
  error_message text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_idx on admin_audit_logs(created_at desc);
create index if not exists admin_audit_logs_actor_idx on admin_audit_logs(actor_id, created_at desc);
create index if not exists admin_audit_logs_action_idx on admin_audit_logs(action);
create index if not exists admin_audit_logs_section_idx on admin_audit_logs(section);

-- جدول المالك: صف واحد فقط (id = true). لا توجد أي سياسة كتابة أو grant للعميل.
create table if not exists platform_owner (
  id boolean primary key default true check (id = true),
  user_id uuid not null unique references profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  note text
);

-- ============================================================================
-- 2) الصلاحيات (الكتالوج)
-- ============================================================================
insert into admin_permissions(code, group_key, group_label_ar, label_ar, description_ar, action, owner_only, sort_order) values
('users.view', 'users', 'المستخدمون', 'عرض المستخدمين', 'عرض قائمة المستخدمين وتفاصيل حساباتهم', 'view', false, 10),
('users.edit', 'users', 'المستخدمون', 'تعديل بيانات المستخدم', 'تعديل الاسم أو البيانات الأساسية للمستخدم', 'edit', false, 20),
('users.suspend', 'users', 'المستخدمون', 'إيقاف مستخدم', 'إيقاف حساب مستخدم مؤقتاً', 'suspend', false, 30),
('users.reactivate', 'users', 'المستخدمون', 'إعادة تفعيل مستخدم', 'إعادة تفعيل حساب مستخدم موقوف', 'reactivate', false, 40),
('users.export', 'users', 'المستخدمون', 'تصدير بيانات المستخدمين', 'تصدير بيانات المستخدمين وتقاريرهم', 'export', false, 50),
('users.delete', 'users', 'المستخدمون', 'حذف مستخدم', 'حذف حساب مستخدم نهائياً', 'delete', false, 60),
('users.manage', 'users', 'المستخدمون', 'إدارة كاملة للمستخدمين', 'جميع صلاحيات قسم المستخدمين', 'manage', false, 70),

('content.view', 'content', 'المحتوى التعليمي', 'عرض المحتوى', 'عرض المجالات والتخصصات والمسارات والوحدات والغرف والمهام والأسئلة في الإدارة', 'view', false, 110),
('content.create', 'content', 'المحتوى التعليمي', 'إنشاء محتوى', 'إضافة محتوى تعليمي جديد', 'create', false, 120),
('content.edit', 'content', 'المحتوى التعليمي', 'تعديل المحتوى', 'تعديل المحتوى التعليمي الحالي', 'edit', false, 130),
('content.delete', 'content', 'المحتوى التعليمي', 'حذف المحتوى', 'حذف عناصر المحتوى التعليمي', 'delete', false, 140),
('content.publish', 'content', 'المحتوى التعليمي', 'نشر المحتوى', 'نشر المحتوى ليظهر للمتعلمين', 'publish', false, 150),
('content.unpublish', 'content', 'المحتوى التعليمي', 'إلغاء نشر المحتوى', 'إخفاء المحتوى المنشور عن المتعلمين', 'unpublish', false, 160),
('content.rooms.manage', 'content', 'المحتوى التعليمي', 'إدارة الغرف والمختبرات', 'إدارة كاملة للغرف والمختبرات ومتطلباتها', 'manage', false, 170),
('content.tasks.manage', 'content', 'المحتوى التعليمي', 'إدارة المهام والأسئلة', 'إدارة كاملة لمهام الغرف والأسئلة والأجوبة', 'manage', false, 180),
('content.paths.manage', 'content', 'المحتوى التعليمي', 'إدارة المسارات والوحدات', 'إدارة كاملة للمجالات والتخصصات والمسارات والوحدات', 'manage', false, 190),
('content.levels.manage', 'content', 'المحتوى التعليمي', 'إدارة المستويات', 'إدارة مستويات XP وإعادة حسابها', 'manage', false, 200),
('content.manage', 'content', 'المحتوى التعليمي', 'إدارة كاملة للمحتوى', 'جميع صلاحيات قسم المحتوى التعليمي', 'manage', false, 210),

('media.view', 'media', 'الملفات والوسائط', 'عرض الوسائط', 'عرض مكتبة الملفات والوسائط', 'view', false, 310),
('media.upload', 'media', 'الملفات والوسائط', 'رفع الملفات والصور', 'رفع الصور والملفات إلى مخزن الوسائط R2', 'create', false, 320),
('media.delete', 'media', 'الملفات والوسائط', 'حذف الوسائط', 'حذف الملفات والوسائط', 'delete', false, 330),
('media.manage', 'media', 'الملفات والوسائط', 'إدارة كاملة للوسائط', 'جميع صلاحيات قسم الملفات والوسائط', 'manage', false, 340),

('analytics.view', 'analytics', 'التحليلات', 'عرض التحليلات', 'فتح لوحة التحليلات وعرض تقاريرها', 'view', false, 410),
('analytics.overview.view', 'analytics', 'التحليلات', 'عرض النظرة العامة', 'عرض ملخصات النظرة العامة للتحليلات', 'view', false, 415),
('analytics.users.view', 'analytics', 'التحليلات', 'تحليلات المستخدمين', 'عرض تحليلات المستخدمين والتسجيلات', 'view', false, 420),
('analytics.learning.view', 'analytics', 'التحليلات', 'تحليلات التعلم', 'عرض تحليلات المسارات والغرف والتعلم', 'view', false, 425),
('analytics.tasks.view', 'analytics', 'التحليلات', 'تحليلات المهام', 'عرض تحليلات المهام والأسئلة', 'view', false, 430),
('analytics.content.view', 'analytics', 'التحليلات', 'تحليلات المحتوى', 'عرض تحليلات أداء المحتوى', 'view', false, 435),
('analytics.engagement.view', 'analytics', 'التحليلات', 'تحليلات التفاعل', 'عرض تحليلات التفاعل والاحتفاظ', 'view', false, 440),
('analytics.marketing.view', 'analytics', 'التحليلات', 'تحليلات التسويق', 'عرض تحليلات الحملات وUTM', 'view', false, 445),
('analytics.export', 'analytics', 'التحليلات', 'تصدير التحليلات', 'تصدير تقارير التحليلات إلى CSV', 'export', false, 450),
('analytics.manage', 'analytics', 'التحليلات', 'إدارة كاملة للتحليلات', 'جميع صلاحيات قسم التحليلات', 'manage', false, 460),

('achievements.view', 'achievements', 'التحديات والإنجازات', 'عرض التحديات والإنجازات', 'عرض الشارات والشهادات ولوحة الترتيب في الإدارة', 'view', false, 510),
('achievements.badges.manage', 'achievements', 'التحديات والإنجازات', 'إدارة الشارات', 'إنشاء وتعديل وحذف الشارات وإعادة فحصها', 'manage', false, 520),
('achievements.certificates.manage', 'achievements', 'التحديات والإنجازات', 'إدارة الشهادات', 'عرض الشهادات وإصدارها وسحبها', 'manage', false, 530),
('achievements.leaderboard.manage', 'achievements', 'التحديات والإنجازات', 'إدارة لوحة الترتيب', 'إدارة إعدادات وبيانات لوحة الترتيب', 'manage', false, 540),
('achievements.manage', 'achievements', 'التحديات والإنجازات', 'إدارة كاملة للتحديات والإنجازات', 'جميع صلاحيات قسم التحديات والإنجازات', 'manage', false, 550),

('communication.view', 'communication', 'التواصل', 'عرض التواصل', 'عرض الإعلانات والإشعارات وتذاكر الدعم', 'view', false, 610),
('communication.announcements.manage', 'communication', 'التواصل', 'إدارة الإعلانات', 'إنشاء وتعديل وحذف الإعلانات', 'manage', false, 620),
('communication.notifications.send', 'communication', 'التواصل', 'إرسال الإشعارات', 'إرسال إشعارات للمستخدمين', 'manage', false, 630),
('communication.support.manage', 'communication', 'التواصل', 'إدارة الدعم', 'الرد على تذاكر الدعم وإدارتها', 'manage', false, 640),
('communication.manage', 'communication', 'التواصل', 'إدارة كاملة للتواصل', 'جميع صلاحيات قسم التواصل', 'manage', false, 650),

('settings.view', 'settings', 'إعدادات المنصة', 'عرض الإعدادات', 'عرض إعدادات المنصة', 'view', false, 710),
('settings.edit', 'settings', 'إعدادات المنصة', 'تعديل الإعدادات', 'تعديل إعدادات المنصة العامة', 'edit', false, 720),
('settings.certificates.manage', 'settings', 'إعدادات المنصة', 'تخصيص الشهادات', 'تعديل تصميم الشهادات والشعارات والتواقيع', 'manage', false, 730),
('settings.integrations.manage', 'settings', 'إعدادات المنصة', 'إدارة التكاملات', 'إدارة تكاملات المنصة وخدماتها', 'manage', false, 740),
('settings.reset_progress', 'settings', 'إعدادات المنصة', 'إعادة تعيين تقدم المتعلمين', 'تنفيذ أمر تصفير تقدم جميع المتعلمين', 'manage', false, 750),
('settings.manage', 'settings', 'إعدادات المنصة', 'إدارة كاملة للإعدادات', 'جميع صلاحيات قسم إعدادات المنصة', 'manage', false, 760),

('admins.view', 'admins', 'المسؤولون والصلاحيات', 'عرض المسؤولين', 'عرض قائمة المسؤولين وأدوارهم وصلاحياتهم', 'view', true, 810),
('admins.create', 'admins', 'المسؤولون والصلاحيات', 'إضافة مسؤول', 'تحويل مستخدم مسجل إلى مسؤول', 'create', true, 820),
('admins.edit', 'admins', 'المسؤولون والصلاحيات', 'تعديل المسؤولين والصلاحيات', 'تعديل دور المسؤول وصلاحياته وتجاوزاته', 'edit', true, 830),
('admins.suspend', 'admins', 'المسؤولون والصلاحيات', 'إيقاف/إعادة تفعيل مسؤول', 'إيقاف وصول مسؤول أو إعادته', 'suspend', true, 840),
('admins.delete', 'admins', 'المسؤولون والصلاحيات', 'إزالة مسؤول', 'إلغاء صلاحيات الإدارة عن حساب', 'delete', true, 850),
('admins.roles.manage', 'admins', 'المسؤولون والصلاحيات', 'إدارة الأدوار', 'إنشاء وتعديل وحذف الأدوار المخصصة', 'manage', true, 860),
('admins.audit.view', 'admins', 'المسؤولون والصلاحيات', 'عرض سجل العمليات', 'عرض سجل تدقيق عمليات المسؤولين', 'view', true, 870),
('admins.manage', 'admins', 'المسؤولون والصلاحيات', 'إدارة كاملة للمسؤولين والصلاحيات', 'جميع صلاحيات قسم المسؤولين والصلاحيات (للمالك فقط)', 'manage', true, 880)
on conflict (code) do update set
  group_key = excluded.group_key,
  group_label_ar = excluded.group_label_ar,
  label_ar = excluded.label_ar,
  description_ar = excluded.description_ar,
  action = excluded.action,
  owner_only = excluded.owner_only,
  sort_order = excluded.sort_order;

-- ============================================================================
-- 3) الأدوار الافتراضية
-- ============================================================================
insert into admin_roles(key, name_ar, name_en, description, is_system) values
('super_admin', 'مدير خارق', 'Super Admin', 'صلاحيات واسعة يحددها المالك. صلاحيات إدارة المسؤولين تبقى للمالك فقط افتراضياً.', true),
('content_manager', 'مدير محتوى', 'Content Manager', 'إدارة المحتوى التعليمي والوسائط المرفقة', true),
('user_manager', 'مدير مستخدمين', 'User Manager', 'عرض المستخدمين وتعديل حالاتهم وتصدير بياناتهم', true),
('analytics_manager', 'مدير تحليلات', 'Analytics Manager', 'عرض تقارير التحليلات وتصديرها', true),
('media_manager', 'مدير وسائط', 'Media Manager', 'إدارة مكتبة الملفات والصور ورفعها', true),
('support_admin', 'مسؤول دعم', 'Support Admin', 'التواصل والإعلانات والإشعارات وتذاكر الدعم', true),
('custom_admin', 'مسؤول مخصص', 'Custom Admin', 'دور فارغ يُمنح صلاحياته يدوياً', true)
on conflict (key) do nothing;

-- بذور صلاحيات الأدوار (لا تُعاد كتابتها إذا كان الدور يملك صلاحيات مسبقاً)
do $$
declare r record;
begin
  for r in select id, key from admin_roles where key in ('super_admin','content_manager','user_manager','analytics_manager','media_manager','support_admin','custom_admin') loop
    if not exists (select 1 from admin_role_permissions rp where rp.role_id = r.id) then
      if r.key = 'super_admin' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where not p.owner_only
        on conflict do nothing;
      elsif r.key = 'content_manager' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where p.code = any(array[
          'content.view','content.create','content.edit','content.delete','content.publish','content.unpublish',
          'content.rooms.manage','content.tasks.manage','content.paths.manage','content.levels.manage','content.manage',
          'media.view','media.upload'
        ]) on conflict do nothing;
      elsif r.key = 'user_manager' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where p.code = any(array[
          'users.view','users.edit','users.suspend','users.reactivate','users.export'
        ]) on conflict do nothing;
      elsif r.key = 'analytics_manager' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where p.code = any(array[
          'analytics.view','analytics.overview.view','analytics.users.view','analytics.learning.view',
          'analytics.tasks.view','analytics.content.view','analytics.engagement.view','analytics.marketing.view','analytics.export'
        ]) on conflict do nothing;
      elsif r.key = 'media_manager' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where p.code = any(array[
          'media.view','media.upload','media.delete','media.manage','content.view'
        ]) on conflict do nothing;
      elsif r.key = 'support_admin' then
        insert into admin_role_permissions(role_id, permission_code)
        select r.id, p.code from admin_permissions p where p.code = any(array[
          'communication.view','communication.announcements.manage','communication.notifications.send',
          'communication.support.manage','users.view'
        ]) on conflict do nothing;
      end if;
    end if;
  end loop;
end $$;

-- ============================================================================
-- 4) الحماية والأمان على الجداول الجديدة (RLS + grants)
-- ============================================================================
alter table admin_permissions enable row level security;
alter table admin_roles enable row level security;
alter table admin_role_permissions enable row level security;
alter table admin_members enable row level security;
alter table admin_user_permission_overrides enable row level security;
alter table admin_audit_logs enable row level security;
alter table platform_owner enable row level security;

revoke all on admin_permissions, admin_roles, admin_role_permissions, admin_members, admin_user_permission_overrides, admin_audit_logs, platform_owner from public, anon, authenticated;
grant select on admin_permissions, admin_roles, admin_role_permissions, admin_members, admin_user_permission_overrides, admin_audit_logs to authenticated;

-- ============================================================================
-- 5) الدوال الأساسية (مالك، صلاحيات فعلية، فحص صلاحية)
-- ============================================================================
create or replace function is_platform_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from platform_owner where user_id = auth.uid())
$$;

create or replace function admin_effective_permissions(p_user uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_member admin_members%rowtype;
  v_perms text[];
begin
  if p_user is null then return '{}'::text[]; end if;

  if exists(select 1 from platform_owner where user_id = p_user) then
    select coalesce(array_agg(code order by code), '{}'::text[]) into v_perms from admin_permissions;
    return v_perms;
  end if;

  select * into v_member from admin_members where user_id = p_user;
  if found then
    if v_member.status <> 'active' then return '{}'::text[]; end if;
    select coalesce(array_agg(distinct x order by x), '{}'::text[]) into v_perms
    from (
      select rp.permission_code as x from admin_role_permissions rp where rp.role_id = v_member.role_id
      union
      select o.permission_code as x from admin_user_permission_overrides o where o.user_id = p_user and o.effect = 'allow'
    ) q;
    v_perms := array(
      select p from unnest(v_perms) p
      where not exists(
        select 1 from admin_user_permission_overrides o
        where o.user_id = p_user and o.permission_code = p and o.effect = 'deny'
      )
    );
    return coalesce(v_perms, '{}'::text[]);
  end if;

  -- توافق قديم: حساب role='admin' قبل نظام الأدوار يُعامل كمسؤول كامل الصلاحيات
  if exists(select 1 from profiles where id = p_user and role = 'admin') then
    select coalesce(array_agg(code order by code), '{}'::text[]) into v_perms from admin_permissions;
    return v_perms;
  end if;

  return '{}'::text[];
end $$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_owner()
    or exists(select 1 from admin_members where user_id = auth.uid() and status = 'active')
    or (
      exists(select 1 from profiles where id = auth.uid() and role = 'admin')
      and not exists(select 1 from admin_members where user_id = auth.uid())
    )
$$;

create or replace function has_admin_permission(p_code text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_perms text[];
  v_group text;
begin
  if v_uid is null then return false; end if;
  if is_platform_owner() then return true; end if;
  if not is_admin() then return false; end if;
  if p_code is null or p_code = '' then return false; end if;

  v_perms := admin_effective_permissions(v_uid);
  if p_code = any(v_perms) then return true; end if;

  -- صلاحية group.manage تشمل كل صلاحيات المجموعة
  v_group := split_part(p_code, '.', 1);
  if (v_group || '.manage') = any(v_perms) then return true; end if;
  return false;
end $$;

create or replace function has_content_action(p_action text, p_area text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select has_admin_permission('content.' || coalesce(p_action, 'view'))
      or (p_area is not null and has_admin_permission('content.' || p_area || '.manage'))
$$;

grant execute on function is_platform_owner() to authenticated;
grant execute on function has_admin_permission(text) to authenticated;
grant execute on function has_content_action(text, text) to authenticated;
revoke all on function admin_effective_permissions(uuid) from public, anon, authenticated;

-- ============================================================================
-- 6) سجل التدقيق (إضافة فقط، غير قابل للتعديل/الحذف)
-- ============================================================================
create or replace function _admin_audit(
  p_actor uuid, p_action text, p_section text, p_target_type text, p_target_id text, p_target_label text,
  p_before jsonb, p_after jsonb, p_success boolean default true, p_error text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_username text;
  v_name text;
  v_email text;
begin
  if p_actor is not null then
    select username, full_name into v_username, v_name from profiles where id = p_actor;
    select email into v_email from auth.users where id = p_actor;
  end if;
  insert into admin_audit_logs(
    actor_id, actor_username, actor_full_name, actor_email,
    action, section, target_type, target_id, target_label,
    before_data, after_data, success, error_message
  ) values (
    p_actor, v_username, v_name, v_email,
    p_action, coalesce(p_section, 'admins'), p_target_type, p_target_id, left(p_target_label, 240),
    p_before, p_after, coalesce(p_success, true), p_error
  );
end $$;

create or replace function _admin_denied(
  p_action text, p_target_type text default null, p_target_id text default null,
  p_target_label text default null, p_error text default 'forbidden'
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_audit(auth.uid(), p_action, 'admins', p_target_type, p_target_id, p_target_label, null, null, false, p_error);
  return jsonb_build_object('ok', false, 'error', p_error);
end $$;

create or replace function _admin_audit_immutable() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'admin_audit_logs is append-only';
end $$;

drop trigger if exists admin_audit_immutable on admin_audit_logs;
create trigger admin_audit_immutable before update or delete on admin_audit_logs
for each row execute function _admin_audit_immutable();

create or replace function _admin_audit_row_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_row jsonb;
  v_id text;
  v_label text;
begin
  if v_actor is null or not is_admin() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then v_after := to_jsonb(new);
  elsif tg_op = 'UPDATE' then v_before := to_jsonb(old); v_after := to_jsonb(new);
  else v_before := to_jsonb(old); end if;
  v_row := coalesce(v_after, v_before);
  v_id := coalesce(v_row->>'id', v_row->>'task_id', v_row->>'room_id', v_row->>'level', v_row->>'code', v_row->>'user_id');
  v_label := left(coalesce(v_row->>'name_ar', v_row->>'title', v_row->>'slug', v_row->>'learner_name', v_row->>'code', v_row->>'id'), 200);
  perform _admin_audit(
    v_actor, coalesce(tg_argv[0], 'admin') || '.' || lower(tg_op), coalesce(tg_argv[0], 'admin'),
    tg_table_name, v_id, v_label, v_before, v_after, true, null
  );
  return coalesce(new, old);
end $$;

create or replace function _admin_guard_publish() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_area text := tg_argv[0];
  v_new boolean;
  v_old boolean;
  v_req text;
begin
  -- عمليات النظام/المigrations (بدون جلسة مستخدم) مسموحة
  if auth.uid() is null or not is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    v_new := coalesce(new.published, false);
    v_old := false;
  else
    v_new := coalesce(new.published, false);
    v_old := coalesce(old.published, false);
  end if;
  if v_new is distinct from v_old then
    v_req := case when v_new then 'content.publish' else 'content.unpublish' end;
    if not (has_admin_permission(v_req) or has_admin_permission('content.' || v_area || '.manage')) then
      raise exception 'forbidden: missing publish permission';
    end if;
  end if;
  return new;
end $$;

revoke all on function _admin_audit(uuid,text,text,text,text,text,jsonb,jsonb,boolean,text) from public, anon, authenticated;
revoke all on function _admin_denied(text,text,text,text,text) from public, anon, authenticated;
revoke all on function _admin_audit_immutable() from public, anon, authenticated;
revoke all on function _admin_audit_row_change() from public, anon, authenticated;
revoke all on function _admin_guard_publish() from public, anon, authenticated;

-- ============================================================================
-- 7) سياسات RLS الجديدة للجداول الجديدة
-- ============================================================================
drop policy if exists admin_permissions_read on admin_permissions;
create policy admin_permissions_read on admin_permissions for select to authenticated using (is_admin());

drop policy if exists admin_roles_read on admin_roles;
create policy admin_roles_read on admin_roles for select to authenticated using (
  is_admin() and (is_platform_owner() or has_admin_permission('admins.view') or has_admin_permission('admins.roles.manage'))
);

drop policy if exists admin_role_permissions_read on admin_role_permissions;
create policy admin_role_permissions_read on admin_role_permissions for select to authenticated using (
  is_admin() and (is_platform_owner() or has_admin_permission('admins.view') or has_admin_permission('admins.roles.manage'))
);

drop policy if exists admin_members_read on admin_members;
create policy admin_members_read on admin_members for select to authenticated using (
  is_platform_owner() or has_admin_permission('admins.view') or user_id = auth.uid()
);

drop policy if exists admin_overrides_read on admin_user_permission_overrides;
create policy admin_overrides_read on admin_user_permission_overrides for select to authenticated using (
  is_platform_owner() or has_admin_permission('admins.view') or user_id = auth.uid()
);

drop policy if exists admin_audit_read on admin_audit_logs;
create policy admin_audit_read on admin_audit_logs for select to authenticated using (
  is_platform_owner() or has_admin_permission('admins.audit.view')
);

-- platform_owner: لا سياسات ولا grants للعميل (يُقرأ فقط عبر الدوال security definer)

-- ============================================================================
-- 8) تحديث RLS لجداول المحتوى الحالية
-- ============================================================================
do $$
declare rec record;
begin
  for rec in
    select * from (values
      ('domains', 'paths'),
      ('specializations', 'paths'),
      ('paths', 'paths'),
      ('modules', 'paths'),
      ('module_paths', 'paths'),
      ('rooms', 'rooms'),
      ('room_prereqs', 'rooms'),
      ('tasks', 'tasks'),
      ('task_answers', 'tasks'),
      ('task_questions', 'tasks'),
      ('task_question_answers', 'tasks'),
      ('levels', 'levels')
    ) v(tbl, area)
  loop
    execute format('drop policy if exists admin_all on %I', rec.tbl);
    execute format('drop policy if exists admin_module_paths on %I', rec.tbl);
    execute format('drop policy if exists %I on %I', 'admin_sel_' || rec.tbl, rec.tbl);
    execute format('drop policy if exists %I on %I', 'admin_ins_' || rec.tbl, rec.tbl);
    execute format('drop policy if exists %I on %I', 'admin_upd_' || rec.tbl, rec.tbl);
    execute format('drop policy if exists %I on %I', 'admin_del_' || rec.tbl, rec.tbl);
    execute format('create policy %I on %I for select to authenticated using (has_content_action(%L, %L))',
      'admin_sel_' || rec.tbl, rec.tbl, 'view', rec.area);
    execute format('create policy %I on %I for insert to authenticated with check (has_content_action(%L, %L))',
      'admin_ins_' || rec.tbl, rec.tbl, 'create', rec.area);
    execute format('create policy %I on %I for update to authenticated using (has_content_action(%L, %L)) with check (has_content_action(%L, %L))',
      'admin_upd_' || rec.tbl, rec.tbl, 'edit', rec.area, 'edit', rec.area);
    execute format('create policy %I on %I for delete to authenticated using (has_content_action(%L, %L))',
      'admin_del_' || rec.tbl, rec.tbl, 'delete', rec.area);
  end loop;
end $$;

grant select, insert, update, delete on domains, specializations, paths, modules, module_paths, rooms, room_prereqs, tasks, task_answers, task_questions, task_question_answers, levels to authenticated;

-- الشارات
drop policy if exists admin_badges on badges;
drop policy if exists admin_badges_sel on badges;
drop policy if exists admin_badges_ins on badges;
drop policy if exists admin_badges_upd on badges;
drop policy if exists admin_badges_del on badges;
create policy admin_badges_sel on badges for select to authenticated using (has_admin_permission('achievements.view') or has_admin_permission('achievements.badges.manage'));
create policy admin_badges_ins on badges for insert to authenticated with check (has_admin_permission('achievements.badges.manage'));
create policy admin_badges_upd on badges for update to authenticated using (has_admin_permission('achievements.badges.manage')) with check (has_admin_permission('achievements.badges.manage'));
create policy admin_badges_del on badges for delete to authenticated using (has_admin_permission('achievements.badges.manage'));
grant select, insert, update, delete on badges to authenticated;

-- الشهادات
drop policy if exists admin_certs on certificates;
drop policy if exists admin_certs_sel on certificates;
drop policy if exists admin_certs_upd on certificates;
drop policy if exists admin_certs_del on certificates;
create policy admin_certs_sel on certificates for select to authenticated using (
  user_id = auth.uid() or has_admin_permission('achievements.view') or has_admin_permission('achievements.certificates.manage')
);
create policy admin_certs_upd on certificates for update to authenticated using (has_admin_permission('achievements.certificates.manage')) with check (has_admin_permission('achievements.certificates.manage'));
create policy admin_certs_del on certificates for delete to authenticated using (has_admin_permission('achievements.certificates.manage'));

-- إعدادات تصميم الشهادات
drop policy if exists cert_settings_admin on certificate_settings;
drop policy if exists cert_settings_admin_write on certificate_settings;
create policy cert_settings_admin_write on certificate_settings for all to authenticated
  using (has_admin_permission('settings.certificates.manage'))
  with check (has_admin_permission('settings.certificates.manage'));

-- سجل النقاط (عرض إداري)
drop policy if exists admin_read_ledger on score_ledger;
create policy admin_read_ledger on score_ledger for select to authenticated using (has_admin_permission('users.view'));

-- تقييمات الغرف وآراء المتعلمين (عرض إداري)
drop policy if exists "read own room ratings" on room_ratings;
create policy "read own room ratings" on room_ratings for select to authenticated
  using (user_id = auth.uid() or has_content_action('view', 'rooms'));

drop policy if exists "read own room feedback" on room_feedback;
create policy "read own room feedback" on room_feedback for select to authenticated
  using (user_id = auth.uid() or has_content_action('view', 'rooms'));

-- أحداث التحليلات
drop policy if exists admin_read_analytics on analytics_events;
create policy admin_read_analytics on analytics_events for select to authenticated using (has_admin_permission('analytics.view'));

-- ============================================================================
-- 9) Triggers: حراسة النشر + تدقيق تغييرات المحتوى
-- ============================================================================
do $$
declare rec record;
begin
  for rec in
    select * from (values
      ('domains', 'paths'), ('specializations', 'paths'), ('paths', 'paths'), ('modules', 'paths'), ('rooms', 'rooms')
    ) v(tbl, area)
  loop
    execute format('drop trigger if exists admin_guard_publish on %I', rec.tbl);
    execute format('create trigger admin_guard_publish before insert or update on %I for each row execute function _admin_guard_publish(%L)', rec.tbl, rec.area);
  end loop;

  for rec in
    select * from (values
      ('domains','content'), ('specializations','content'), ('paths','content'), ('modules','content'), ('module_paths','content'),
      ('rooms','content'), ('room_prereqs','content'), ('tasks','content'), ('task_answers','content'),
      ('task_questions','content'), ('task_question_answers','content'), ('levels','content'),
      ('badges','achievements'), ('certificates','achievements'), ('certificate_settings','settings')
    ) v(tbl, section)
  loop
    execute format('drop trigger if exists admin_audit_change on %I', rec.tbl);
    execute format('create trigger admin_audit_change after insert or update or delete on %I for each row execute function _admin_audit_row_change(%L)', rec.tbl, rec.section);
  end loop;
end $$;

-- ============================================================================
-- 10) تحديث الدوال الإدارية الحالية لتفحص الصلاحيات الدقيقة
-- ============================================================================
create or replace function recalc_levels() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_content_action('edit', 'levels') then raise exception 'forbidden'; end if;
  update profiles set level = coalesce((select max(level) from levels where min_xp <= profiles.xp), 1);
end $$;
revoke execute on function recalc_levels() from public, anon;
grant execute on function recalc_levels() to authenticated;

create or replace function recheck_badges() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not has_admin_permission('achievements.badges.manage') then raise exception 'forbidden'; end if;
  for r in select id from profiles loop
    n := n + jsonb_array_length(_award_badges(r.id));
  end loop;
  return n;
end $$;
revoke execute on function recheck_badges() from public, anon;
grant execute on function recheck_badges() to authenticated;

create or replace function reset_all_progress() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int;
  n_certs int; n_profiles int; n_questions int; n_saved int; n_follows int;
begin
  if not has_admin_permission('settings.reset_progress') then raise exception 'forbidden'; end if;
  delete from question_attempts;
  delete from task_main_passes;
  delete from question_completions; get diagnostics n_questions = row_count;
  delete from attempts;          get diagnostics n_attempts = row_count;
  delete from task_completions;  get diagnostics n_completions = row_count;
  delete from room_joins;        get diagnostics n_joins = row_count;
  delete from score_ledger;      get diagnostics n_ledger = row_count;
  delete from activity_days;     get diagnostics n_activity = row_count;
  delete from user_badges;       get diagnostics n_badges = row_count;
  delete from certificates;      get diagnostics n_certs = row_count;
  delete from saved_rooms;       get diagnostics n_saved = row_count;
  delete from follows;           get diagnostics n_follows = row_count;
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  perform _admin_audit(auth.uid(), 'settings.reset_progress', 'settings', 'platform', null, 'reset_all_progress', null,
    jsonb_build_object('learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
      'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs,
      'questions', n_questions, 'saved_rooms', n_saved, 'follows', n_follows), true, null);
  return jsonb_build_object(
    'learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
    'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs,
    'questions', n_questions, 'saved_rooms', n_saved, 'follows', n_follows);
end $$;
revoke execute on function reset_all_progress() from public, anon;
grant execute on function reset_all_progress() to authenticated;

create or replace function room_ratings_report() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  res jsonb;
begin
  if not has_content_action('view', 'rooms') then raise exception 'forbidden'; end if;

  select jsonb_build_object(
    'summary', coalesce((
      select jsonb_agg(jsonb_build_object(
        'room_id', r.id,
        'title', r.title,
        'slug', r.slug,
        'published', r.published,
        'count', s.n,
        'average', s.average,
        'promoters', s.promoters,
        'detractors', s.detractors,
        'last_at', s.last_at,
        'distribution', coalesce(d.dist, '{}'::jsonb)
      ) order by s.n desc, s.average desc, r.title)
      from (
        select room_id,
               count(*)::int as n,
               round(avg(score), 2) as average,
               count(*) filter (where score >= 9)::int as promoters,
               count(*) filter (where score <= 6)::int as detractors,
               max(updated_at) as last_at
        from room_ratings
        group by room_id
      ) s
      join rooms r on r.id = s.room_id
      left join (
        select room_id, jsonb_object_agg(score::text, c) as dist
        from (
          select room_id, score, count(*)::int as c
          from room_ratings
          group by room_id, score
        ) x
        group by room_id
      ) d on d.room_id = s.room_id
    ), '[]'::jsonb),
    'ratings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', rr.user_id,
        'room_id', rr.room_id,
        'score', rr.score,
        'created_at', rr.created_at,
        'updated_at', rr.updated_at,
        'room_title', r.title,
        'username', pr.username,
        'full_name', pr.full_name
      ) order by rr.updated_at desc)
      from room_ratings rr
      join rooms r on r.id = rr.room_id
      left join profiles pr on pr.id = rr.user_id
    ), '[]'::jsonb)
  ) into res;

  return res;
end $$;
revoke execute on function room_ratings_report() from public, anon;
grant execute on function room_ratings_report() to authenticated;

create or replace function analytics_report(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_totals jsonb;
  v_daily jsonb;
  v_sources jsonb;
  v_campaigns jsonb;
  v_devices jsonb;
  v_top_pages jsonb;
  v_recent jsonb;
begin
  if not has_admin_permission('analytics.view') then
    raise exception 'forbidden';
  end if;

  select jsonb_build_object(
    'visitors', count(distinct visitor_id),
    'signed_in_users', count(distinct user_id) filter (where user_id is not null),
    'total_profiles', (select count(*) from profiles),
    'page_views', count(*) filter (where event_name = 'page_view'),
    'sign_ups', count(*) filter (where event_name = 'sign_up'),
    'logins', count(*) filter (where event_name = 'login'),
    'room_joins', count(*) filter (where event_name = 'room_join'),
    'room_completes', count(*) filter (where event_name = 'room_complete'),
    'lab_completes', count(*) filter (where event_name = 'lab_complete'),
    'certificates', count(*) filter (where event_name = 'certificate_issue')
  )
  into v_totals
  from analytics_events
  where created_at >= v_since;

  select coalesce(jsonb_agg(row_to_json(d) order by d.day), '[]'::jsonb)
  into v_daily
  from (
    select
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD') as day,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'page_view') as page_views,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_join') as room_joins
    from analytics_events
    where created_at >= v_since
    group by 1
  ) d;

  select coalesce(jsonb_agg(row_to_json(s) order by s.visitors desc), '[]'::jsonb)
  into v_sources
  from (
    select
      coalesce(nullif(utm_source, ''), nullif(referrer, ''), 'مباشر (Direct)') as source,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_join') as room_joins
    from analytics_events
    where created_at >= v_since
    group by 1
    order by visitors desc
    limit 12
  ) s;

  select coalesce(jsonb_agg(row_to_json(c) order by c.visitors desc), '[]'::jsonb)
  into v_campaigns
  from (
    select
      utm_campaign as campaign,
      coalesce(nullif(utm_source, ''), 'غير محدد') as source,
      coalesce(nullif(utm_medium, ''), '—') as medium,
      count(distinct visitor_id) as visitors,
      count(*) filter (where event_name = 'sign_up') as sign_ups,
      count(*) filter (where event_name = 'room_complete') as room_completes
    from analytics_events
    where created_at >= v_since and nullif(utm_campaign, '') is not null
    group by 1, 2, 3
    order by visitors desc
    limit 12
  ) c;

  select coalesce(jsonb_agg(row_to_json(dv) order by dv.visitors desc), '[]'::jsonb)
  into v_devices
  from (
    select
      coalesce(device, 'unknown') as device,
      count(distinct visitor_id) as visitors
    from analytics_events
    where created_at >= v_since
    group by 1
  ) dv;

  select coalesce(jsonb_agg(row_to_json(tp) order by tp.views desc), '[]'::jsonb)
  into v_top_pages
  from (
    select
      path,
      count(*) as views,
      count(distinct visitor_id) as visitors
    from analytics_events
    where created_at >= v_since and event_name = 'page_view' and nullif(path, '') is not null
    group by 1
    order by views desc
    limit 10
  ) tp;

  select coalesce(jsonb_agg(row_to_json(rc) order by rc.created_at desc), '[]'::jsonb)
  into v_recent
  from (
    select
      e.id,
      e.event_name,
      e.path,
      e.utm_source,
      e.utm_campaign,
      e.device,
      e.meta,
      e.created_at,
      p.username,
      p.full_name
    from analytics_events e
    left join profiles p on p.id = e.user_id
    where e.created_at >= v_since
    order by e.created_at desc
    limit 40
  ) rc;

  return jsonb_build_object(
    'days', v_days,
    'totals', coalesce(v_totals, '{}'::jsonb),
    'daily', v_daily,
    'sources', v_sources,
    'campaigns', v_campaigns,
    'devices', v_devices,
    'top_pages', v_top_pages,
    'recent', v_recent
  );
end $$;
revoke execute on function analytics_report(int) from public, anon;
grant execute on function analytics_report(int) to authenticated;

-- ============================================================================
-- 11) دوال الإدارة الجديدة
-- ============================================================================
create or replace function _admin_validate_perm_codes(p_codes text[]) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_codes is null or cardinality(p_codes) = 0 then null
    when exists(select 1 from unnest(p_codes) c where not exists(select 1 from admin_permissions p where p.code = c)) then 'invalid_permission'
    else null
  end
$$;

create or replace function _admin_can_grant_codes(p_codes text[], p_actor uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_codes is null or cardinality(p_codes) = 0 then null
    when exists(
      select 1 from admin_permissions p
      where p.code = any(p_codes) and p.owner_only
    ) and not exists(select 1 from platform_owner po where po.user_id = p_actor) then 'owner_required'
    when not exists(select 1 from platform_owner po where po.user_id = p_actor)
      and exists(
        select 1 from unnest(p_codes) c
        where not (c = any(admin_effective_permissions(p_actor)))
      ) then 'permission_escalation'
    else null
  end
$$;

revoke all on function _admin_validate_perm_codes(text[]) from public, anon, authenticated;
revoke all on function _admin_can_grant_codes(text[], uuid) from public, anon, authenticated;

create or replace function get_admin_context() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_owner boolean;
  v_admin boolean;
  v_member admin_members%rowtype;
  v_has_member boolean;
  v_role jsonb;
  v_perms text[];
begin
  if uid is null then
    return jsonb_build_object(
      'user_id', null, 'is_admin', false, 'is_owner', false, 'is_legacy', false,
      'status', 'none', 'role', null, 'permissions', '[]'::jsonb,
      'role_permissions', '[]'::jsonb, 'allow', '[]'::jsonb, 'deny', '[]'::jsonb
    );
  end if;
  v_owner := is_platform_owner();
  v_admin := is_admin();
  select * into v_member from admin_members where user_id = uid;
  v_has_member := found;
  v_perms := admin_effective_permissions(uid);

  if v_owner then
    v_role := jsonb_build_object('id', null, 'key', 'platform_owner', 'name_ar', 'مالك المنصة', 'name_en', 'Platform Owner');
  elsif v_has_member then
    select jsonb_build_object('id', r.id, 'key', r.key, 'name_ar', r.name_ar, 'name_en', r.name_en)
      into v_role from admin_roles r where r.id = v_member.role_id;
    v_role := coalesce(v_role, jsonb_build_object('id', null, 'key', 'no_role', 'name_ar', 'بدون دور', 'name_en', 'No Role'));
  elsif v_admin then
    v_role := jsonb_build_object('id', null, 'key', 'legacy_admin', 'name_ar', 'مسؤول قديم (صلاحيات كاملة)', 'name_en', 'Legacy Admin');
  end if;

  return jsonb_build_object(
    'user_id', uid,
    'is_admin', v_admin,
    'is_owner', v_owner,
    'is_legacy', (not v_owner and not v_has_member and v_admin),
    'status', case when v_owner then 'active' when v_has_member then v_member.status when v_admin then 'active' else 'none' end,
    'role', v_role,
    'role_permissions', to_jsonb(coalesce((
      select array_agg(rp.permission_code order by rp.permission_code) from admin_role_permissions rp where rp.role_id = v_member.role_id
    ), '{}'::text[])),
    'allow', to_jsonb(coalesce((
      select array_agg(o.permission_code order by o.permission_code) from admin_user_permission_overrides o where o.user_id = uid and o.effect = 'allow'
    ), '{}'::text[])),
    'deny', to_jsonb(coalesce((
      select array_agg(o.permission_code order by o.permission_code) from admin_user_permission_overrides o where o.user_id = uid and o.effect = 'deny'
    ), '{}'::text[])),
    'permissions', to_jsonb(v_perms)
  );
end $$;

create or replace function admin_management_overview() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not (is_platform_owner() or has_admin_permission('admins.view')) then
    return _admin_denied('admin.overview', null, null, null, 'forbidden');
  end if;

  with base as (
    select
      p.id as user_id, p.username, p.full_name, p.avatar_url, p.created_at as profile_created_at,
      (select u.email from auth.users u where u.id = p.id) as email,
      (select nullif(to_jsonb(u)->>'last_sign_in_at', '')::timestamptz from auth.users u where u.id = p.id) as auth_last_login,
      m.role_id, m.status as member_status, m.notes, m.created_at as added_at,
      (po.user_id is not null) as is_owner,
      r.key as role_key, r.name_ar as role_name_ar, r.name_en as role_name_en
    from profiles p
    left join platform_owner po on po.user_id = p.id
    left join admin_members m on m.user_id = p.id
    left join admin_roles r on r.id = m.role_id
    where po.user_id is not null or m.user_id is not null or p.role = 'admin'
  )
  select jsonb_build_object(
    'ok', true,
    'kpis', (
      select jsonb_build_object(
        'total', count(*),
        'active', count(*) filter (where (is_owner) or (member_status = 'active') or (member_status is null)),
        'suspended', count(*) filter (where member_status = 'suspended'),
        'last_activity', (select max(created_at) from admin_audit_logs)
      ) from base
    ),
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', b.user_id,
        'username', b.username,
        'full_name', b.full_name,
        'avatar_url', b.avatar_url,
        'email', b.email,
        'is_owner', b.is_owner,
        'status', case when b.is_owner then 'active' when b.member_status is null then 'active' else b.member_status end,
        'is_legacy', (not b.is_owner and b.role_id is null and b.member_status is null),
        'role', case
          when b.is_owner then jsonb_build_object('id', null, 'key', 'platform_owner', 'name_ar', 'مالك المنصة', 'name_en', 'Platform Owner')
          when b.role_id is null then jsonb_build_object('id', null, 'key', 'legacy_admin', 'name_ar', 'مسؤول قديم (صلاحيات كاملة)', 'name_en', 'Legacy Admin')
          else jsonb_build_object('id', b.role_id, 'key', b.role_key, 'name_ar', b.role_name_ar, 'name_en', b.role_name_en)
        end,
        'notes', b.notes,
        'added_at', coalesce(b.added_at, b.profile_created_at),
        'last_login', coalesce(b.auth_last_login, (select max(l.created_at) from admin_audit_logs l where l.actor_id = b.user_id)),
        'operations_count', (select count(*) from admin_audit_logs l where l.actor_id = b.user_id),
        'permissions', to_jsonb(admin_effective_permissions(b.user_id)),
        'role_permissions', to_jsonb(coalesce((
          select array_agg(rp.permission_code order by rp.permission_code) from admin_role_permissions rp where rp.role_id = b.role_id
        ), '{}'::text[])),
        'allow', to_jsonb(coalesce((
          select array_agg(o.permission_code order by o.permission_code) from admin_user_permission_overrides o where o.user_id = b.user_id and o.effect = 'allow'
        ), '{}'::text[])),
        'deny', to_jsonb(coalesce((
          select array_agg(o.permission_code order by o.permission_code) from admin_user_permission_overrides o where o.user_id = b.user_id and o.effect = 'deny'
        ), '{}'::text[])),
        'has_member_row', (b.role_id is not null or b.member_status is not null)
      ) order by
        case when b.is_owner then 0 when b.member_status = 'suspended' then 2 else 1 end,
        coalesce(b.added_at, b.profile_created_at), b.username)
      from base b
    ), '[]'::jsonb),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'key', r.key,
        'name_ar', r.name_ar,
        'name_en', r.name_en,
        'description', r.description,
        'is_system', r.is_system,
        'permissions', coalesce((
          select jsonb_agg(rp.permission_code order by p2.sort_order, rp.permission_code)
          from admin_role_permissions rp join admin_permissions p2 on p2.code = rp.permission_code
          where rp.role_id = r.id
        ), '[]'::jsonb),
        'assigned_count', (select count(*) from admin_members m2 where m2.role_id = r.id),
        'assigned_admins', coalesce((
          select jsonb_agg(jsonb_build_object('user_id', p3.id, 'username', p3.username, 'full_name', p3.full_name, 'status', m2.status) order by p3.username)
          from admin_members m2 join profiles p3 on p3.id = m2.user_id
          where m2.role_id = r.id
        ), '[]'::jsonb),
        'created_at', r.created_at,
        'updated_at', r.updated_at
      ) order by r.is_system desc, r.name_ar)
      from admin_roles r
    ), '[]'::jsonb),
    'permissions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', p.code, 'group_key', p.group_key, 'group_label_ar', p.group_label_ar,
        'label_ar', p.label_ar, 'description_ar', p.description_ar,
        'action', p.action, 'owner_only', p.owner_only, 'sort_order', p.sort_order
      ) order by p.sort_order, p.code)
      from admin_permissions p
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end $$;

create or replace function admin_search_users(p_query text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
begin
  if not (is_platform_owner() or has_admin_permission('admins.create') or has_admin_permission('admins.edit')) then
    return _admin_denied('admin.search_users', 'profiles', null, left(v_q, 100), 'forbidden');
  end if;
  if length(v_q) < 2 then
    return jsonb_build_object('ok', true, 'users', '[]'::jsonb);
  end if;
  return jsonb_build_object('ok', true, 'users', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
      'email', u.email, 'created_at', p.created_at,
      'is_admin', (
        exists(select 1 from admin_members m where m.user_id = p.id)
        or exists(select 1 from platform_owner po where po.user_id = p.id)
        or p.role = 'admin'
      )
    ) order by p.username)
    from profiles p left join auth.users u on u.id = p.id
    where p.username ilike '%' || v_q || '%'
       or coalesce(p.full_name, '') ilike '%' || v_q || '%'
       or coalesce(u.email, '') ilike '%' || v_q || '%'
    limit 20
  ), '[]'::jsonb));
end $$;

create or replace function admin_add_member(
  p_user_id uuid, p_role_id uuid, p_allow text[] default '{}', p_deny text[] default '{}', p_notes text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_username text;
  v_role_key text;
  v_role_name text;
  v_allow text[];
  v_deny text[];
  v_role_perms text[];
  v_requested text[];
  v_err text;
  v_after jsonb;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.create')) then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, null, 'forbidden');
  end if;
  if p_user_id is null or p_role_id is null then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, null, 'invalid_input');
  end if;

  select username into v_username from profiles where id = p_user_id;
  if not found then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, null, 'user_not_found');
  end if;
  if exists(select 1 from admin_members where user_id = p_user_id)
     or exists(select 1 from platform_owner where user_id = p_user_id) then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, v_username, 'already_admin');
  end if;

  select key, name_ar into v_role_key, v_role_name from admin_roles where id = p_role_id;
  if not found then
    return _admin_denied('admin.add_member', 'role', p_role_id::text, v_username, 'role_not_found');
  end if;
  if v_role_key = 'super_admin' and not is_platform_owner() then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, v_username, 'owner_required');
  end if;

  v_allow := array(select distinct x from unnest(coalesce(p_allow, '{}'::text[])) x where x is not null and x <> '');
  v_deny := array(select distinct x from unnest(coalesce(p_deny, '{}'::text[])) x where x is not null and x <> '');
  v_err := _admin_validate_perm_codes(v_allow || v_deny);
  if v_err is not null then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, v_username, v_err);
  end if;
  if exists(select 1 from unnest(v_allow) a where a = any(v_deny)) then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, v_username, 'conflicting_overrides');
  end if;

  select coalesce(array_agg(permission_code), '{}'::text[]) into v_role_perms from admin_role_permissions where role_id = p_role_id;
  v_requested := array(select distinct x from unnest(v_role_perms || v_allow) x);
  v_err := _admin_can_grant_codes(v_requested, v_actor);
  if v_err is not null then
    return _admin_denied('admin.add_member', 'profile', p_user_id::text, v_username, v_err);
  end if;

  insert into admin_members(user_id, role_id, status, notes, created_by, updated_at)
  values (p_user_id, p_role_id, 'active', nullif(btrim(coalesce(p_notes, '')), ''), v_actor, now());

  if cardinality(v_allow) > 0 then
    insert into admin_user_permission_overrides(user_id, permission_code, effect, created_by)
    select p_user_id, code, 'allow', v_actor from unnest(v_allow) code;
  end if;
  if cardinality(v_deny) > 0 then
    insert into admin_user_permission_overrides(user_id, permission_code, effect, created_by)
    select p_user_id, code, 'deny', v_actor from unnest(v_deny) code;
  end if;

  update profiles set role = 'admin' where id = p_user_id;

  v_after := jsonb_build_object(
    'role_id', p_role_id, 'role_key', v_role_key, 'status', 'active',
    'allow', to_jsonb(v_allow), 'deny', to_jsonb(v_deny), 'notes', nullif(btrim(coalesce(p_notes, '')), ''),
    'permissions', to_jsonb(admin_effective_permissions(p_user_id))
  );
  perform _admin_audit(v_actor, 'admin.add_member', 'admins', 'profile', p_user_id::text, v_username, null, v_after, true, null);
  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'effective_permissions', to_jsonb(admin_effective_permissions(p_user_id)));
end $$;

create or replace function admin_update_member(
  p_user_id uuid, p_role_id uuid, p_allow text[] default '{}', p_deny text[] default '{}', p_notes text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_username text;
  v_member admin_members%rowtype;
  v_role_key text;
  v_old_role_key text;
  v_allow text[];
  v_deny text[];
  v_role_perms text[];
  v_requested text[];
  v_err text;
  v_before jsonb;
  v_after jsonb;
  v_actor_perms text[];
  v_has_member boolean;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.edit')) then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, null, 'forbidden');
  end if;
  if p_user_id is null or p_role_id is null then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, null, 'invalid_input');
  end if;
  if exists(select 1 from platform_owner where user_id = p_user_id) then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, null, 'owner_protected');
  end if;
  if p_user_id = v_actor and not is_platform_owner() then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, null, 'cannot_modify_self');
  end if;

  select username into v_username from profiles where id = p_user_id;
  if not found then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, null, 'user_not_found');
  end if;

  select * into v_member from admin_members where user_id = p_user_id;
  v_has_member := found;
  if not is_platform_owner() then
    v_actor_perms := admin_effective_permissions(v_actor);
    if v_has_member then
      if v_member.role_id is not null then
        select key into v_old_role_key from admin_roles where id = v_member.role_id;
        if v_old_role_key = 'super_admin' then
          return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, 'owner_required');
        end if;
      end if;
    end if;
    if exists(
      select 1 from unnest(admin_effective_permissions(p_user_id)) c
      where not (c = any(v_actor_perms))
    ) then
      return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, 'insufficient_authority');
    end if;
  end if;

  select key into v_role_key from admin_roles where id = p_role_id;
  if not found then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, 'role_not_found');
  end if;
  if v_role_key = 'super_admin' and not is_platform_owner() then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, 'owner_required');
  end if;

  v_allow := array(select distinct x from unnest(coalesce(p_allow, '{}'::text[])) x where x is not null and x <> '');
  v_deny := array(select distinct x from unnest(coalesce(p_deny, '{}'::text[])) x where x is not null and x <> '');
  v_err := _admin_validate_perm_codes(v_allow || v_deny);
  if v_err is not null then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, v_err);
  end if;
  if exists(select 1 from unnest(v_allow) a where a = any(v_deny)) then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, 'conflicting_overrides');
  end if;

  select coalesce(array_agg(permission_code), '{}'::text[]) into v_role_perms from admin_role_permissions where role_id = p_role_id;
  v_requested := array(select distinct x from unnest(v_role_perms || v_allow) x);
  v_err := _admin_can_grant_codes(v_requested, v_actor);
  if v_err is not null then
    return _admin_denied('admin.update_member', 'profile', p_user_id::text, v_username, v_err);
  end if;

  v_before := jsonb_build_object(
    'role_id', v_member.role_id, 'status', v_member.status, 'notes', v_member.notes,
    'allow', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_user_permission_overrides where user_id = p_user_id and effect = 'allow'), '{}'::text[])),
    'deny', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_user_permission_overrides where user_id = p_user_id and effect = 'deny'), '{}'::text[])),
    'permissions', to_jsonb(admin_effective_permissions(p_user_id))
  );

  if v_has_member then
    update admin_members set role_id = p_role_id, notes = nullif(btrim(coalesce(p_notes, '')), ''), updated_at = now() where user_id = p_user_id;
  else
    -- تحويل مسؤول قديم (legacy) إلى عضوية مُدارة (للمالك فقط عملياً)
    insert into admin_members(user_id, role_id, status, notes, created_by, updated_at)
    values (p_user_id, p_role_id, 'active', nullif(btrim(coalesce(p_notes, '')), ''), v_actor, now());
  end if;
  delete from admin_user_permission_overrides where user_id = p_user_id;
  if cardinality(v_allow) > 0 then
    insert into admin_user_permission_overrides(user_id, permission_code, effect, created_by)
    select p_user_id, code, 'allow', v_actor from unnest(v_allow) code;
  end if;
  if cardinality(v_deny) > 0 then
    insert into admin_user_permission_overrides(user_id, permission_code, effect, created_by)
    select p_user_id, code, 'deny', v_actor from unnest(v_deny) code;
  end if;
  update profiles set role = 'admin' where id = p_user_id;

  v_after := jsonb_build_object(
    'role_id', p_role_id, 'role_key', v_role_key, 'status', coalesce(v_member.status, 'active'),
    'notes', nullif(btrim(coalesce(p_notes, '')), ''),
    'allow', to_jsonb(v_allow), 'deny', to_jsonb(v_deny),
    'permissions', to_jsonb(admin_effective_permissions(p_user_id))
  );
  perform _admin_audit(v_actor, 'admin.update_member', 'admins', 'profile', p_user_id::text, v_username, v_before, v_after, true, null);
  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'effective_permissions', to_jsonb(admin_effective_permissions(p_user_id)));
end $$;

create or replace function admin_set_member_status(p_user_id uuid, p_status text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_username text;
  v_member admin_members%rowtype;
  v_role_key text;
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.suspend')) then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, null, 'forbidden');
  end if;
  if p_status not in ('active', 'suspended') then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, null, 'invalid_status');
  end if;
  if p_user_id is null then
    return _admin_denied('admin.set_member_status', 'profile', null, null, 'invalid_input');
  end if;
  if exists(select 1 from platform_owner where user_id = p_user_id) then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, null, 'owner_protected');
  end if;
  if p_user_id = v_actor then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, null, 'cannot_modify_self');
  end if;

  select username into v_username from profiles where id = p_user_id;
  if not found then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, null, 'user_not_found');
  end if;
  select * into v_member from admin_members where user_id = p_user_id;
  if not found then
    return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, v_username, 'member_not_found');
  end if;
  if not is_platform_owner() then
    if v_member.role_id is not null then
      select key into v_role_key from admin_roles where id = v_member.role_id;
      if v_role_key = 'super_admin' then
        return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, v_username, 'owner_required');
      end if;
    end if;
    if exists(
      select 1 from unnest(admin_effective_permissions(p_user_id)) c
      where not (c = any(admin_effective_permissions(v_actor)))
    ) then
      return _admin_denied('admin.set_member_status', 'profile', p_user_id::text, v_username, 'insufficient_authority');
    end if;
  end if;
  if v_member.status = p_status then
    return jsonb_build_object('ok', true, 'user_id', p_user_id, 'status', p_status);
  end if;

  v_before := jsonb_build_object('status', v_member.status, 'permissions', to_jsonb(admin_effective_permissions(p_user_id)));
  update admin_members
    set status = p_status,
        updated_at = now(),
        suspended_at = case when p_status = 'suspended' then now() else null end,
        suspended_by = case when p_status = 'suspended' then v_actor else null end
    where user_id = p_user_id;
  update profiles set role = case when p_status = 'suspended' then 'learner' else 'admin' end where id = p_user_id;
  v_after := jsonb_build_object('status', p_status, 'permissions', to_jsonb(admin_effective_permissions(p_user_id)));
  perform _admin_audit(
    v_actor, case when p_status = 'suspended' then 'admin.suspend_member' else 'admin.reactivate_member' end,
    'admins', 'profile', p_user_id::text, v_username, v_before, v_after, true, null
  );
  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'status', p_status);
end $$;

create or replace function admin_remove_member(p_user_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_username text;
  v_member admin_members%rowtype;
  v_role_key text;
  v_before jsonb;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.delete')) then
    return _admin_denied('admin.remove_member', 'profile', p_user_id::text, null, 'forbidden');
  end if;
  if p_user_id is null then
    return _admin_denied('admin.remove_member', 'profile', null, null, 'invalid_input');
  end if;
  if exists(select 1 from platform_owner where user_id = p_user_id) then
    return _admin_denied('admin.remove_member', 'profile', p_user_id::text, null, 'owner_protected');
  end if;
  if p_user_id = v_actor then
    return _admin_denied('admin.remove_member', 'profile', p_user_id::text, null, 'cannot_modify_self');
  end if;
  select username into v_username from profiles where id = p_user_id;
  if not found then
    return _admin_denied('admin.remove_member', 'profile', p_user_id::text, null, 'user_not_found');
  end if;
  select * into v_member from admin_members where user_id = p_user_id;
  if not found then
    return _admin_denied('admin.remove_member', 'profile', p_user_id::text, v_username, 'member_not_found');
  end if;
  if not is_platform_owner() then
    if v_member.role_id is not null then
      select key into v_role_key from admin_roles where id = v_member.role_id;
      if v_role_key = 'super_admin' then
        return _admin_denied('admin.remove_member', 'profile', p_user_id::text, v_username, 'owner_required');
      end if;
    end if;
    if exists(
      select 1 from unnest(admin_effective_permissions(p_user_id)) c
      where not (c = any(admin_effective_permissions(v_actor)))
    ) then
      return _admin_denied('admin.remove_member', 'profile', p_user_id::text, v_username, 'insufficient_authority');
    end if;
  end if;

  v_before := jsonb_build_object(
    'role_id', v_member.role_id, 'status', v_member.status,
    'allow', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_user_permission_overrides where user_id = p_user_id and effect = 'allow'), '{}'::text[])),
    'deny', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_user_permission_overrides where user_id = p_user_id and effect = 'deny'), '{}'::text[]))
  );
  delete from admin_user_permission_overrides where user_id = p_user_id;
  delete from admin_members where user_id = p_user_id;
  update profiles set role = 'learner' where id = p_user_id;
  perform _admin_audit(v_actor, 'admin.remove_member', 'admins', 'profile', p_user_id::text, v_username, v_before,
    jsonb_build_object('status', 'removed'), true, null);
  return jsonb_build_object('ok', true, 'user_id', p_user_id);
end $$;

create or replace function admin_save_role(
  p_role_id uuid, p_key text, p_name_ar text, p_name_en text, p_description text, p_permissions text[]
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_role admin_roles%rowtype;
  v_key text;
  v_name text;
  v_codes text[];
  v_err text;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_created boolean;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.roles.manage')) then
    return _admin_denied('role.save', 'role', p_role_id::text, p_name_ar, 'forbidden');
  end if;
  v_name := btrim(coalesce(p_name_ar, ''));
  if v_name = '' then
    return _admin_denied('role.save', 'role', p_role_id::text, null, 'invalid_input');
  end if;
  v_codes := array(select distinct x from unnest(coalesce(p_permissions, '{}'::text[])) x where x is not null and x <> '');
  v_err := _admin_validate_perm_codes(v_codes);
  if v_err is not null then
    return _admin_denied('role.save', 'role', p_role_id::text, v_name, v_err);
  end if;
  v_err := _admin_can_grant_codes(v_codes, v_actor);
  if v_err is not null then
    return _admin_denied('role.save', 'role', p_role_id::text, v_name, v_err);
  end if;

  if p_role_id is not null then
    select * into v_role from admin_roles where id = p_role_id;
    if not found then
      return _admin_denied('role.save', 'role', p_role_id::text, v_name, 'role_not_found');
    end if;
    if not is_platform_owner() then
      if v_role.is_system or v_role.key = 'super_admin' then
        return _admin_denied('role.save', 'role', p_role_id::text, v_role.name_ar, 'owner_required');
      end if;
      if exists(
        select 1 from admin_role_permissions rp join admin_permissions p on p.code = rp.permission_code
        where rp.role_id = p_role_id and p.owner_only
      ) then
        return _admin_denied('role.save', 'role', p_role_id::text, v_role.name_ar, 'owner_required');
      end if;
      if exists(
        select 1 from admin_role_permissions rp
        where rp.role_id = p_role_id and not (rp.permission_code = any(admin_effective_permissions(v_actor)))
      ) then
        return _admin_denied('role.save', 'role', p_role_id::text, v_role.name_ar, 'insufficient_authority');
      end if;
    end if;
    v_before := jsonb_build_object(
      'key', v_role.key, 'name_ar', v_role.name_ar, 'name_en', v_role.name_en, 'description', v_role.description,
      'permissions', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_role_permissions where role_id = p_role_id), '{}'::text[]))
    );
    update admin_roles set name_ar = v_name, name_en = nullif(btrim(coalesce(p_name_en, '')), ''), description = nullif(btrim(coalesce(p_description, '')), ''), updated_at = now()
      where id = p_role_id;
    delete from admin_role_permissions where role_id = p_role_id;
    if cardinality(v_codes) > 0 then
      insert into admin_role_permissions(role_id, permission_code) select p_role_id, code from unnest(v_codes) code;
    end if;
    v_id := p_role_id;
    v_created := false;
    v_after := jsonb_build_object(
      'key', v_role.key, 'name_ar', v_name, 'name_en', nullif(btrim(coalesce(p_name_en, '')), ''), 'description', nullif(btrim(coalesce(p_description, '')), ''),
      'permissions', to_jsonb(v_codes),
      'affected_admins', coalesce((select jsonb_agg(p.username order by p.username) from admin_members m join profiles p on p.id = m.user_id where m.role_id = v_id), '[]'::jsonb)
    );
    perform _admin_audit(v_actor, 'role.update', 'admins', 'role', v_id::text, v_name, v_before, v_after, true, null);
    return jsonb_build_object('ok', true, 'role_id', v_id, 'created', false);
  else
    v_key := lower(btrim(coalesce(p_key, '')));
    if v_key !~ '^[a-z0-9_-]+$' then
      return _admin_denied('role.save', 'role', null, v_name, 'invalid_key');
    end if;
    if exists(select 1 from admin_roles where key = v_key) then
      return _admin_denied('role.save', 'role', null, v_name, 'key_exists');
    end if;
    insert into admin_roles(key, name_ar, name_en, description, is_system, created_by)
    values (v_key, v_name, nullif(btrim(coalesce(p_name_en, '')), ''), nullif(btrim(coalesce(p_description, '')), ''), false, v_actor)
    returning id into v_id;
    if cardinality(v_codes) > 0 then
      insert into admin_role_permissions(role_id, permission_code) select v_id, code from unnest(v_codes) code;
    end if;
    v_created := true;
    v_after := jsonb_build_object(
      'key', v_key, 'name_ar', v_name, 'name_en', nullif(btrim(coalesce(p_name_en, '')), ''), 'description', nullif(btrim(coalesce(p_description, '')), ''),
      'permissions', to_jsonb(v_codes)
    );
    perform _admin_audit(v_actor, 'role.create', 'admins', 'role', v_id::text, v_name, null, v_after, true, null);
    return jsonb_build_object('ok', true, 'role_id', v_id, 'created', true);
  end if;
end $$;

create or replace function admin_delete_role(p_role_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_role admin_roles%rowtype;
  v_before jsonb;
  v_count int;
begin
  if v_actor is null then return jsonb_build_object('ok', false, 'error', 'auth_required'); end if;
  if not (is_platform_owner() or has_admin_permission('admins.roles.manage')) then
    return _admin_denied('role.delete', 'role', p_role_id::text, null, 'forbidden');
  end if;
  select * into v_role from admin_roles where id = p_role_id;
  if not found then
    return _admin_denied('role.delete', 'role', p_role_id::text, null, 'role_not_found');
  end if;
  if v_role.is_system then
    return _admin_denied('role.delete', 'role', p_role_id::text, v_role.name_ar, 'system_role_protected');
  end if;
  select count(*) into v_count from admin_members where role_id = p_role_id;
  if v_count > 0 then
    return _admin_denied('role.delete', 'role', p_role_id::text, v_role.name_ar, 'role_in_use');
  end if;
  if not is_platform_owner() and exists(
    select 1 from admin_role_permissions rp
    where rp.role_id = p_role_id and not (rp.permission_code = any(admin_effective_permissions(v_actor)))
  ) then
    return _admin_denied('role.delete', 'role', p_role_id::text, v_role.name_ar, 'insufficient_authority');
  end if;
  v_before := jsonb_build_object(
    'key', v_role.key, 'name_ar', v_role.name_ar,
    'permissions', to_jsonb(coalesce((select array_agg(permission_code order by permission_code) from admin_role_permissions where role_id = p_role_id), '{}'::text[]))
  );
  delete from admin_role_permissions where role_id = p_role_id;
  delete from admin_roles where id = p_role_id;
  perform _admin_audit(v_actor, 'role.delete', 'admins', 'role', p_role_id::text, v_role.name_ar, v_before, null, true, null);
  return jsonb_build_object('ok', true, 'role_id', p_role_id);
end $$;

create or replace function admin_list_audit(
  p_limit int default 50, p_offset int default 0, p_actor uuid default null, p_action text default null,
  p_section text default null, p_from timestamptz default null, p_to timestamptz default null, p_search text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_action text := nullif(btrim(coalesce(p_action, '')), '');
  v_section text := nullif(btrim(coalesce(p_section, '')), '');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_total bigint;
  v_rows jsonb;
begin
  if not (is_platform_owner() or has_admin_permission('admins.audit.view')) then
    return _admin_denied('admin.list_audit', null, null, null, 'forbidden');
  end if;

  select count(*) into v_total
  from admin_audit_logs l
  where (p_actor is null or l.actor_id = p_actor)
    and (v_action is null or l.action ilike '%' || v_action || '%')
    and (v_section is null or l.section = v_section)
    and (p_from is null or l.created_at >= p_from)
    and (p_to is null or l.created_at <= p_to)
    and (v_search is null
      or coalesce(l.actor_username, '') ilike '%' || v_search || '%'
      or coalesce(l.actor_full_name, '') ilike '%' || v_search || '%'
      or coalesce(l.actor_email, '') ilike '%' || v_search || '%'
      or coalesce(l.action, '') ilike '%' || v_search || '%'
      or coalesce(l.section, '') ilike '%' || v_search || '%'
      or coalesce(l.target_label, '') ilike '%' || v_search || '%'
      or coalesce(l.target_id, '') ilike '%' || v_search || '%'
      or coalesce(l.error_message, '') ilike '%' || v_search || '%'
      or coalesce(l.before_data::text, '') ilike '%' || v_search || '%'
      or coalesce(l.after_data::text, '') ilike '%' || v_search || '%');

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select l.id, l.actor_id, l.actor_username, l.actor_full_name, l.actor_email, l.action, l.section,
           l.target_type, l.target_id, l.target_label, l.before_data, l.after_data,
           l.success, l.error_message, l.created_at
    from admin_audit_logs l
    where (p_actor is null or l.actor_id = p_actor)
      and (v_action is null or l.action ilike '%' || v_action || '%')
      and (v_section is null or l.section = v_section)
      and (p_from is null or l.created_at >= p_from)
      and (p_to is null or l.created_at <= p_to)
      and (v_search is null
        or coalesce(l.actor_username, '') ilike '%' || v_search || '%'
        or coalesce(l.actor_full_name, '') ilike '%' || v_search || '%'
        or coalesce(l.actor_email, '') ilike '%' || v_search || '%'
        or coalesce(l.action, '') ilike '%' || v_search || '%'
        or coalesce(l.section, '') ilike '%' || v_search || '%'
        or coalesce(l.target_label, '') ilike '%' || v_search || '%'
        or coalesce(l.target_id, '') ilike '%' || v_search || '%'
        or coalesce(l.error_message, '') ilike '%' || v_search || '%'
        or coalesce(l.before_data::text, '') ilike '%' || v_search || '%'
        or coalesce(l.after_data::text, '') ilike '%' || v_search || '%')
    order by l.created_at desc, l.id desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('ok', true, 'total', v_total, 'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
end $$;

-- ============================================================================
-- 12) تهيئة المالك الأول (خدمة/ SQL Editor فقط)
-- ============================================================================
create or replace function bootstrap_platform_owner(p_username text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid;
  v_username text;
  v_role_id uuid;
begin
  if exists(select 1 from platform_owner) then
    raise exception 'platform owner already configured';
  end if;
  select id, username into v_uid, v_username from profiles where username = btrim(coalesce(p_username, ''));
  if v_uid is null then
    raise exception 'profile not found for username %', p_username;
  end if;
  select id into v_role_id from admin_roles where key = 'super_admin';
  insert into platform_owner(id, user_id, note) values (true, v_uid, 'first owner bootstrap');
  update profiles set role = 'admin' where id = v_uid;
  insert into admin_members(user_id, role_id, status, notes, created_by, updated_at)
  values (v_uid, v_role_id, 'active', 'Platform Owner', v_uid, now())
  on conflict (user_id) do update set role_id = excluded.role_id, status = 'active', updated_at = now();
  delete from admin_user_permission_overrides where user_id = v_uid;
  perform _admin_audit(v_uid, 'owner.bootstrap', 'admins', 'profile', v_uid::text, v_username, null,
    jsonb_build_object('is_owner', true, 'role', 'platform_owner'), true, null);
  return jsonb_build_object('ok', true, 'user_id', v_uid, 'username', v_username, 'is_owner', true);
end $$;

revoke all on function bootstrap_platform_owner(text) from public, anon, authenticated;
grant execute on function bootstrap_platform_owner(text) to service_role;

-- منح تنفيذ RPCs الإدارية للمستخدمين المصادقين (كل دالة تفحص الصلاحية داخلياً)
revoke all on function get_admin_context() from public, anon;
grant execute on function get_admin_context() to authenticated;

revoke all on function admin_management_overview() from public, anon;
grant execute on function admin_management_overview() to authenticated;

revoke all on function admin_search_users(text) from public, anon;
grant execute on function admin_search_users(text) to authenticated;

revoke all on function admin_add_member(uuid, uuid, text[], text[], text) from public, anon;
grant execute on function admin_add_member(uuid, uuid, text[], text[], text) to authenticated;

revoke all on function admin_update_member(uuid, uuid, text[], text[], text) from public, anon;
grant execute on function admin_update_member(uuid, uuid, text[], text[], text) to authenticated;

revoke all on function admin_set_member_status(uuid, text) from public, anon;
grant execute on function admin_set_member_status(uuid, text) to authenticated;

revoke all on function admin_remove_member(uuid) from public, anon;
grant execute on function admin_remove_member(uuid) to authenticated;

revoke all on function admin_save_role(uuid, text, text, text, text, text[]) from public, anon;
grant execute on function admin_save_role(uuid, text, text, text, text, text[]) to authenticated;

revoke all on function admin_delete_role(uuid) from public, anon;
grant execute on function admin_delete_role(uuid) to authenticated;

revoke all on function admin_list_audit(int, int, uuid, text, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function admin_list_audit(int, int, uuid, text, text, timestamptz, timestamptz, text) to authenticated;
