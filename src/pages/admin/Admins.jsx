import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const ERR = { forbidden: 'ليست لديك صلاحية لهذه العملية', permission_escalation: 'لا يمكنك منح صلاحية لا تملكها', owner_required: 'هذه العملية للمالك فقط', invalid_input: 'البيانات غير مكتملة أو غير صحيحة', auth_required: 'سجل الدخول من جديد' };
const when = (d) => (d ? new Date(d).toLocaleString('ar-EG') : '—');
const name = (u) => u.full_name || u.username;

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  if (data && data.ok === false) throw new Error(ERR[data.error] || data.error);
  return data;
}

// مطابقة لمنطق admin_effective_permissions في 084 (للمعاينة)
function effective(all, role, allow, deny) {
  const got = new Set([...role, ...allow].filter((c) => !deny.includes(c)));
  all.forEach((p) => { if (got.has(`${p.group_key}.manage`)) got.add(p.code); });
  return all.filter((p) => got.has(p.code) && !deny.includes(p.code)
    && !(p.code === `${p.group_key}.manage` && all.some((d) => d.group_key === p.group_key && deny.includes(d.code)))).map((p) => p.code);
}

function Perms({ all, me, value, onChange, inherited }) {
  const [q, setQ] = useState('');
  const member = !!inherited;
  const locked = (p) => !me.is_owner && (p.owner_only || !me.permissions.includes(p.code));
  const set = (list, v) => { const next = { ...value }; list.filter((p) => !locked(p)).forEach((p) => { if (v) next[p.code] = v; else delete next[p.code]; }); onChange(next); };
  const groups = {};
  all.filter((p) => (p.label_ar + p.code).includes(q)).forEach((p) => (groups[p.group_key] ||= []).push(p));
  return (<div>
    <input placeholder="ابحث عن صلاحية" value={q} onChange={(e) => setQ(e.target.value)} />
    {Object.entries(groups).map(([k, list]) => (<fieldset key={k} className="adm-group">
      <legend>{list[0].group_label_ar}</legend>
      <button type="button" className="btn ghost sm" onClick={() => set(list, 'allow')}>تحديد الكل</button>{' '}
      <button type="button" className="btn ghost sm" onClick={() => set(list)}>إلغاء الكل</button>
      {list.map((p) => (<label key={p.code} className="adm-perm">
        {member ? (
          <select value={value[p.code] || ''} disabled={locked(p)} onChange={(e) => set([p], e.target.value)}>
            <option value="">{inherited.includes(p.code) ? 'من الدور ✓' : 'غير ممنوحة'}</option>
            <option value="allow">إضافة</option><option value="deny">منع</option>
          </select>
        ) : <input type="checkbox" checked={!!value[p.code]} disabled={locked(p)} onChange={(e) => set([p], e.target.checked && 'allow')} />}
        <span>{p.label_ar}</span>
      </label>))}
    </fieldset>))}
  </div>);
}

function Modal({ title, onClose, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="adm-back"><div className="card adm-modal" role="dialog" aria-modal="true" aria-label={title}>
    <h2>{title}</h2>{children}<button className="btn ghost" onClick={onClose}>إغلاق</button></div></div>;
}

function MemberForm({ data, me, target, onDone }) {
  const [user, setUser] = useState(target);
  const [q, setQ] = useState(''); const [found, setFound] = useState([]);
  const [roleId, setRoleId] = useState(target?.role?.id || '');
  const [notes, setNotes] = useState(target?.notes || '');
  const [over, setOver] = useState(() => Object.fromEntries([...(target?.allow || []).map((c) => [c, 'allow']), ...(target?.deny || []).map((c) => [c, 'deny'])]));
  const [confirming, setConfirming] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const isNew = !target || target.is_legacy;
  const pick = (v) => Object.keys(over).filter((c) => over[c] === v);
  const inherited = data.roles.find((r) => r.id === roleId)?.permissions || [];
  const after = effective(data.permissions, inherited, pick('allow'), pick('deny'));
  const before = target?.permissions || [];
  const label = (c) => data.permissions.find((p) => p.code === c)?.label_ar || c;
  const search = async (e) => { e.preventDefault(); try { setFound((await rpc('admin_search_users', { p_query: q })).users); setMsg(''); } catch (x) { setMsg(x.message); } };
  async function save() {
    setBusy(true);
    try {
      await rpc(isNew ? 'admin_add_member' : 'admin_update_member', { p_user_id: user.user_id, p_role_id: roleId || null, p_allow: pick('allow'), p_deny: pick('deny'), p_notes: notes || null });
      onDone();
    } catch (x) { setMsg(x.message); setBusy(false); }
  }
  if (!user) return (<form onSubmit={search}>
    <input placeholder="اسم المستخدم أو البريد" value={q} onChange={(e) => setQ(e.target.value)} /> <button className="btn">بحث</button>
    {msg && <p className="err">{msg}</p>}
    {found.map((u) => <p key={u.id}>{name(u)} <small dir="ltr">{u.email}</small>{' '}
      <button type="button" className="btn ghost sm" disabled={u.is_admin} onClick={() => setUser({ ...u, user_id: u.id })}>{u.is_admin ? 'مسؤول بالفعل' : 'اختيار'}</button></p>)}
  </form>);
  return (<>
    <p>{name(user)} <small dir="ltr">{user.email}</small></p>
    <label>الدور <select value={roleId} onChange={(e) => setRoleId(e.target.value)}>
      <option value="">بدون دور (صلاحيات مخصصة)</option>{data.roles.map((r) => <option key={r.id} value={r.id}>{r.name_ar}</option>)}</select></label>
    <label>ملاحظات<textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <Perms all={data.permissions} me={me} value={over} onChange={(v) => { setOver(v); setConfirming(false); }} inherited={inherited} />
    <details><summary>الصلاحيات النهائية ({after.length})</summary><p>{after.map(label).join('، ') || 'لا توجد'}</p></details>
    {confirming && <div className="card">
      <p>ستضاف: {after.filter((c) => !before.includes(c)).map(label).join('، ') || 'لا شيء'}</p>
      <p>ستزال: {before.filter((c) => !after.includes(c)).map(label).join('، ') || 'لا شيء'}</p></div>}
    {msg && <p className="err">{msg}</p>}
    <button className="btn" disabled={busy} onClick={confirming ? save : () => setConfirming(true)}>{confirming ? 'تأكيد الحفظ' : 'مراجعة التغييرات'}</button>
  </>);
}

function RoleForm({ data, me, role, onDone }) {
  const [n, setN] = useState(role.name_ar || ''); const [d, setD] = useState(role.description || '');
  const [sel, setSel] = useState(() => Object.fromEntries((role.permissions || []).map((c) => [c, 'allow'])));
  const [msg, setMsg] = useState('');
  const run = async (fn, args, q) => { if (q && !confirm(q)) return; try { await rpc(fn, args); onDone(); } catch (x) { setMsg(x.message); } };
  const affected = (role.assigned_admins || []).map(name).join('، ');
  return (<>
    <label>اسم الدور<input value={n} onChange={(e) => setN(e.target.value)} /></label>
    <label>الوصف<input value={d} onChange={(e) => setD(e.target.value)} /></label>
    {affected && <p className="note">سيتأثر بالتعديل: {affected}</p>}
    <Perms all={data.permissions} me={me} value={sel} onChange={setSel} />
    {msg && <p className="err">{msg}</p>}
    <button className="btn" onClick={() => run('admin_save_role', { p_role_id: role.id || null, p_key: role.key || `role_${Date.now().toString(36)}`, p_name_ar: n, p_name_en: role.name_en || null, p_description: d, p_permissions: Object.keys(sel) }, affected && `سيتغير وصول: ${affected}. متابعة؟`)}>حفظ الدور</button>{' '}
    {role.id && !role.is_system && <button className="btn ghost danger" onClick={() => run('admin_delete_role', { p_role_id: role.id }, 'حذف الدور نهائيا؟')}>حذف الدور</button>}
  </>);
}

function Audit({ admins }) {
  const [f, setF] = useState({ actor: '', search: '', from: '', to: '', page: 0 });
  const [res, setRes] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    rpc('admin_list_audit', { p_limit: 30, p_offset: f.page * 30, p_actor: f.actor || null, p_search: f.search || null, p_from: f.from ? new Date(`${f.from}T00:00`).toISOString() : null, p_to: f.to ? new Date(`${f.to}T23:59:59`).toISOString() : null })
      .then((r) => live && (setRes(r), setMsg(''))).catch((x) => live && setMsg(x.message));
    return () => { live = false; };
  }, [f]);
  const set = (k) => (e) => setF({ ...f, page: 0, [k]: e.target.value });
  return (<div className="card">
    <div className="adm-row"><select value={f.actor} onChange={set('actor')}><option value="">كل المسؤولين</option>{admins.map((a) => <option key={a.user_id} value={a.user_id}>{name(a)}</option>)}</select>
      <input placeholder="نوع العملية أو العنصر" value={f.search} onChange={set('search')} />
      <input type="date" aria-label="من" value={f.from} onChange={set('from')} /><input type="date" aria-label="إلى" value={f.to} onChange={set('to')} /></div>
    {msg ? <p className="err">{msg}</p> : !res ? <p>جار التحميل…</p> : !res.rows.length ? <p>لا توجد عمليات مطابقة.</p> : res.rows.map((r) => (
      <details key={r.id}><summary>{r.success ? '✅' : '⛔'} {r.actor_full_name || r.actor_username} — <bdi>{r.action}</bdi> {r.target_label} — {when(r.created_at)}</summary>
        <pre dir="ltr">{JSON.stringify({ before: r.before_data, after: r.after_data, error: r.error_message }, null, 2)}</pre></details>))}
    <button className="btn ghost sm" disabled={!f.page} onClick={() => setF({ ...f, page: f.page - 1 })}>السابق</button>{' '}
    <button className="btn ghost sm" disabled={!res || (f.page + 1) * 30 >= res.total} onClick={() => setF({ ...f, page: f.page + 1 })}>التالي</button>
  </div>);
}

export default function Admins({ me }) {
  const [data, setData] = useState(null); const [msg, setMsg] = useState('');
  const [tab, setTab] = useState('admins'); const [edit, setEdit] = useState(null);
  const load = useCallback(() => rpc('admin_management_overview').then((d) => { setData(d); setMsg(''); }).catch((x) => setMsg(x.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return msg ? <p className="err">{msg} <button className="btn ghost sm" onClick={load}>إعادة المحاولة</button></p> : <p>جار التحميل…</p>;
  const can = (c) => me.is_owner || me.permissions.includes(c);
  const done = () => { setEdit(null); load(); };
  const act = async (q, fn, args) => { if (!confirm(q)) return; try { await rpc(fn, args); load(); } catch (x) { setMsg(x.message); } };
  return (<>
    <div className="adm-kpis">{[['إجمالي المسؤولين', data.kpis.total], ['النشطون', data.kpis.active], ['الموقوفون', data.kpis.suspended], ['آخر نشاط', when(data.kpis.last_activity)]].map(([l, v]) => <div key={l} className="card"><small>{l}</small><strong>{v}</strong></div>)}</div>
    <div className="tabs">{[['admins', 'المسؤولون'], ['roles', 'الأدوار'], ['audit', 'سجل العمليات']].filter(([k]) => k !== 'audit' || can('admins.audit.view')).map(([k, l]) => <button key={k} className={`btn${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    {msg && <p className="err">{msg}</p>}
    {tab === 'admins' && <>
      {can('admins.create') && <button className="btn" onClick={() => setEdit({ member: null })}>إضافة مسؤول جديد</button>}
      <div className="card adm-scroll"><table><thead><tr>{['المسؤول', 'الدور', 'الحالة', 'أضيف في', 'آخر دخول', 'العمليات', 'الصلاحيات', ''].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
        {data.admins.map((a) => <tr key={a.user_id}>
          <td>{a.avatar_url && <img src={a.avatar_url} alt="" width="28" height="28" />} {name(a)}<br /><small dir="ltr">{a.email}</small></td>
          <td>{a.role.name_ar}</td><td>{a.status === 'active' ? 'نشط' : 'موقوف'}</td><td>{when(a.added_at)}</td><td>{when(a.last_login)}</td><td>{a.operations_count}</td><td>{a.permissions.length}</td>
          <td>{!a.is_owner && a.user_id !== me.user_id && <div className="adm-row">
            {can(a.is_legacy ? 'admins.create' : 'admins.edit') && <button className="btn ghost sm" onClick={() => setEdit({ member: a })}>الصلاحيات</button>}
            {!a.is_legacy && can('admins.suspend') && <button className="btn ghost sm" onClick={() => act(`${a.status === 'active' ? 'إيقاف' : 'تفعيل'} ${name(a)}؟`, 'admin_set_member_status', { p_user_id: a.user_id, p_status: a.status === 'active' ? 'suspended' : 'active' })}>{a.status === 'active' ? 'إيقاف' : 'تفعيل'}</button>}
            {!a.is_legacy && can('admins.delete') && <button className="btn ghost danger sm" onClick={() => act(`إزالة ${name(a)} من المسؤولين؟`, 'admin_remove_member', { p_user_id: a.user_id })}>إزالة</button>}
          </div>}</td></tr>)}
      </tbody></table></div></>}
    {tab === 'roles' && <>
      {can('admins.roles.manage') && <button className="btn" onClick={() => setEdit({ role: {} })}>إنشاء دور</button>}
      {data.roles.map((r) => <div key={r.id} className="card"><h3>{r.name_ar}</h3><p>{r.description}</p><small>{r.permissions.length} صلاحية، {r.assigned_count} مسؤول</small>{' '}
        {can('admins.roles.manage') && <button className="btn ghost sm" onClick={() => setEdit({ role: r })}>تعديل</button>}</div>)}</>}
    {tab === 'audit' && <Audit admins={data.admins} />}
    {edit && <Modal title={edit.role ? 'الدور' : 'صلاحيات المسؤول'} onClose={() => setEdit(null)}>
      {edit.role ? <RoleForm data={data} me={me} role={edit.role} onDone={done} /> : <MemberForm data={data} me={me} target={edit.member} onDone={done} />}</Modal>}
  </>);
}
