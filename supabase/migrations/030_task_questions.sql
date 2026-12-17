-- 030: أسئلة متعددة داخل كل مهمة (على طريقة TryHackMe): شرح غني + تطبيق (لاب) + عدة أسئلة لكل منها خانة إجابة.
--   * المهمة تكتمل عندما: تُحل كل أسئلتها، ويُنجز الجزء الرئيسي إن وجد (لاب، أو Flag، أو الإجابة الرئيسية).
--   * مهمة بلا أي أسئلة تعمل تماما كما كانت قبل هذا الملف.
--   * الإجابات الصحيحة في جدول سري (task_question_answers): لا سياسة قراءة للمتعلمين، والتحقق داخل الدالة submit_question.
--   * يمكن وضع أكثر من إجابة مقبولة للسؤال النصي بفصلها بـ | (مثال:  قطر|diameter).
-- آمن للتنفيذ أكثر من مرة. نفذه بعد 029.

create or replace function _norm_ar(p text) returns text language sql immutable as $$
  select translate(regexp_replace(coalesce(p, ''), '[[:space:]ً-ٰـ]', '', 'g'), 'أإآٱىة', 'اااايه')
$$;

-- هل للمهمة إجابة رئيسية بخانة واحدة (غير الأسئلة الفرعية)؟ للمهام العادية يحددها المشرف، واللاب له جزء رئيسي دائما.
alter table tasks add column if not exists main_answer boolean not null default true;

create table if not exists task_questions(
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade,
  position int not null default 0,
  prompt text not null,
  hint text,
  placeholder text,
  kind text not null default 'text' check (kind in ('text', 'number', 'flag')),
  created_at timestamptz default now());
create index if not exists task_questions_task on task_questions(task_id, position);

-- مفاتيح الإجابة: RLS مفعل وبدون سياسة للمتعلمين => لا تقرأ من المتصفح
create table if not exists task_question_answers(
  question_id uuid primary key references task_questions on delete cascade,
  answer text not null,
  tolerance numeric);

create table if not exists question_completions(
  user_id uuid references profiles on delete cascade,
  question_id uuid references task_questions on delete cascade,
  answer text,
  completed_at timestamptz default now(),
  primary key(user_id, question_id));

-- إثبات أن المتعلم أنجز الجزء الرئيسي (اللاب/العلم) قبل أن تُحل كل الأسئلة. داخلي فقط.
create table if not exists task_main_passes(
  user_id uuid references profiles on delete cascade,
  task_id uuid references tasks on delete cascade,
  passed_at timestamptz default now(),
  primary key(user_id, task_id));

-- محاولات الأسئلة للحد من التخمين السريع. داخلي فقط.
create table if not exists question_attempts(
  id bigint generated always as identity primary key,
  user_id uuid references profiles on delete cascade,
  question_id uuid references task_questions on delete cascade,
  correct boolean not null,
  created_at timestamptz default now());
create index if not exists question_attempts_u on question_attempts(user_id, question_id, created_at);

alter table task_questions enable row level security;
alter table task_question_answers enable row level security;
alter table question_completions enable row level security;
alter table task_main_passes enable row level security;
alter table question_attempts enable row level security;

drop policy if exists "read published questions" on task_questions;
create policy "read published questions" on task_questions for select using (exists(
  select 1 from tasks t join rooms r on r.id = t.room_id where t.id = task_questions.task_id and r.published));
drop policy if exists admin_all on task_questions;
create policy admin_all on task_questions for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists admin_all on task_question_answers;
create policy admin_all on task_question_answers for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "own question completions" on question_completions;
create policy "own question completions" on question_completions for select using (user_id = auth.uid());

grant select on task_questions to anon, authenticated;
grant insert, update, delete on task_questions to authenticated;
grant select, insert, update, delete on task_question_answers to authenticated;
grant select on question_completions to authenticated;

create or replace function _has_main(t tasks) returns boolean language sql stable as $$
  select t.kind = 'lab' or t.main_answer
$$;

-- _record من المرحلة 5 مع بوابة: لا تكتمل مهمة لها أسئلة قبل حل كل أسئلتها.
create or replace function _record(uid uuid, t tasks, ok boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare pts int := 0; done boolean := false; recent int; rp int; first boolean := false; nb jsonb := '[]'::jsonb; gated boolean := false;
begin
  if not exists(select 1 from room_joins where user_id=uid and room_id=t.room_id) then raise exception 'join room first'; end if;
  select count(*) into recent from attempts where user_id=uid and task_id=t.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  insert into attempts(user_id, task_id, correct) values (uid, t.id, ok);
  if ok then
    gated := exists(select 1 from task_questions q where q.task_id = t.id and not exists(
        select 1 from question_completions c where c.user_id = uid and c.question_id = q.id))
      and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id);
    if gated then
      insert into task_main_passes(user_id, task_id) values (uid, t.id) on conflict do nothing;
      return jsonb_build_object('correct', true, 'points', 0, 'room_completed', false, 'new_badges', '[]'::jsonb, 'pending_questions', true);
    end if;
    insert into task_completions(user_id, task_id) values (uid, t.id) on conflict do nothing;
    if found then
      first := true; pts := t.points;
      insert into score_ledger(user_id, task_id, room_id, reason, points) values (uid, t.id, t.room_id, 'task', pts);
      update profiles set xp = xp + pts where id = uid;
    end if;
    if not exists(select 1 from tasks x where x.room_id=t.room_id and not exists(
        select 1 from task_completions c where c.user_id=uid and c.task_id=x.id)) then
      update room_joins set completed_at = now() where user_id=uid and room_id=t.room_id and completed_at is null;
      if found then
        done := true; select completion_points into rp from rooms where id = t.room_id;
        insert into score_ledger(user_id, room_id, reason, points) values (uid, t.room_id, 'room_complete', rp);
        update profiles set xp = xp + rp where id = uid;
      end if;
    end if;
    update profiles set level = (select max(level) from levels where min_xp <= profiles.xp) where id = uid;
    if first then perform _touch_activity(uid, pts + case when done then rp else 0 end); nb := _award_badges(uid); end if;
  end if;
  return jsonb_build_object('correct', ok, 'points', pts, 'room_completed', done, 'new_badges', nb);
end $$;

-- التحقق من إجابة سؤال فرعي. نصي: لا يفرق بين الحروف الكبيرة والصغيرة ولا المسافات وأشكال الألف والتاء المربوطة.
-- رقمي (له نطاق مقبول): يقبل الفاصلة العشرية. Flag: مطابقة حرفية.
create or replace function submit_question(p_question uuid, p_answer text) returns jsonb language plpgsql security definer set search_path=public as $$
declare uid uuid := auth.uid(); q task_questions; t tasks; a task_question_answers; ok boolean := false; recent int; remaining int; res jsonb;
begin
  if uid is null then raise exception 'auth required'; end if;
  select * into q from task_questions where id = p_question;
  if not found then raise exception 'question not found'; end if;
  select * into t from tasks where id = q.task_id;
  if not exists(select 1 from room_joins j where j.user_id = uid and j.room_id = t.room_id) then raise exception 'join required'; end if;
  if exists(select 1 from question_completions where user_id = uid and question_id = q.id) then
    return jsonb_build_object('correct', true, 'already', true, 'remaining', 0, 'task_completed', false);
  end if;
  select count(*) into recent from question_attempts where user_id = uid and question_id = q.id and created_at > now() - interval '1 minute';
  if recent >= 10 then raise exception 'too many attempts'; end if;
  select * into a from task_question_answers where question_id = q.id;
  if not found then raise exception 'question has no answer'; end if;
  if a.tolerance is not null then
    begin ok := abs(replace(trim(p_answer), ',', '.')::numeric - replace(trim(a.answer), ',', '.')::numeric) <= a.tolerance;
    exception when others then ok := false; end;
  elsif q.kind = 'flag' then ok := trim(p_answer) = trim(a.answer);
  else ok := exists(select 1 from unnest(string_to_array(a.answer, '|')) alt where _norm_ar(lower(alt)) = _norm_ar(lower(p_answer)) and _norm_ar(alt) <> '');
  end if;
  ok := coalesce(ok, false);
  insert into question_attempts(user_id, question_id, correct) values (uid, q.id, ok);
  if not ok then return jsonb_build_object('correct', false); end if;
  insert into question_completions(user_id, question_id, answer) values (uid, q.id, trim(p_answer)) on conflict do nothing;
  select count(*) into remaining from task_questions x where x.task_id = t.id and not exists(
    select 1 from question_completions c where c.user_id = uid and c.question_id = x.id);
  if remaining > 0 then
    return jsonb_build_object('correct', true, 'remaining', remaining, 'task_completed', false);
  end if;
  -- كل الأسئلة حُلت: تكتمل المهمة إن لم يكن لها جزء رئيسي، أو أنجز المتعلم جزءها الرئيسي من قبل، أو كانت مكتملة أصلا
  if _has_main(t)
     and not exists(select 1 from task_main_passes p where p.user_id = uid and p.task_id = t.id)
     and not exists(select 1 from task_completions c where c.user_id = uid and c.task_id = t.id) then
    return jsonb_build_object('correct', true, 'remaining', 0, 'task_completed', false, 'needs_main', true);
  end if;
  res := _record(uid, t, true);
  return res || jsonb_build_object('remaining', 0, 'task_completed', true);
end $$;
revoke execute on function submit_question from public, anon;
grant execute on function submit_question to authenticated;

-- تصفير التقدم يشمل الجداول الجديدة (نفس 027 مع إضافتها)
create or replace function reset_all_progress() returns jsonb language plpgsql security definer set search_path=public as $$
declare n_attempts int; n_completions int; n_joins int; n_ledger int; n_activity int; n_badges int; n_certs int; n_profiles int; n_questions int;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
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
  update profiles set xp = 0, level = 1;
  get diagnostics n_profiles = row_count;
  return jsonb_build_object(
    'learners', n_profiles, 'joins', n_joins, 'completions', n_completions, 'attempts', n_attempts,
    'ledger', n_ledger, 'activity_days', n_activity, 'badges', n_badges, 'certificates', n_certs, 'questions', n_questions);
end $$;
revoke execute on function reset_all_progress from public, anon;
grant execute on function reset_all_progress to authenticated;
