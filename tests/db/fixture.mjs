// Deterministic fixture data used by the SQL behaviour tests. All UUIDs are fixed so two databases (or the
// same database before/after a migration) contain byte-identical data.

export const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const U = (n) => id('a', n); // users
export const P = (n) => id('b', n); // paths
export const M = (n) => id('c', n); // modules
export const R = (n) => id('d', n); // rooms
export const T = (n) => id('e', n); // tasks

export const USERS = [
  // n, username, xp, level, tz
  [1, 'ahmed', 450, 3, 'Africa/Cairo'],
  [2, 'bob', 900, 5, 'UTC'],
  [3, 'charlie', 1800, 6, 'UTC'],
  [4, 'dina', 1500, 6, 'Asia/Riyadh'],
  [5, 'eve', 300, 3, 'UTC'],
  [6, 'farid', 50, 1, 'UTC'],
  [7, 'gamal', 0, 1, 'UTC'],
  [8, 'hassan', 120, 2, 'UTC'],
  [9, 'ibrahim', 120, 2, 'UTC'],
];

export async function seedFixture(db) {
  // --- users + profiles (trigger handle_new_user creates the profile rows) ---
  for (const [n, username] of USERS) {
    await db.query(
      `insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`,
      [U(n), `${username}@example.test`, JSON.stringify({ username, full_name: `${username} full` })],
    );
  }
  for (const [n, , xp, level, tz] of USERS) {
    await db.query(
      `update profiles set xp = $2, level = $3, tz = $4, avatar_url = $5, links = $6::jsonb where id = $1`,
      [U(n), xp, level, tz, n % 2 === 0 ? `https://cdn.example.test/avatars/${n}.png` : null,
        JSON.stringify(n === 1 ? { website: 'https://example.test' } : {})],
    );
  }

  // --- paths ---
  const paths = [
    // n, slug, name, published, access_status, position, prerequisites, certificate_url
    [1, 'fixture-path-a', 'مسار أ', true, 'open', 1, 'أساسيات الرياضيات', 'https://cdn.example.test/cert.png'],
    [2, 'fixture-path-b', 'مسار ب', true, 'unavailable', 2, '', null],
    [3, 'fixture-path-c', 'مسار ج', false, 'open', 3, '', null],
    [4, 'fixture-path-d', 'مسار د', true, 'open', 4, '', null],
  ];
  for (const [n, slug, name, pub, access, pos, prereq, cert] of paths) {
    await db.query(
      `insert into paths(id, slug, name_ar, description, published, access_status, position, difficulty, prerequisites, certificate_url)
       values ($1,$2,$3,$4,$5,$6,$7,'medium',$8,$9)`,
      [P(n), slug, name, `وصف ${name}`, pub, access, pos, prereq, cert],
    );
  }

  // --- modules ---
  const modules = [
    [1, 1, 'mod-1', 'وحدة 1', true, 1],
    [2, 1, 'mod-2', 'وحدة 2', false, 2],
    [3, 2, 'mod-3', 'وحدة 3', true, 1],
  ];
  for (const [n, path, slug, title, pub, pos] of modules) {
    await db.query(
      `insert into modules(id, path_id, slug, title, description, published, position) values ($1,$2,$3,$4,$5,$6,$7)`,
      [M(n), P(path), slug, title, `وصف ${title}`, pub, pos],
    );
  }

  // --- rooms ---
  const rooms = [
    // n, path, module, slug, title, difficulty, est, cp, pos, published, access_status
    [1, 1, 1, 'room-1', 'غرفة 1', 'easy', 20, 20, 1, true, 'open'],
    [2, 1, 1, 'room-2', 'غرفة 2', 'hard', 40, 30, 2, true, 'unavailable'],
    [3, 1, 1, 'room-3', 'غرفة 3', 'insane', 50, 40, 3, true, 'open'],
    [4, 1, 1, 'room-4', 'غرفة 4', 'medium', 15, 10, 4, true, 'open'],
    [5, 1, 1, 'room-5', 'غرفة 5', 'easy', 10, 5, 5, false, 'open'],
    [6, 1, 2, 'room-6', 'غرفة 6', 'easy', 25, 20, 6, true, 'open'],
    [7, 2, 3, 'room-7', 'غرفة 7', 'easy', 30, 20, 1, true, 'open'],
    [8, 3, null, 'room-8', 'غرفة 8', 'easy', 30, 20, 1, true, 'open'],
    [9, 4, null, 'room-9', 'غرفة 9', 'easy', 30, 20, 1, false, 'open'],
  ];
  for (const [n, path, mod, slug, title, diff, est, cp, pos, pub, access] of rooms) {
    await db.query(
      `insert into rooms(id, path_id, module_id, slug, title, description, difficulty, est_minutes, completion_points, position, published, access_status)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [R(n), P(path), mod ? M(mod) : null, slug, title, `وصف ${title}`, diff, est, cp, pos, pub, access],
    );
  }

  // --- room prerequisites ---
  const prereqs = [[R(3), R(1)], [R(4), R(1)], [R(4), R(2)], [R(4), R(5)], [R(6), R(3)], [R(6), R(1)]];
  for (const [room, req] of prereqs) {
    await db.query(`insert into room_prereqs(room_id, requires_room_id) values ($1,$2)`, [room, req]);
  }

  // --- tasks + answer keys ---
  const tasks = [
    // n, room, pos, title, kind, points, answer, lab_type, lab_config
    [1, 1, 1, 'مهمة 1', 'question', 10, 'answer1', null, null],
    [2, 1, 2, 'مهمة 2', 'flag', 15, 'QLX{fixture_two}', null, null],
    [3, 2, 1, 'مهمة 3', 'question', 10, 'answer3', null, null],
    [4, 2, 2, 'مهمة 4', 'lab', 20, null, 'multiple_choice', { options: { a: { correct: 'true' }, b: { correct: 'false' } } }],
    [5, 3, 1, 'مهمة 5', 'flag', 30, 'QLX{fixture_five}', null, null],
    [6, 4, 1, 'مهمة 6', 'question', 5, 'answer6', null, null],
    [7, 4, 2, 'مهمة 7', 'flag', 5, 'QLX{fixture_seven}', null, null],
    [8, 5, 1, 'مهمة 8', 'question', 10, 'answer8', null, null],
    [9, 6, 1, 'مهمة 9', 'question', 12, 'answer9', null, null],
    [10, 7, 1, 'مهمة 10', 'question', 7, 'answer10', null, null],
    [11, 1, 3, 'مهمة 11', 'question', 10, 'answer11', null, null],
  ];
  for (const [n, room, pos, title, kind, points, answer, labType, labConfig] of tasks) {
    await db.query(
      `insert into tasks(id, room_id, position, title, body, kind, points, lab_type, lab_config) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [T(n), R(room), pos, title, `نص ${title}`, kind, points, labType, labConfig ? JSON.stringify(labConfig) : null],
    );
    if (kind === 'lab') {
      await db.query(`insert into task_answers(task_id, lab_key) values ($1,$2::jsonb)`, [T(n), JSON.stringify({ options: labConfig.options })]);
    } else {
      await db.query(`insert into task_answers(task_id, answer) values ($1,$2)`, [T(n), answer]);
    }
  }

  // --- room joins ---
  const joins = [
    // user, room, completed_offset (null = joined only)
    [1, 1, '3 days'], [1, 2, null], [1, 6, null],
    [2, 1, null], [2, 2, '5 days'],
    [3, 1, '2 days'], [3, 2, '2 days'], [3, 3, '2 days'], [3, 4, '2 days'], [3, 6, '2 days'],
    [4, 1, '4 days'], [4, 2, '4 days'], [4, 3, '4 days'], [4, 4, '4 days'], [4, 7, '4 days'],
    [5, 1, null], [5, 2, null],
    [6, 1, null],
  ];
  for (const [u, r, offset] of joins) {
    if (offset) {
      await db.query(
        `insert into room_joins(user_id, room_id, joined_at, completed_at) values ($1,$2, now() - interval '10 days', now() - $3::interval)`,
        [U(u), R(r), offset],
      );
    } else {
      await db.query(`insert into room_joins(user_id, room_id, joined_at) values ($1,$2, now() - interval '10 days')`, [U(u), R(r)]);
    }
  }

  // --- task completions ---
  const completions = [
    [1, 1], [1, 2], [1, 3],
    [2, 3], [2, 4],
    [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [3, 9],
    [4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [4, 6], [4, 7], [4, 10],
    [5, 1], [5, 2],
    [6, 1],
  ];
  for (const [u, t] of completions) {
    await db.query(`insert into task_completions(user_id, task_id, completed_at) values ($1,$2, now() - interval '2 days')`, [U(u), T(t)]);
  }

  // --- attempts ---
  const attempts = [
    [1, 1, true, '2 hours'], [1, 2, false, '2 hours'], [1, 3, true, '2 hours'],
    [2, 1, false, '5 hours'], [2, 3, true, '5 hours'], [2, 4, true, '5 hours'],
    [3, 1, true, '2 hours'], [3, 2, true, '2 hours'], [3, 3, false, '2 hours'],
    [3, 4, true, '2 hours'], [3, 5, true, '2 hours'],
    [4, 1, true, '4 days'], [4, 2, false, '4 days'], [4, 3, true, '4 days'], [4, 4, true, '4 days'],
    [5, 1, true, '1 hour'], [5, 2, false, '1 hour'],
  ];
  for (const [u, t, correct, ago] of attempts) {
    await db.query(
      `insert into attempts(user_id, task_id, correct, created_at)
       values ($1,$2,$3, now() - $4::interval)`,
      [U(u), T(t), correct, ago],
    );
  }

  // --- score ledger ---
  // helper to insert a ledger row with custom created_at
  const ledger = async (u, points, ago, reason, task = null, room = null) => {
    await db.query(
      `insert into score_ledger(user_id, task_id, room_id, reason, points, created_at)
       values ($1,$2,$3,$4,$5, now() - $6::interval)`,
      [U(u), task ? T(task) : null, room ? R(room) : null, reason, points, ago],
    );
  };
  // u1: 70 total (prev: 45)
  await ledger(1, 10, '2 hours', 'task', 1, 1);
  await ledger(1, 15, '2 hours', 'task', 2, 1);
  await ledger(1, 45, '3 days', 'room_complete', null, 1);
  // u2: 90 total (prev: 60)
  await ledger(2, 10, '5 hours', 'task', 3, 2);
  await ledger(2, 20, '5 hours', 'task', 4, 2);
  await ledger(2, 60, '2 days', 'room_complete', null, 2);
  // u3: 227 total (tasks 107 recent, completions 120 long ago)
  for (const [t, r, p] of [[1, 1, 10], [2, 1, 15], [3, 2, 10], [4, 2, 20], [5, 3, 30], [6, 4, 5], [7, 4, 5], [9, 6, 12]]) {
    await ledger(3, p, '2 hours', 'task', t, r);
  }
  for (const [r, p] of [[1, 20], [2, 30], [3, 40], [4, 10], [6, 20]]) {
    await ledger(3, p, '10 days', 'room_complete', null, r);
  }
  // u4: 222 total, all 4 days ago
  for (const [t, r, p] of [[1, 1, 10], [2, 1, 15], [3, 2, 10], [4, 2, 20], [5, 3, 30], [6, 4, 5], [7, 4, 5], [10, 7, 7]]) {
    await ledger(4, p, '4 days', 'task', t, r);
  }
  for (const [r, p] of [[1, 20], [2, 30], [3, 40], [4, 10], [7, 20]]) {
    await ledger(4, p, '4 days', 'room_complete', null, r);
  }
  // u5: 70 total (ties with u1 but more recent -> must rank above u1)
  for (const [t, r, p] of [[1, 1, 10], [2, 1, 15]]) await ledger(5, p, '1 hour', 'task', t, r);
  await ledger(5, 45, '1 hour', 'room_complete', null, 1);
  // u6: sums to zero (+10 -10) -> excluded
  await ledger(6, 10, '1 hour', 'task', 1, 1);
  await ledger(6, -10, '1 hour', 'adjust');
  // u7: negative -> excluded
  await ledger(7, -5, '1 hour', 'adjust');
  // u8 / u9: equal score and identical last_at -> tie-break by user_id (u8 before u9)
  await ledger(8, 50, '3 hours', 'adjust');
  await ledger(9, 50, '3 hours', 'adjust');

  // --- activity days (streaks) ---
  const addDay = async (u, dayExpr) => {
    await db.query(
      `insert into activity_days(user_id, day, actions, points)
       select $1, ${dayExpr}, 1, 5
       on conflict (user_id, day) do nothing`,
      [U(u)],
    );
  };
  // u1 (Africa/Cairo): today, -1, -2 => current 3, best 3, total plus an older day = 4
  for (const d of [0, 1, 2, 10]) await addDay(1, `((now() at time zone 'Africa/Cairo')::date - ${d})`);
  // u3 (UTC): today and 5 days ago => best 1, total 2
  for (const d of [0, 5]) await addDay(3, `((now() at time zone 'UTC')::date - ${d})`);
  // u4 (Asia/Riyadh): today, -1, -3 => best 2, current 2, total 3
  for (const d of [0, 1, 3]) await addDay(4, `((now() at time zone 'Asia/Riyadh')::date - ${d})`);

  // --- pre-awarded badge (so badge_status mixes earned/uneared and _award_badges must not re-award it) ---
  await db.query(
    `insert into user_badges(user_id, badge_id, awarded_at)
     select $1, id, now() - interval '5 days' from badges where slug = 'first-join'`,
    [U(1)],
  );

  // extra badge with condition_key matching a fixture task, plus an inactive badge
  await db.query(
    `insert into badges(slug, name_ar, description, icon, category, rarity, condition_type, threshold, active, position, condition_key)
     values ('fixture-task-badge', 'شارة المهمة', 'إكمال مهمة 1', 'Award', 'اختبار', 'rare', 'task_completed', 1, true, 50, 'مهمة 1'),
            ('fixture-inactive', 'شارة معطلة', 'غير مفعلة', 'Award', 'اختبار', 'common', 'tasks_completed', 1, false, 51, null)`,
  );
}

export const USER_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
