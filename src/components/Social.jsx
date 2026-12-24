import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, Facebook, Github, Globe, Linkedin, Twitter } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { uploadImage } from '../lib/upload';
import { useAuth } from '../context/AuthContext';
import PageLoader from './PageLoader';

const SITES = {
  linkedin: ['LinkedIn', Linkedin, /(^|\.)linkedin\.com$/], github: ['GitHub', Github, /^(www\.)?github\.com$/],
  facebook: ['Facebook', Facebook, /(^|\.)facebook\.com$/], x: ['X (Twitter)', Twitter, /^(www\.)?(x|twitter)\.com$/],
  website: ['موقعك', Globe, /./],
};

function Avatar({ p, className = 'avatar' }) {
  return p.avatar_url ? <img className={className} src={p.avatar_url} alt="" loading="lazy" decoding="async" /> : <span className={className} aria-hidden>{(p.username || '?')[0]}</span>;
}

export function ProfileLinks({ links }) {
  const list = Object.entries(SITES).filter(([k]) => links?.[k]);
  if (!list.length) return null;
  return <div className="plinks">{list.map(([k, [label, Icon]]) => (
    <a key={k} href={links[k]} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={label} title={label}><Icon size={20} aria-hidden /></a>))}</div>;
}

// مربع 320×320 من منتصف الصورة، حتى لا نرفع ملفات كبيرة
async function squareImage(file) {
  const img = await createImageBitmap(file); const s = Math.min(img.width, img.height);
  const c = document.createElement('canvas'); c.width = c.height = 320;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320);
  const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.85));
  return new File([blob], 'avatar', { type: blob.type });
}

function cleanLink(key, value) {
  const v = value.trim(); if (!v) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    u.protocol = 'https:';
    if (SITES[key][2].test(u.hostname) && u.hostname.includes('.')) return u.href;
  } catch { /* رابط غير صالح */ }
  throw new Error(`رابط ${SITES[key][0]} غير صحيح`);
}

export function ProfileEditor({ profile, onSaved }) {
  const [name, setName] = useState(profile.full_name || ''); const [links, setLinks] = useState(profile.links || {});
  const [avatar, setAvatar] = useState(profile.avatar_url || ''); const [busy, setBusy] = useState(''); const [msg, setMsg] = useState(null);
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    setBusy('up'); setMsg(null);
    try { setAvatar(await uploadImage(await squareImage(f), 'avatars')); }
    catch (x) { setMsg({ err: true, t: x.message || 'تعذر رفع الصورة' }); }
    setBusy('');
  }
  async function save(e) {
    e.preventDefault(); setMsg(null);
    let clean;
    try { clean = Object.fromEntries(Object.keys(SITES).map((k) => [k, cleanLink(k, links[k] || '')]).filter(([, v]) => v)); }
    catch (x) { return setMsg({ err: true, t: x.message }); }
    setBusy('save');
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() || null, avatar_url: avatar || null, links: clean }).eq('id', profile.id);
    setBusy('');
    if (error) return setMsg({ err: true, t: 'تعذر الحفظ، حاول مرة أخرى' });
    setLinks(clean); setMsg({ t: 'تم حفظ التغييرات' }); onSaved();
  }
  return (<section className="panel"><h2>تعديل الملف الشخصي</h2>
    <form className="form" onSubmit={save}>
      <div className="ava-edit"><Avatar p={{ ...profile, avatar_url: avatar }} className="ava-prev" />
        <label className="btn ghost sm"><Camera size={16} aria-hidden /> {busy === 'up' ? 'جار الرفع…' : 'اختر صورة'}
          <input className="sr" type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} disabled={!!busy} /></label>
        {avatar && <button type="button" className="btn ghost sm" onClick={() => setAvatar('')}>إزالة الصورة</button>}</div>
      <label>الاسم الكامل<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
      {Object.entries(SITES).map(([k, [label]]) => (
        <label key={k}>{label}<input dir="ltr" inputMode="url" maxLength={190} placeholder="https://" value={links[k] || ''} onChange={(e) => setLinks({ ...links, [k]: e.target.value })} /></label>))}
      {msg && <p className={msg.err ? 'err' : 'ok'} role="status">{msg.t}</p>}
      <button className="btn" disabled={!!busy}>{busy === 'save' ? 'جار الحفظ…' : 'حفظ التغييرات'}</button>
    </form></section>);
}

export function FollowBox({ id }) {
  const { user } = useAuth(); const nav = useNavigate(); const uid = user?.id;
  const [n, setN] = useState({ followers: 0, following: 0 }); const [mine, setMine] = useState(null);
  const [tab, setTab] = useState(''); const [list, setList] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ver, setVer] = useState(0);
  useEffect(() => { setTab(''); setErr(''); }, [id]);
  useEffect(() => {
    let alive = true;
    const count = (col) => supabase.from('follows').select('*', { count: 'exact', head: true }).eq(col, id);
    Promise.all([count('following_id'), count('follower_id')]).then(([a, b]) => { if (alive) setN({ followers: a.count || 0, following: b.count || 0 }); });
    setMine(null);
    if (uid && uid !== id) supabase.from('follows').select('following_id').eq('follower_id', uid).eq('following_id', id).maybeSingle().then(({ data }) => { if (alive) setMine(!!data); });
    return () => { alive = false; };
  }, [id, uid, ver]);
  useEffect(() => {
    if (!tab) return; setList(null);
    const [col, other] = tab === 'followers' ? ['following_id', 'follower_id'] : ['follower_id', 'following_id'];
    supabase.from('follows').select(`p:profiles!follows_${other}_fkey(username,avatar_url)`).eq(col, id).order('created_at', { ascending: false }).limit(100)
      .then(({ data }) => setList((data || []).map((x) => x.p)));
  }, [tab, id, ver]);
  async function toggle() {
    if (!user) return nav('/login');
    setBusy(true); setErr('');
    const { error } = mine ? await supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', id)
      : await supabase.from('follows').insert({ following_id: id });
    setBusy(false); if (error) setErr('تعذر تنفيذ الطلب'); setVer((v) => v + 1);
  }
  return (<div className="follow">
    <div className="fcounts">{[['followers', 'المتابعون'], ['following', 'يتابع']].map(([k, label]) => (
      <button key={k} type="button" aria-expanded={tab === k} onClick={() => setTab(tab === k ? '' : k)}><b>{n[k]}</b> {label}</button>))}</div>
    {user?.id !== id && <button type="button" className={`btn ${mine ? 'ghost' : ''}`} disabled={busy || (!!user && mine === null)} onClick={toggle}>{mine ? 'إلغاء المتابعة' : 'متابعة'}</button>}
    {err && <p className="err" role="alert">{err}</p>}
    {tab && <ul className="flist">{list === null ? <li className="flist-loading"><PageLoader compact text="جار التحميل…" /></li> : list.length === 0 ? <li className="muted">لا يوجد أحد بعد.</li>
      : list.map((p) => <li key={p.username}><Link to={`/u/${p.username}`} onClick={() => setTab('')}><Avatar p={p} /><bdi>{p.username}</bdi></Link></li>)}</ul>}
  </div>);
}
