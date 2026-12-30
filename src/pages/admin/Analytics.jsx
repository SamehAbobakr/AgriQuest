import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const n = (v) => Number(v || 0).toLocaleString('en');
const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const div = (a, b) => (b ? a / b : null);
const day = (ago) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
const STAGES = { signups: 'سجل حساب', active: 'نشط', chose_path: 'اختار مسارا', started_first_room: 'بدأ أول غرفة', solved_first_task: 'حل أول مهمة', completed_room: 'أكمل غرفة', completed_path: 'أكمل مسارا' };

function Table({ rows, cols, empty = 'لا توجد بيانات في هذه الفترة.' }) {
  if (!rows?.length) return <p className="ax-empty">{empty}</p>;
  return <div className="ax-scroll"><table><thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.slice(0, 10).map((r, i) => <tr key={i}>{cols.map(([h, f]) => <td key={h}>{f(r)}</td>)}</tr>)}</tbody></table></div>;
}
const Panel = ({ title, hint, children }) => <section className="card"><h3>{title}</h3>{hint && <p className="ax-empty">{hint}</p>}{children}</section>;

function Funnel({ steps }) {
  if (!steps?.length) return <p className="ax-empty">لا توجد بيانات للقمع بعد.</p>;
  const top = steps[0].users || 1;
  const loss = steps.map((s, i) => (i ? 1 - (div(s.users, steps[i - 1].users) ?? 1) : 0));
  const worst = loss.indexOf(Math.max(...loss));
  return <ol className="ax-funnel">{steps.map((s, i) => <li key={s.stage} className={worst && i === worst ? 'leak' : ''}>
    <span>{STAGES[s.stage] || s.stage}</span><i><b style={{ width: `${Math.min(100, (s.users / top) * 100)}%` }} /></i>
    <strong>{n(s.users)}</strong><small>{i ? `${pct(1 - loss[i])} من السابق` : ''}</small></li>)}</ol>;
}

function Daily({ rows = [] }) {
  const max = Math.max(1, ...rows.map((r) => r.active));
  return rows.length ? <div className="ax-days" dir="ltr">{rows.map((r) => <i key={r.date} title={`${r.date}: ${r.active}`} style={{ height: `${(r.active / max) * 100}%` }} />)}</div> : <p className="ax-empty">لا يوجد نشاط في الفترة.</p>;
}

function UtmBuilder() {
  const [f, setF] = useState({ url: window.location.origin, utm_source: 'facebook', utm_medium: 'social', utm_campaign: '' });
  const [copied, setCopied] = useState(false);
  let link = '';
  try { const u = new URL(f.url); ['utm_source', 'utm_medium', 'utm_campaign'].forEach((k) => f[k] && u.searchParams.set(k, f[k].trim().toLowerCase().replace(/\s+/g, '_'))); link = u.toString(); } catch { link = ''; }
  const set = (k) => (e) => { setCopied(false); setF({ ...f, [k]: e.target.value }); };
  const sel = (k, list) => <select value={f[k]} onChange={set(k)} aria-label={k}>{list.map((x) => <option key={x}>{x}</option>)}</select>;
  return <Panel title="منشئ روابط الحملات" hint="استخدم رابطا مختلفا لكل إعلان أو منشور حتى يظهر مصدره في التقارير.">
    <div className="ax-bar"><input dir="ltr" value={f.url} onChange={set('url')} aria-label="رابط الصفحة" />
      {sel('utm_source', ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'linkedin'])}{sel('utm_medium', ['social', 'paid', 'referral', 'email'])}
      <input placeholder="اسم الحملة" value={f.utm_campaign} onChange={set('utm_campaign')} /></div>
    {f.utm_campaign && link && <p><code dir="ltr">{link}</code>{' '}<button className="btn sm" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'تم النسخ' : 'نسخ الرابط'}</button></p>}
  </Panel>;
}

function exportCsv(rows) {
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const text = '\ufeff' + [['username', 'lastActivity', 'joins', 'completions'], ...rows.map((r) => [r.username, r.lastActivity, r.joins, r.completions])].map((r) => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = 'inactive-learners.csv'; a.click(); URL.revokeObjectURL(a.href);
}

export default function Analytics({ me }) {
  const [days, setDays] = useState(30); const [tab, setTab] = useState('home');
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setD(null); setErr('');
    const { data, error } = await supabase.rpc('admin_analytics_report', { p_start: day(days - 1), p_end: day(0), p_path: null, p_module: null, p_room: null, p_task_kind: null });
    if (error || data?.ok === false) setErr(error?.message || data.error); else setD(data);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const head = <div className="ax-bar"><div className="tabs">{[['home', 'الملخص'], ['mkt', 'التسويق'], ['content', 'المحتوى'], ['keep', 'الاحتفاظ']].map(([k, l]) => <button key={k} className={`btn${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="الفترة"><option value={7}>آخر 7 أيام</option><option value={30}>آخر 30 يوما</option><option value={90}>آخر 90 يوما</option></select></div>;
  if (!d) return <>{head}{err ? <p className="err">تعذر تحميل التحليلات: {err} <button className="btn ghost sm" onClick={load}>إعادة المحاولة</button></p> : <p>جار التحميل…</p>}</>;

  const { kpis = {}, users = {}, learning = {}, tasks = {}, content = {}, engagement = {} } = d;
  const acq = content.acquisition || {};
  const delta = (k) => { const x = kpis[k]; const c = x?.previous ? (x.value - x.previous) / x.previous : null; return c == null ? null : <small className={c < 0 ? 'down' : 'up'}>{c > 0 ? '+' : ''}{pct(c)} عن الفترة السابقة</small>; };
  const at = (s) => learning.funnel?.find((x) => x.stage === s)?.users;
  const conv = [['المصدر', (r) => <bdi>{r.source}</bdi>], ['الزوار', (r) => n(r.visitors)], ['التسجيلات', (r) => n(r.signUps)], ['معدل التحويل', (r) => <strong>{pct(div(r.signUps, r.visitors))}</strong>]];
  const room = [['الغرفة', (r) => <bdi>{r.title}</bdi>], ['انضم', (r) => n(r.entered)], ['أكمل', (r) => n(r.completed)], ['الإكمال', (r) => pct(r.completion)]];
  const cohorts = users.retention?.cohorts;

  return <div className="ax">{head}
    {tab === 'home' && <>
      <div className="ax-kpis">{[['مستخدمون جدد', n(kpis.new_users?.value), delta('new_users')], ['نشطون آخر 30 يوما', n(kpis.active_30?.value), delta('active_30')],
        ['معدل التفعيل', pct(div(at('solved_first_task'), at('signups'))), <small key="a">من المسجلين حلوا أول مهمة</small>],
        ['الالتصاق (يومي ÷ شهري)', pct(div(kpis.active_today?.value, kpis.active_30?.value)), <small key="s">نشطو اليوم من نشطي الشهر</small>]].map(([l, v, s]) => <div key={l} className="card"><span>{l}</span><strong>{v}</strong>{s}</div>)}</div>
      <Panel title="رحلة المتعلم" hint="المرحلة الحمراء هي أكبر تسرب، ابدأ التحسين منها."><Funnel steps={learning.funnel} /></Panel>
      <Panel title="المستخدمون النشطون يوميا"><Daily rows={engagement.daily} /></Panel>
      {d.insights?.length > 0 && <Panel title="ما يحتاج تصرفا">{d.insights.slice(0, 5).map((x, i) => <p key={i}><strong>{x.title}</strong> {x.description || x.body || x.detail || x.message}</p>)}</Panel>}
    </>}
    {tab === 'mkt' && <>
      <Panel title="من أين يأتي المسجلون؟"><Table rows={acq.sources} cols={conv} /></Panel>
      <Panel title="الحملات"><Table rows={acq.campaigns} cols={[['الحملة', (r) => <bdi>{r.campaign}</bdi>], ...conv]} /></Panel>
      <UtmBuilder />
      <Panel title="أكثر الصفحات زيارة"><Table rows={acq.topPages} cols={[['الصفحة', (r) => <bdi dir="ltr">{r.path}</bdi>], ['الزوار', (r) => n(r.visitors)], ['المشاهدات', (r) => n(r.views)]]} /></Panel>
      <Panel title="الأجهزة"><Table rows={acq.devices} cols={[['الجهاز', (r) => r.device], ['الزوار', (r) => n(r.visitors)]]} /></Panel>
    </>}
    {tab === 'content' && <>
      <Panel title="غرف يتوقف فيها المتعلمون"><Table rows={learning.dropRooms} cols={room} /></Panel>
      <Panel title="الغرف الأكثر انضماما"><Table rows={content.topRooms} cols={room} /></Panel>
      <Panel title="أصعب المهام"><Table rows={tasks.tasks?.filter((t) => t.attempts > 0).sort((a, b) => a.success - b.success)} cols={[['المهمة', (r) => <bdi>{r.title}</bdi>], ['المحاولات', (r) => n(r.attempts)], ['النجاح', (r) => pct(r.success)]]} /></Panel>
      <Panel title="تقييمات الغرف"><Table rows={content.ratings} cols={[['الغرفة', (r) => <bdi>{r.roomTitle}</bdi>], ['المتوسط من 10', (r) => Number(r.average).toFixed(1)], ['العدد', (r) => n(r.count)]]} /></Panel>
    </>}
    {tab === 'keep' && <>
      <Panel title="الاحتفاظ حسب شهر التسجيل" hint="نسبة من رجع في الشهر نفسه ثم في الشهور التالية."><Table rows={cohorts} cols={[['الشهر', (r) => r.month], ['العدد', (r) => n(r.size)], ...['m0', 'm1', 'm2', 'm3'].map((m, i) => [`شهر ${i}`, (r) => <span className="ax-heat" style={{ '--v': r[m] || 0 }}>{pct(r[m])}</span>])]} /></Panel>
      <Panel title="متعلمون توقفوا" hint="أرسل لهم تذكيرا أو إشعارا بآخر غرفة.">
        {users.churned?.length > 0 && (me?.is_owner || me?.permissions.includes('analytics.export')) && <button className="btn ghost sm" onClick={() => exportCsv(users.churned)}>تصدير القائمة CSV</button>}
        <Table rows={users.churned} cols={[['المستخدم', (r) => <bdi>@{r.username}</bdi>], ['آخر نشاط', (r) => new Date(r.lastActivity).toLocaleDateString('ar-EG')], ['أكمل', (r) => n(r.completions)]]} /></Panel>
    </>}
  </div>;
}
