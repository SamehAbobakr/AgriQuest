import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const fmt = (d) => d.toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');

export default function SessionPlanner({ userId, path, pct }) {
  const key = `session:${userId}:${path.slug}`;
  const [days] = useState(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }));
  const [day, setDay] = useState(1); const [hour, setHour] = useState(15);
  const [booked, setBooked] = useState(() => { try { const v = Number(localStorage.getItem(key)); return v > Date.now() ? v : null; } catch { return null; } });
  const at = new Date(days[day]); at.setHours(hour, 0, 0, 0);
  const calendar = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(`جلسة مذاكرة: ${path.name}`)}&dates=${stamp(at)}/${stamp(new Date(at.getTime() + 3600000))}&details=${encodeURIComponent(`${window.location.origin}/paths/${path.slug}`)}`;
  const save = (v) => { setBooked(v); try { if (v) localStorage.setItem(key, String(v)); else localStorage.removeItem(key); } catch { /* storage blocked */ } };
  return (<section className="card pd-planner" aria-label="تخطيط الجلسة القادمة">
    <small className="muted">{path.name}</small>
    <div className="sp-bar" role="progressbar" aria-label="تقدمك في المسار" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
    <h3>خطط لجلستك القادمة</h3>
    <p className="muted">تحديد موعد ثابت يساعدك على الاستمرار. اختر يوما ووقتا.</p>
    <div className="sp-box">
      <b><CalendarDays size={16} aria-hidden /> اختر اليوم والوقت</b>
      <div className="sp-days">{days.map((d, i) => <button type="button" key={i} disabled={i === 0} aria-pressed={day === i} aria-label={d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })} onClick={() => setDay(i)}>{d.toLocaleDateString('ar-EG', { weekday: 'narrow' })}</button>)}</div>
      <div className="sp-time">
        <button type="button" aria-label="ساعة أبكر" disabled={hour <= 6} onClick={() => setHour(hour - 1)}><ChevronRight size={18} aria-hidden /></button>
        <b>{at.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}</b>
        <button type="button" aria-label="ساعة متأخرة" disabled={hour >= 23} onClick={() => setHour(hour + 1)}><ChevronLeft size={18} aria-hidden /></button>
      </div>
    </div>
    <a className="btn" href={calendar} target="_blank" rel="noopener noreferrer" onClick={() => save(at.getTime())}>احجز الجلسة</a>
    <small className="muted">يفتح تقويم Google، واضغط «حفظ» هناك ليصلك التذكير.</small>
    {booked && <p className="note" role="status">آخر موعد اخترته: {fmt(new Date(booked))} <button type="button" className="link" onClick={() => save(null)}>مسح</button></p>}
  </section>);
}
