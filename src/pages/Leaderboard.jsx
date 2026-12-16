import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { supabase } from '../lib/supabase';
const PERIODS = { weekly: 'الأسبوع', monthly: 'الشهر', overall: 'الإجمالي' };
function Change({ v }) {
  if (v == null || v === 0) return <span className="muted"><Minus size={14} aria-hidden /> <span className="sr">بلا تغيير</span></span>;
  return v > 0 ? <span className="ok"><ArrowUp size={14} aria-hidden /> <bdi>+{v}</bdi></span> : <span className="err"><ArrowDown size={14} aria-hidden /> <bdi>{v}</bdi></span>;
}
function Row({ r, names, me }) {
  return (<tr className={me ? 'me' : ''}><td><span className={`rk ${r.rnk <= 3 ? `r${r.rnk}` : ''}`}>{r.rnk}</span></td>
    <td><Link className="user" to={`/u/${r.username}`}>{r.avatar_url ? <img src={r.avatar_url} alt="" /> : <span className="ava" aria-hidden>{r.username[0]}</span>}<bdi>{r.username}</bdi></Link></td>
    <td>{names[r.level]}</td><td><bdi>{r.pts}</bdi></td><td><Change v={r.chg} /></td></tr>);
}
export default function Leaderboard() {
  const [period, setPeriod] = useState('weekly'); const [data, setData] = useState(null); const [names, setNames] = useState({}); const [err, setErr] = useState('');
  useEffect(() => { supabase.from('levels').select('level,name_ar').then(({ data: l }) => setNames(Object.fromEntries((l || []).map((x) => [x.level, x.name_ar])))); }, []);
  useEffect(() => {
    setData(null); setErr('');
    supabase.rpc('leaderboard', { p_period: period, p_limit: 50 }).then(({ data: d, error }) => (error ? setErr('تعذر تحميل الترتيب') : setData(d)));
  }, [period]);
  const inList = data?.me && data.rows.some((r) => r.user_id === data.me.user_id);
  return (<>
    <h1 className="section-title" style={{ marginTop: 8 }}>المتصدرون</h1>
    <nav className="tabs" aria-label="فترة الترتيب">{Object.entries(PERIODS).map(([k, v]) => (
      <button key={k} className={`btn ghost ${period === k ? 'on' : ''}`} aria-pressed={period === k} onClick={() => setPeriod(k)}>{v}</button>))}</nav>
    <p className="muted">{period === 'overall' ? 'مجموع كل النقاط المكتسبة.' : 'النقاط المكتسبة في هذه الفترة فقط (بتوقيت UTC، والأسبوع يبدأ الاثنين).'} التغير مقارنة بالترتيب قبل 24 ساعة.</p>
    {err && <p className="err" role="alert">{err}</p>}
    {!data && !err && <p className="muted">جار التحميل…</p>}
    {data?.rows.length === 0 && <p className="muted">لا توجد نقاط في هذه الفترة بعد. كن أول المتصدرين!</p>}
    {data?.rows.length > 0 && <div className="scroll"><table className="tbl"><thead><tr><th>الترتيب</th><th>المتعلم</th><th>المستوى</th><th>XP</th><th>التغير</th></tr></thead>
      <tbody>{data.rows.map((r) => <Row key={r.user_id} r={r} names={names} me={r.user_id === data.me?.user_id} />)}
        {data.me && !inList && <><tr><td colSpan={5} className="muted">ترتيبك</td></tr><Row r={data.me} names={names} me /></>}</tbody></table></div>}
  </>);
}
