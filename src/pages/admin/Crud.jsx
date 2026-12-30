import { Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { uploadImage } from '../../lib/upload';
import { invalidateCache } from '../../lib/dataCache';
import RichEditor from './RichEditor';
import ImageHeight from './ImageHeight';
import { iconColor, isIcon, withIcon } from '../../lib/imageSize';
import QuestionsEditor from './QuestionsEditor';
import PageLoader from '../../components/PageLoader';

const PUBLISH_MIGRATION_MSG = 'عمود النشر غير متاح بعد. نفذ ملف supabase/migrations/060_publish_domains_specializations.sql في Supabase SQL Editor أولا.';
const isMissingPublishedColumn = (er) => er?.code === '42703' && /published/i.test(er?.message || '');

export function ImageField({ value, onChange, resizable = false, cover = false }) {
  const [state, setState] = useState(null);
  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setState({ type: 'loading', text: 'جار رفع الصورة…' });
    try {
      const url = await uploadImage(file);
      onChange(url);
      setState({ type: 'success', text: 'تم رفع الصورة بنجاح' });
    } catch (er) {
      setState({ type: 'error', text: er.message || 'فشل رفع الصورة' });
    }
  }
  function chooseUrl(e) {
    const next = e.target.value;
    onChange(next);
    setState(next ? { type: 'manual', text: 'سيُستخدم هذا الرابط مباشرة' } : null);
  }
  return (<div className="img-field">{value && (resizable ? <ImageHeight url={value} onChange={onChange} /> : <img src={value} alt="معاينة الصورة" />)}
    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} />
    <input dir="ltr" placeholder="أو الصق رابط الصورة" value={value ?? ''} onChange={chooseUrl} />
    {cover && value && <label className="img-icon"><input type="checkbox" checked={isIcon(value)} onChange={(e) => onChange(withIcon(value, e.target.checked))} /> دي أيقونة: اعرضها كاملة من غير قص</label>}
    {cover && isIcon(value) && <label className="img-icon">لون الشريط <input type="color" value={iconColor(value)} onChange={(e) => onChange(withIcon(value, true, e.target.value))} /></label>}
    {state && <span className={`note upload-state ${state.type}`} role={state.type === 'error' ? 'alert' : 'status'}>{state.text}</span>}</div>);
}
const blank = (fields, d) => Object.fromEntries(fields.map((f) => [f.key, d?.[f.key] ?? (f.type === 'checkbox' ? false : f.type === 'multi' ? [] : '')]));

export default function Crud({ table, fields, pk = 'id', order = 'position', label, rowBadge, listFilters, defaults, scope, extraLoad, extraSave, onFieldChange, noDelete, toolbar, filter, browse, select = '*' }) {
  const [q, setQ] = useState(''); const [picks, setPicks] = useState({});
  const [rows, setRows] = useState(null); const [opts, setOpts] = useState({}); const [scopeVal, setScopeVal] = useState('');
  const [activeFilter, setActiveFilter] = useState(() => listFilters?.[0]?.key || '');
  const [form, setForm] = useState(null); const [editing, setEditing] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [pubBusy, setPubBusy] = useState(null);
  const hasPublished = fields.some((f) => f.key === 'published' && !f.virtual);

  useEffect(() => {
    const srcs = [...fields.filter((f) => f.optionsFrom), ...(scope ? [scope] : [])];
    Promise.all(srcs.map(async (f) => {
      const { table: t, label: l, value = 'id', select = '*', order: ord } = f.optionsFrom;
      const { data } = await supabase.from(t).select(select).order(ord || (typeof l === 'string' ? l : 'name_ar'));
      return [f.key, (data || []).map((r) => ({ value: r[value], label: typeof l === 'function' ? l(r) : r[l] }))];
    })).then((e) => { const o = Object.fromEntries(e); setOpts(o); if (scope && o[scope.key]?.length) setScopeVal((v) => v || o[scope.key][0].value); });
  }, [table]); // eslint-disable-line

  // Parents pass `filter` as an inline arrow function, so reading it through a ref avoids making `load`
  // change identity on every render (which would re-fetch in a loop).
  const filterRef = useRef(filter); filterRef.current = filter;
  const load = useCallback(async () => {
    if (scope && !scopeVal) return setRows([]);
    let q = supabase.from(table).select(select).order(order);
    if (scope) q = q.eq(scope.key, scopeVal);
    if (filterRef.current) q = filterRef.current(q);
    const { data, error } = await q; if (error) setMsg('تعذر التحميل'); else setRows(data);
  }, [table, order, scope, scopeVal, select]);
  useEffect(() => { load(); }, [load]);

  async function open(row) {
    setMsg(''); setEditing(row || null);
    const base = { ...blank(fields, defaults), ...(row || {}) };
    setForm(base);
    if (row && extraLoad) setForm({ ...base, ...(await extraLoad(row)) });
  }
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v, ...(onFieldChange?.(k, v, f) || {}) }));

  async function save(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    try {
      const payload = {};
      for (const f of fields.filter((x) => !x.virtual)) {
        let v = form[f.key];
        if (f.type === 'number') v = v === '' || v == null ? null : Number(v); else if (v === '' && !f.keepEmpty) v = null;
        payload[f.key] = v;
      }
      if (scope && !editing) payload[scope.key] = scopeVal;
      const q = editing ? supabase.from(table).update(payload).eq(pk, editing[pk]) : supabase.from(table).insert(payload);
      const { data, error } = await q.select().single(); if (error) throw error;
      if (extraSave) await extraSave(data, form);
      setForm(null); invalidateCache(); await load();
    } catch (er) {
      setMsg(isMissingPublishedColumn(er) ? PUBLISH_MIGRATION_MSG : er.code === '23505' ? 'القيمة مكررة (غالبا الـ slug أو الرقم)' : er.message?.includes('cycle') ? 'هذا المتطلب يسبب حلقة مغلقة بين الغرف' : er.message);
    } finally { setBusy(false); }
  }
  async function remove(row) {
    if (!window.confirm('حذف نهائي؟ سيحذف كل ما يرتبط به.')) return;
    const { error } = await supabase.from(table).delete().eq(pk, row[pk]);
    if (error) setMsg('تعذر الحذف'); else { invalidateCache(); load(); }
  }
  async function togglePublished(row) {
    const next = !row.published;
    setMsg(''); setPubBusy(row[pk]);
    try {
      const { error } = await supabase.from(table).update({ published: next }).eq(pk, row[pk]);
      if (error) {
        setMsg(isMissingPublishedColumn(error) ? PUBLISH_MIGRATION_MSG : 'تعذر تحديث حالة النشر');
        return;
      }
      invalidateCache();
      setRows((list) => (list || []).map((x) => (x[pk] === row[pk] ? { ...x, published: next } : x)));
    } catch {
      setMsg('تعذر تحديث حالة النشر');
    } finally {
      setPubBusy(null);
    }
  }
  function control(f) {
    const v = form[f.key]; const c = { id: `f-${f.key}`, required: f.required, disabled: f.lockOnEdit && !!editing };
    const on = (e) => setF(f.key, e.target.value);
    switch (f.type) {
      case 'textarea': return <textarea {...c} rows={4} value={v ?? ''} onChange={on} />;
      case 'rich': return <RichEditor id={c.id} value={v} onChange={(x) => setF(f.key, x)} />;
      case 'questions': return <QuestionsEditor value={v} onChange={(x) => setF(f.key, x)} />;
      case 'select': return <select {...c} value={v ?? ''} onChange={on}><option value="">—</option>{(f.options || opts[f.key] || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
      case 'checkbox': return <input {...c} type="checkbox" checked={!!v} onChange={(e) => setF(f.key, e.target.checked)} />;
      case 'multi': return <div className="checks">{(opts[f.key] || []).filter((o) => o.value !== editing?.id).map((o) => (
        <label key={o.value} className="inline"><input type="checkbox" checked={v.includes(o.value)} onChange={(e) => setF(f.key, e.target.checked ? [...v, o.value] : v.filter((x) => x !== o.value))} />{o.label}</label>))}</div>;
      case 'image': return <ImageField value={v} resizable={f.key === 'image_url'} cover={f.key === 'cover_url'} onChange={(x) => setF(f.key, x)} />;
      default: return <input {...c} type={f.type === 'number' ? 'number' : 'text'} step={f.type === 'number' ? 'any' : undefined} pattern={f.pattern} dir={f.ltr ? 'ltr' : undefined} value={v ?? ''} onChange={on} />;
    }
  }
  const activeFilterObj = listFilters?.find((x) => x.key === activeFilter);
  const tabRows = rows && activeFilterObj?.match ? rows.filter(activeFilterObj.match) : rows;
  const norm = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  const shownRows = browse && tabRows ? tabRows.filter((r) => norm(browse.text(r)).includes(norm(q))
    && browse.selects.every((s) => !picks[s.key] || s.get(r) === picks[s.key])) : tabRows;
  return (<section>
    <div className="row">
      {scope && <label className="inline">{scope.label}<select value={scopeVal} onChange={(e) => setScopeVal(e.target.value)}>{(opts[scope.key] || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
      <span className="grow" />{toolbar}
      <button className="btn" onClick={() => open(null)} disabled={scope && !scopeVal}>إضافة</button>
    </div>
    {listFilters?.length > 0 && rows && (
      <div className="crud-filters" role="tablist" aria-label="تصفية القائمة">
        {listFilters.map((lf) => {
          const cnt = lf.match ? rows.filter(lf.match).length : rows.length;
          const on = activeFilter === lf.key;
          return (
            <button key={lf.key} type="button" role="tab" aria-selected={on} className={`crud-filter${on ? ' on' : ''}`} onClick={() => setActiveFilter(lf.key)}>
              <span>{lf.label}</span><bdi className="chip">{cnt}</bdi>
            </button>
          );
        })}
      </div>
    )}
    {browse && rows && (
      <div className="lc-tools">
        <div className="lc-search">
          <Search size={18} aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={browse.placeholder} aria-label={browse.placeholder} />
          {q && <button type="button" className="lc-clear" onClick={() => setQ('')} aria-label="مسح البحث"><X size={16} aria-hidden /></button>}
        </div>
        <div className="lc-filters">
          {browse.selects.map((s) => (
            <select key={s.key} value={picks[s.key] || ''} onChange={(e) => setPicks({ ...picks, [s.key]: e.target.value })} aria-label={`تصفية حسب ${s.label}`}>
              <option value="">{`${s.label}: الكل`}</option>
              {s.options(rows).map(([v, l]) => <option key={v} value={v}>{`${s.label}: ${l}`}</option>)}
            </select>
          ))}
        </div>
      </div>
    )}
    {msg && !form && <p className="err" role="alert">{msg}</p>}
    {rows === null && <PageLoader compact text="جار التحميل…" />}
    {shownRows?.length === 0 && <p className="muted">{rows?.length ? 'لا توجد عناصر مطابقة لهذه التصفية.' : 'لا توجد عناصر بعد. اضغط «إضافة» للبدء.'}</p>}
    <ul className="list">{shownRows?.map((r) => (<li key={r[pk]} className="card row">
      <span className="crud-row-label">{label(r)}{rowBadge && rowBadge(r)}</span>
      <span className="acts">
        {hasPublished && <button type="button" className="btn ghost pub-toggle" disabled={pubBusy === r[pk]} onClick={() => togglePublished(r)} title={`${r.published ? 'إلغاء نشر' : 'نشر'}: ${label(r)}`}>{pubBusy === r[pk] ? 'جار…' : r.published ? 'إلغاء النشر' : 'نشر'}</button>}
        <button type="button" className="btn ghost" onClick={() => open(r)}>تعديل</button>
        {!noDelete && <button type="button" className="btn ghost danger" onClick={() => remove(r)}>حذف</button>}</span></li>))}</ul>
    {form && (<form className="card form" onSubmit={save}>
      <h3>{editing ? 'تعديل' : 'إضافة'}</h3>
      {fields.map((f) => (<div key={f.key} className="field"><label htmlFor={`f-${f.key}`}>{f.label}</label>{control(f)}{f.help && <small className="muted">{f.help}</small>}</div>))}
      {msg && <p className="err" role="alert">{msg}</p>}
      <div className="row"><button className="btn" disabled={busy}>حفظ</button><button type="button" className="btn ghost" onClick={() => setForm(null)}>إلغاء</button></div>
    </form>)}
  </section>);
}
