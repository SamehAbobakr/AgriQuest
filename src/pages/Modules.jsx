import { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getModulePaths, getPublishedModules, getModuleRooms, getModuleLinks } from '../lib/queries';
import { useAuth } from '../context/AuthContext';
import { BrowseToolbar, DIFFS, LearnCard, normAr } from '../components/LearnCards';
import { roomsLabel, levelName } from '../lib/plural';

const RANK = { easy: 1, medium: 2, hard: 3, insane: 4 };

// Published modules that live in a published path, with each module's rooms and (for signed-in learners) completion progress.
function useModulesData() {
  const { user } = useAuth(); const uid = user?.id;
  const [mods, setMods] = useState(null); const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      const [ps, ms, rs, js, ls] = await Promise.all([
        getModulePaths(),
        getPublishedModules(),
        getModuleRooms(),
        uid ? supabase.from('room_joins').select('room_id,completed_at') : Promise.resolve({ data: [], error: null }),
        getModuleLinks(),
      ]);
      if (!alive) return;
      if (ps.error || ms.error || rs.error || js.error) { setErr('تعذر تحميل الموديولات'); return; }
      setErr('');
      const paths = new Map((ps.data || []).map((p) => [p.id, p]));
      // before migration 042 the links table does not exist: fall back to each module's own path
      const links = ls.error ? [] : (ls.data || []);
      const done = new Set((js.data || []).filter((j) => j.completed_at).map((j) => j.room_id));
      const byMod = new Map();
      for (const r of rs.data || []) { if (r.module_id) { if (!byMod.has(r.module_id)) byMod.set(r.module_id, []); byMod.get(r.module_id).push(r); } }
      const list = (ms.data || []).map((m) => {
        // a module can sit in several paths: open it from the first one, show all their names
        const mine = links.filter((l) => l.module_id === m.id);
        const opts = (mine.length ? mine : [{ path_id: m.path_id, position: m.position }])
          .filter((l) => paths.has(l.path_id)).map((l) => ({ p: paths.get(l.path_id), pos: l.position ?? 0 }))
          .sort((a, b) => (a.p.position ?? 0) - (b.p.position ?? 0));
        if (!opts.length) return null;
        const first = opts[0];
        const rooms = (byMod.get(m.id) || []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        const total = rooms.length; const doneN = rooms.filter((r) => done.has(r.id)).length;
        // module difficulty = the most common difficulty of its rooms (ties go to the harder one)
        const cnt = {}; rooms.forEach((r) => { cnt[r.difficulty] = (cnt[r.difficulty] || 0) + 1; });
        const diff = DIFFS.map(([k]) => k).sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0) || RANK[b] - RANK[a])[0] || 'easy';
        return { ...m, position: first.pos, path_slug: first.p.slug, path_name: opts.map((o) => o.p.name_ar).join(' · '), path_pos: first.p.position ?? 0, rooms_total: total, rooms_done: doneN, difficulty: diff };
      }).filter((m) => m && m.rooms_total > 0) // a module with no published rooms is not shown on the path page either
        .sort((a, b) => a.path_pos - b.path_pos || (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title, 'ar'));
      setMods(list);
    })();
    return () => { alive = false; };
  }, [uid]);
  return { mods, err, user };
}

export default function Modules() {
  const { mods, err, user } = useModulesData();
  const [q, setQ] = useState(''); const [diff, setDiff] = useState(''); const [status, setStatus] = useState('');
  const list = useMemo(() => (mods || []).map((m) => {
    const state = m.rooms_total > 0 && m.rooms_done >= m.rooms_total ? 'done' : m.rooms_done > 0 ? 'progress' : 'todo';
    const pct = state === 'done' ? 100 : m.rooms_done > 0 ? Math.min(99, Math.round((m.rooms_done / m.rooms_total) * 100)) : 0;
    return { ...m, state, pct };
  }), [mods]);
  const nq = normAr(q);
  const shown = list.filter((m) => (!diff || m.difficulty === diff) && (!status || m.state === status)
    && (!nq || normAr(`${m.title} ${m.description || ''} ${m.path_name || ''}`).includes(nq)));
  const hasFilter = !!(q || diff || status);
  const clear = () => { setQ(''); setDiff(''); setStatus(''); };

  return (<>
    <header className="learn-head">
      <h1>الموديولات</h1>
      <p>الموديولات مكوّنة من غرف تدريبية قصيرة — كل غرفة تعلّمك مهارة وتختبرها بمهام تفاعلية.</p>
    </header>
    <BrowseToolbar q={q} setQ={setQ} diff={diff} setDiff={setDiff} status={status} setStatus={setStatus} placeholder="ابحث في الموديولات..." searchLabel="ابحث في الموديولات" />
    {err && <p className="err" role="alert">{err}</p>}
    {!mods && !err && <p className="muted">جار التحميل…</p>}
    {mods && (shown.length === 0
      ? <div className="lc-empty">
        <p>{list.length === 0 ? 'لا توجد موديولات منشورة بعد.' : 'لا توجد موديولات مطابقة للبحث أو الفلاتر الحالية.'}</p>
        {hasFilter && list.length > 0 && <button type="button" className="btn ghost sm" onClick={clear}>مسح البحث والفلاتر</button>}
      </div>
      : <div className="lc-grid">{shown.map((m) => (
        <LearnCard key={m.id} to={`/paths/${m.path_slug}?module=${encodeURIComponent(m.slug)}`} cover={m.cover_url} seed={m.slug}
          title={m.title} desc={m.description} diff={m.difficulty} kind="موديول" user={user} pct={m.pct} done={!!user && m.state === 'done'}
          foot={<><Layers size={14} aria-hidden /> {roomsLabel(m.rooms_total)} <span className="lc-dot">·</span> {levelName(m.path_name)}</>} />
      ))}</div>)}
  </>);
}
