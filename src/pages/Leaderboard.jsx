import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Crown } from 'lucide-react';
import { supabase } from '../lib/supabase';

const PERIODS = { weekly: 'الأسبوع', monthly: 'الشهر', overall: 'الإجمالي' };

function Player({ r, names, me, kind }) {
  return (<Link to={`/u/${r.username}`} className={`ldr-card ${kind} ${me ? 'me' : ''}`}>
    <span className="ldr-rank">{r.rnk}</span>
    {r.avatar_url ? <img className="ldr-ava" src={r.avatar_url} alt="" /> : <span className="ldr-ava" aria-hidden>{r.username[0]}</span>}
    <span className="ldr-who"><b><bdi>{r.username}</bdi></b><span>[المستوى <bdi>{r.level}</bdi>] [{names[r.level] || '—'}]</span></span>
    <span className="ldr-stats">
      <span>النقاط<b><bdi>{r.pts}</bdi></b></span>
      <span>الغرف<b><bdi>{r.rooms ?? '—'}</bdi></b></span>
      <span>التغير<b>{!r.chg ? '—' : r.chg > 0 ? <span className="ok"><ArrowUp size={14} aria-hidden /><bdi>{r.chg}</bdi></span> : <span className="err"><ArrowDown size={14} aria-hidden /><bdi>{-r.chg}</bdi></span>}</b></span>
    </span>
    {kind === 'first' && <span className="ldr-crown" aria-hidden><Crown size={34} /></span>}
  </Link>);
}

export default function Leaderboard() {
  const [period, setPeriod] = useState('weekly'); const [data, setData] = useState(null); const [names, setNames] = useState({}); const [err, setErr] = useState('');
  useEffect(() => { supabase.from('levels').select('level,name_ar').then(({ data: l }) => setNames(Object.fromEntries((l || []).map((x) => [x.level, x.name_ar])))); }, []);
  useEffect(() => {
    let live = true; setData(null); setErr('');
    supabase.rpc('leaderboard', { p_period: period, p_limit: 50 }).then(({ data: d, error }) => { if (live) error ? setErr('تعذر تحميل الترتيب') : setData(d); });
    return () => { live = false; };
  }, [period]);
  const rows = data?.rows || []; const myId = data?.me?.user_id;
  const card = (r, kind) => <Player key={r.user_id} r={r} names={names} me={r.user_id === myId} kind={kind} />;
  return (<>
    <h1 className="section-title" style={{ marginTop: 8 }}>المتصدرون</h1>
    <div className="ldr-bar">
      <div className="ldr-seg" role="group" aria-label="فترة الترتيب">{Object.entries(PERIODS).map(([k, v]) => <button type="button" key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{v}</button>)}</div>
      {data?.me && <span>ترتيبك <b className="ldr-mine">#<bdi>{data.me.rnk}</bdi></b></span>}
    </div>
    {err && <p className="err" role="alert">{err}</p>}
    {!data && !err && <p className="muted">جار التحميل…</p>}
    {data && rows.length === 0 && <p className="muted">لا توجد نقاط في هذه الفترة بعد. كن أول المتصدرين!</p>}
    {rows.length > 0 && <>
      {card(rows[0], 'first')}
      <div className="ldr-grid">{rows.slice(1, 5).map((r) => card(r, 'top'))}</div>
      {rows.slice(5).map((r) => card(r, 'line'))}
      {data.me && !rows.some((r) => r.user_id === myId) && card(data.me, 'line')}
    </>}
  </>);
}
