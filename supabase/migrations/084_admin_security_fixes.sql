-- 084: إصلاحات أمنية لنظام المسؤولين. يُشغَّل بعد 083. لا يحذف أي بيانات.
begin;

do $$ begin
  if not exists (select 1 from platform_owner) then
    raise exception 'لا يوجد مالك للمنصة، أوقفنا التنفيذ';
  end if;
end $$;

-- 1) سياسة قديمة تسمح لأي مسؤول بتعديل الموديولات
drop policy if exists admin_modules on public.modules;

-- 2) إلغاء الصلاحيات التلقائية للمسؤول القديم (role='admin' بلا عضوية)
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_owner()
    or exists(select 1 from admin_members where user_id = auth.uid() and status = 'active')
$$;

-- 3) فك group.manage إلى صلاحياتها الفرعية ثم تطبيق الاستثناءات (deny يغلب دائماً)
create or replace function admin_effective_permissions(p_user uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_member admin_members%rowtype;
  v_granted text[];
  v_denied text[];
begin
  if p_user is null then return '{}'::text[]; end if;
  if exists(select 1 from platform_owner where user_id = p_user) then
    return array(select code from admin_permissions order by code);
  end if;
  select * into v_member from admin_members where user_id = p_user;
  if not found or v_member.status <> 'active' then return '{}'::text[]; end if;

  v_denied := array(select permission_code from admin_user_permission_overrides
                    where user_id = p_user and effect = 'deny');
  v_granted := array(
    select permission_code from admin_role_permissions where role_id = v_member.role_id
    union
    select permission_code from admin_user_permission_overrides where user_id = p_user and effect = 'allow'
  );
  v_granted := array(select c from unnest(v_granted) c where not (c = any(v_denied)));

  return array(
    select x from (
      select unnest(v_granted) as x
      union
      select p.code from admin_permissions p
      where (p.group_key || '.manage') = any(v_granted)
    ) q
    where not (x = any(v_denied))
      -- لا تبقى "الإدارة الكاملة" لمجموعة فيها أي صلاحية ممنوعة
      and not exists(
        select 1 from admin_permissions g
        join admin_permissions d on d.group_key = g.group_key
        where g.code = q.x and g.code = g.group_key || '.manage' and d.code = any(v_denied)
      )
    order by x
  );
end $$;

create or replace function has_admin_permission(p_code text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if is_platform_owner() then return true; end if;
  return coalesce(p_code = any(admin_effective_permissions(auth.uid())), false);
end $$;

-- صلاحيات المناطق (content.rooms.manage ...) لا تتجاوز المنع
create or replace function has_content_action(p_action text, p_area text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists(
      select 1 from admin_user_permission_overrides
      where user_id = auth.uid() and effect = 'deny'
        and permission_code = 'content.' || coalesce(p_action, 'view'))
    and (has_admin_permission('content.' || coalesce(p_action, 'view'))
      or (p_area is not null and has_admin_permission('content.' || p_area || '.manage')))
$$;

create or replace function _admin_guard_publish() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_new boolean;
  v_old boolean := false;
begin
  if auth.uid() is null then return new; end if;
  v_new := coalesce(new.published, false);
  if tg_op = 'UPDATE' then v_old := coalesce(old.published, false); end if;
  if v_new is distinct from v_old
     and not has_content_action(case when v_new then 'publish' else 'unpublish' end, tg_argv[0]) then
    raise exception 'forbidden: missing publish permission';
  end if;
  return new;
end $$;

-- منع تمرير صلاحية ممنوعة على المانح عبر صلاحية منطقة
create or replace function _admin_can_grant_codes(p_codes text[], p_actor uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when p_codes is null or cardinality(p_codes) = 0 then null
    when exists(select 1 from platform_owner where user_id = p_actor) then null
    when exists(select 1 from admin_permissions where code = any(p_codes) and owner_only) then 'owner_required'
    when exists(select 1 from unnest(p_codes) c
                where not (c = any(admin_effective_permissions(p_actor)))) then 'permission_escalation'
    when exists(select 1 from unnest(p_codes) c where c like 'content.%.manage')
     and exists(select 1 from admin_user_permission_overrides
                where user_id = p_actor and effect = 'deny' and permission_code like 'content.%')
      then 'permission_escalation'
    else null
  end
$$;

-- 4) قراءة الإجابات لمن يملك صلاحية الكتابة فقط
drop policy if exists admin_sel_task_answers on task_answers;
create policy admin_sel_task_answers on task_answers for select to authenticated using (
  has_content_action('create','tasks') or has_content_action('edit','tasks') or has_content_action('delete','tasks'));
drop policy if exists admin_sel_task_question_answers on task_question_answers;
create policy admin_sel_task_question_answers on task_question_answers for select to authenticated using (
  has_content_action('create','tasks') or has_content_action('edit','tasks') or has_content_action('delete','tasks'));

-- 5) الحد من إغراق سجل التدقيق: محاولة مرفوضة واحدة لكل مستخدم وعملية في الدقيقة
create or replace function _admin_denied(
  p_action text, p_target_type text default null, p_target_id text default null,
  p_target_label text default null, p_error text default 'forbidden'
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from admin_audit_logs
                where actor_id = auth.uid() and action = p_action and not success
                  and created_at > now() - interval '1 minute') then
    perform _admin_audit(auth.uid(), p_action, 'admins', p_target_type, p_target_id, p_target_label, null, null, false, p_error);
  end if;
  return jsonb_build_object('ok', false, 'error', p_error);
end $$;

commit;
