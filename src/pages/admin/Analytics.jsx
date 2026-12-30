import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Check, Copy, Link2, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { analyticsStatus } from '../../lib/analytics';
import { isMissingFunctionError } from '../../lib/supabaseErrors';
import PageLoader from '../../components/PageLoader';

const EVENT_LABELS = {
  page_view: 'زيارة صفحة',
  sign_up: 'تسجيل حساب جديد',
  login: 'تسجيل دخول',
  logout: 'تسجيل خروج',
  room_join: 'انضمام لغرفة',
  room_complete: 'إكمال غرفة',
  lab_complete: 'حل مختبر',
  certificate_issue: 'إصدار شهادة',
  custom: 'تفاعل',
};

const DEVICE_LABELS = {
  mobile: 'هاتف',
  tablet: 'جهاز لوحي',
  desktop: 'كمبيوتر',
  unknown: 'غير محدد',
};

const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '0%');

export default function Analytics() {
  const [days, setDays] = useState(30);
  const [rep, setRep] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Built-in UTM link builder for marketing campaigns
  const [utm, setUtm] = useState({ path: '/', source: 'facebook', medium: 'social', campaign: '' });
  const [copied, setCopied] = useState(false);

  const status = analyticsStatus();

  const load = useCallback(async (d = days) => {
    setBusy(true); setMsg('');
    const { data, error } = await supabase.rpc('analytics_report', { p_days: d });
    setBusy(false);
    if (error) {
      setMsg(
        isMissingFunctionError(error.message)
          ? 'قسم التحليلات غير مفعل بعد. نفذ ملف supabase/migrations/077_analytics_tracking.sql في Supabase SQL Editor أولا.'
          : error.message.includes('forbidden')
            ? 'هذا القسم للمشرفين فقط.'
            : 'تعذر تحميل بيانات التحليلات.'
      );
      return;
    }
    setRep(data || {});
  }, [days]);

  useEffect(() => { load(days); }, [days, load]);

  const builtUrl = (() => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://agriquest.eg';
    const p = utm.path.startsWith('/') ? utm.path : `/${utm.path}`;
    const sp = new URLSearchParams();
    if (utm.source.trim()) sp.set('utm_source', utm.source.trim());
    if (utm.medium.trim()) sp.set('utm_medium', utm.medium.trim());
    if (utm.campaign.trim()) sp.set('utm_campaign', utm.campaign.trim());
    const qs = sp.toString();
    return `${base}${p}${qs ? `?${qs}` : ''}`;
  })();

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(builtUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('انسخ رابط الحملة:', builtUrl);
    }
  };

  if (!rep && !msg) return <PageLoader compact text="جار تحميل التحليلات…" />;
  if (msg && !rep) return <p className="err" role="alert">{msg}</p>;

  const t = rep?.totals || {};
  const daily = rep?.daily || [];
  const sources = rep?.sources || [];
  const campaigns = rep?.campaigns || [];
  const devices = rep?.devices || [];
  const topPages = rep?.top_pages || [];
  const recent = rep?.recent || [];
  const maxViews = Math.max(1, ...daily.map((x) => Number(x.page_views) || 0));
  const totalDev = Math.max(1, devices.reduce((n, d) => n + (Number(d.visitors) || 0), 0));

  const kpis = [
    ['الزوار الفريدون', t.visitors ?? 0],
    ['المسجلون النشطون', t.signed_in_users ?? 0],
    ['إجمالي الحسابات', t.total_profiles ?? 0],
    ['مشاهدات الصفحات', t.page_views ?? 0],
    ['تسجيلات جديدة', t.sign_ups ?? 0],
    ['تسجيلات الدخول', t.logins ?? 0],
    ['انضمام لغرفة', t.room_joins ?? 0],
    ['إكمال غرفة', t.room_completes ?? 0],
    ['حل مختبر', t.lab_completes ?? 0],
    ['شهادات صادرة', t.certificates ?? 0],
  ];

  return (
    <section className="an-page">
      <div className="an-head">
        <div>
          <h2><BarChart3 size={22} aria-hidden /> التحليلات والتسويق</h2>
          <p className="muted">تتبع الزوار ومصادر الحملات (UTM) ونشاط المستخدمين المسجلين داخل المنصة.</p>
        </div>
        <div className="an-controls">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" className={`btn ${days === d ? '' : 'ghost'} sm`} onClick={() => setDays(d)}>
              {d} يوم
            </button>
          ))}
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => load(days)}>
            <RefreshCw size={14} aria-hidden /> تحديث
          </button>
        </div>
      </div>

      {/* Connection status badges */}
      <div className="an-status">
        <span className="pill an-ok">● التتبع الداخلي (Supabase) نشط</span>
        <span className={`pill${status.ga4 ? ' an-ok' : ''}`}>
          {status.ga4 ? `● Google Analytics 4 (${status.gaId})` : '○ Google Analytics 4: أضف VITE_GA_MEASUREMENT_ID'}
        </span>
        <span className={`pill${status.metaPixel ? ' an-ok' : ''}`}>
          {status.metaPixel ? `● Meta Pixel (${status.metaId})` : '○ Meta Pixel: أضف VITE_META_PIXEL_ID'}
        </span>
      </div>

      {msg && <p className="err" role="alert">{msg}</p>}

      {/* KPI Grid */}
      <div className="an-kpis">
        {kpis.map(([label, val]) => (
          <div key={label} className="card an-kpi">
            <strong><bdi>{Number(val).toLocaleString('en-US')}</bdi></strong>
            <span>{label}</span>
          </div>
        ))}
      </div>

      {/* Conversion Funnel */}
      <div className="card an-card">
        <h3>قمع التحويل (Conversion Funnel)</h3>
        <div className="an-funnel">
          {[
            ['زائر فريد', t.visitors ?? 0, '100%'],
            ['تسجيل حساب', t.sign_ups ?? 0, pct(t.sign_ups ?? 0, t.visitors ?? 0)],
            ['انضمام لغرفة', t.room_joins ?? 0, pct(t.room_joins ?? 0, t.visitors ?? 0)],
            ['إكمال غرفة', t.room_completes ?? 0, pct(t.room_completes ?? 0, t.room_joins ?? 0)],
          ].map(([label, count, rate]) => (
            <div key={label} className="an-funnel-step">
              <span>{label}</span>
              <strong><bdi>{Number(count).toLocaleString('en-US')}</bdi></strong>
              <small>{rate}</small>
            </div>
          ))}
        </div>
      </div>

      {/* Daily Chart */}
      {daily.length > 0 && (
        <div className="card an-card">
          <h3>المشاهدات اليومية</h3>
          <div className="an-bars" role="img" aria-label="رسم بياني للمشاهدات اليومية">
            {daily.map((d) => (
              <div key={d.day} className="an-bar-col" title={`${d.day}: ${d.page_views} مشاهدة، ${d.visitors} زائر`}>
                <i style={{ height: `${Math.max(4, Math.round(((Number(d.page_views) || 0) / maxViews) * 100))}%` }} />
                <span>{d.day.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sources + Devices */}
      <div className="an-two">
        <div className="card an-card">
          <h3>مصادر الزيارات</h3>
          {!sources.length ? <p className="muted">لا توجد بيانات بعد.</p> : (
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th>المصدر</th><th>زوار</th><th>تسجيلات</th><th>انضمام</th></tr></thead>
                <tbody>
                  {sources.map((s) => (
                    <tr key={s.source}>
                      <td><bdi>{s.source}</bdi></td>
                      <td>{s.visitors}</td>
                      <td>{s.sign_ups}</td>
                      <td>{s.room_joins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card an-card">
          <h3>الأجهزة</h3>
          {!devices.length ? <p className="muted">لا توجد بيانات بعد.</p> : (
            <div className="an-devices">
              {devices.map((d) => {
                const share = Math.round(((Number(d.visitors) || 0) / totalDev) * 100);
                return (
                  <div key={d.device} className="an-dev-row">
                    <div className="an-dev-top">
                      <span>{DEVICE_LABELS[d.device] || d.device}</span>
                      <b><bdi>{d.visitors}</bdi> ({share}%)</b>
                    </div>
                    <div className="mini"><span style={{ width: `${share}%` }} /></div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Campaigns + Top Pages */}
      <div className="an-two">
        <div className="card an-card">
          <h3>الحملات التسويقية (UTM Campaigns)</h3>
          {!campaigns.length ? <p className="muted">شارك رابطا يحتوي على <code>utm_campaign</code> لتظهر النتائج هنا.</p> : (
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th>الحملة</th><th>المصدر</th><th>زوار</th><th>تسجيلات</th></tr></thead>
                <tbody>
                  {campaigns.map((c) => (
                    <tr key={`${c.campaign}:${c.source}:${c.medium}`}>
                      <td><bdi>{c.campaign}</bdi></td>
                      <td><bdi>{c.source}</bdi></td>
                      <td>{c.visitors}</td>
                      <td>{c.sign_ups}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card an-card">
          <h3>أكثر الصفحات زيارة</h3>
          {!topPages.length ? <p className="muted">لا توجد زيارات بعد.</p> : (
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th>الصفحة</th><th>المشاهدات</th><th>زوار</th></tr></thead>
                <tbody>
                  {topPages.map((p) => (
                    <tr key={p.path}>
                      <td dir="ltr">{p.path}</td>
                      <td>{p.views}</td>
                      <td>{p.visitors}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Built-in UTM Link Generator */}
      <div className="card an-card">
        <h3><Link2 size={18} aria-hidden /> صانع روابط الحملات التسويقية (UTM Builder)</h3>
        <div className="an-utm-grid">
          <label>الصفحة المستهدفة<input dir="ltr" value={utm.path} onChange={(e) => setUtm({ ...utm, path: e.target.value })} placeholder="/rooms/agri-eng-workshop-safety" /></label>
          <label>المصدر (utm_source)<input dir="ltr" value={utm.source} onChange={(e) => setUtm({ ...utm, source: e.target.value })} placeholder="facebook / instagram / whatsapp" /></label>
          <label>الوسيلة (utm_medium)<input dir="ltr" value={utm.medium} onChange={(e) => setUtm({ ...utm, medium: e.target.value })} placeholder="social / ad / bio" /></label>
          <label>اسم الحملة (utm_campaign)<input dir="ltr" value={utm.campaign} onChange={(e) => setUtm({ ...utm, campaign: e.target.value })} placeholder="winter_launch_2027" /></label>
        </div>
        <div className="an-utm-out">
          <input dir="ltr" readOnly value={builtUrl} aria-label="رابط الحملة الجاهز" />
          <button type="button" className="btn sm" onClick={copyUrl}>
            {copied ? <><Check size={14} aria-hidden /> تم النسخ</> : <><Copy size={14} aria-hidden /> نسخ الرابط</>}
          </button>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="card an-card">
        <h3>أحدث الأنشطة</h3>
        {!recent.length ? <p className="muted">لا توجد أحداث مسجلة خلال هذه الفترة.</p> : (
          <div className="scroll">
            <table className="tbl">
              <thead><tr><th>الوقت</th><th>الحدث</th><th>المستخدم</th><th>الصفحة</th><th>الجهاز</th><th>المصدر</th></tr></thead>
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id}>
                    <td>{new Date(e.created_at).toLocaleString('ar-EG')}</td>
                    <td>{EVENT_LABELS[e.event_name] || e.event_name}</td>
                    <td>{e.username ? <bdi>@{e.username}</bdi> : <span className="muted">زائر</span>}</td>
                    <td dir="ltr">{e.path || '—'}</td>
                    <td>{DEVICE_LABELS[e.device] || '—'}</td>
                    <td><bdi>{e.utm_source || e.utm_campaign || 'مباشر'}</bdi></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
