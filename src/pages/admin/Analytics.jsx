import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  EyeOff,
  Filter,
  FlaskConical,
  Info,
  LayoutDashboard,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { isMissingFunctionError } from '../../lib/supabaseErrors';
import PageLoader from '../../components/PageLoader';

const PAGE_SIZE = 20;

const KPI_LABELS = {
  total_registered: 'إجمالي الحسابات',
  active_today: 'نشط اليوم',
  active_7: 'نشط 7 أيام',
  active_30: 'نشط 30 يوم',
  new_users: 'تسجيلات جديدة',
  total_paths: 'إجمالي المسارات',
  published_rooms: 'غرف منشورة',
  total_tasks: 'إجمالي المهام',
  attempts: 'محاولات',
  completions: 'إكمالات',
};

const FUNNEL_LABELS = {
  registration: 'التسجيل',
  chose_path: 'اختيار مسار',
  started_first_room: 'بداية أول غرفة',
  solved_first_task: 'حل أول مهمة',
  completed_room: 'إكمال غرفة',
  completed_path: 'إكمال مسار',
};

const KIND_LABELS = {
  all: 'كل المهام',
  question: 'سؤال / حساب',
  flag: 'Flag',
  lab: 'مختبر',
};

const DIFFICULTY_LABELS = {
  easy: 'سهل',
  medium: 'متوسط',
  hard: 'صعب',
  insane: 'مجنون',
};

const SEVERITY_LABELS = {
  danger: 'مرتفع',
  warning: 'تنبيه',
  info: 'معلومات',
  success: 'نجاح',
};

const CONTENT_COUNT_LABELS = {
  paths: 'مسارات',
  publishedPaths: 'مسارات منشورة',
  modules: 'موديولات',
  publishedModules: 'موديولات منشورة',
  rooms: 'غرف',
  publishedRooms: 'غرف منشورة',
  tasks: 'مهام',
  publishedRoomsWithTasks: 'غرف منشورة بها مهام',
  unpublishedRooms: 'غرف غير منشورة',
  roomsWithoutTasks: 'غرف بلا مهام',
  modulesWithoutRooms: 'موديولات بلا غرف',
  unpublishedTasks: 'مهام في غرف غير منشورة',
  needsReview: 'تحتاج مراجعة',
};

const SORT_LABELS = {
  activity: 'النشاط',
  joins: 'الانضمامات',
  completions: 'الإكمالات',
  attempts: 'المحاولات',
  xp: 'النقاط',
};

const n = (value) => Number(value ?? 0);
const fmt = (value) => n(value).toLocaleString('en-US');
const fmt1 = (value) => n(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
const rate = (value) => `${Math.round(n(value) * 100)}%`;
const pct = (part, whole) => (n(whole) > 0 ? `${Math.round((n(part) / n(whole)) * 100)}%` : '0%');
const pct1 = (part, whole) => (n(whole) > 0 ? `${Math.round((n(part) / n(whole)) * 1000) / 10}%` : '0%');

function deltaPct(current, previous) {
  if (previous === null || previous === undefined || n(previous) === 0) return null;
  return ((n(current) - n(previous)) / Math.abs(n(previous))) * 100;
}

const iso = (date) => date.toISOString().slice(0, 10);

function defaultRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { start: iso(start), end: iso(end) };
}

function emptyFilters() {
  return { ...defaultRange(), path: '', module: '', room: '', kind: '' };
}

function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('ar-EG');
}

function csvValue(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename, rows) {
  if (!rows.length) return;
  const header = Object.keys(rows[0]).join(',');
  const body = rows.map((row) => Object.values(row).map(csvValue).join(',')).join('\n');
  const blob = new Blob([`\ufeff${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function rpcErrorMessage(error) {
  if (!error) return '';
  if (isMissingFunctionError(error.message)) {
    return 'قسم التحليلات غير مفعل بعد. نفذ ملف supabase/migrations/083_analytics_dashboard.sql في Supabase SQL Editor أولا.';
  }
  if (error.message.includes('forbidden')) return 'هذه الصفحة للمشرفين فقط.';
  if (error.message.includes('invalid_range')) return 'الفترة الزمنية غير صحيحة: يجب أن يكون بداية التاريخ قبل أو يساوي نهايته.';
  if (error.message.includes('period_too_large')) return 'المدة الأقصى المدعومة هي 366 يوما.';
  if (error.message.includes('permissions') || error.message.includes('permission denied')) return 'لا تملك صلاحية الوصول إلى هذه البيانات.';
  return 'تعذر تحميل بيانات التحليلات. راجع الجلسة وأعد المحاولة.';
}

function Section({ id, title, subtitle, actions, children }) {
  return (
    <section className="card an-section" id={id}>
      <div className="an-section-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }) {
  return <p className="an-empty muted">{children}</p>;
}

function DataTable({ columns, rows, empty, rowKey }) {
  return (
    <div className="scroll">
      <table className="tbl an-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={column.className}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="an-empty">{empty}</td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={rowKey ? rowKey(row, index) : index}>
                {columns.map((column) => (
                  <td key={column.key} className={column.className}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function HBar({ label, value, max, color = 'var(--lime)', suffix = '' }) {
  const width = n(max) > 0 ? Math.min(100, (n(value) / n(max)) * 100) : 0;
  return (
    <div className="an-hbar">
      <div className="an-hbar-top">
        <span>{label}</span>
        <span><bdi>{fmt(value)}</bdi>{suffix}</span>
      </div>
      <div className="an-hbar-track">
        <i style={{ width: `${width}%`, background: color }} />
      </div>
    </div>
  );
}

function DailyChart({ rows }) {
  if (!rows.length) return <Empty>لا توجد نشاطات مسجلة في هذه الفترة.</Empty>;
  const max = Math.max(1, ...rows.map((row) => Math.max(n(row.active), n(row.events))));
  return (
    <div className="an-chart" role="img" aria-label="نشاط المستخدمين والأحداث يوميا">
      {rows.map((row) => (
        <div className="an-chart-col" key={row.date}>
          <div className="an-chart-bars">
            <i
              className="an-bar-active"
              style={{ height: `${Math.max(2, (n(row.active) / max) * 100)}%` }}
              title={`${row.date}: ${fmt(row.active)} مستخدم نشط`}
            />
            <i
              className="an-bar-events"
              style={{ height: `${Math.max(2, (n(row.events) / max) * 100)}%` }}
              title={`${row.date}: ${fmt(row.events)} حدث`}
            />
          </div>
          <span>{row.date.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

function MiniBars({ rows, valueKey = 'events', labelKey = 'label', color = 'var(--lime)' }) {
  if (!rows.length) return <Empty>لا توجد بيانات.</Empty>;
  const max = Math.max(1, ...rows.map((row) => n(row[valueKey])));
  return (
    <div className="an-minibars">
      {rows.map((row) => (
        <div className="an-minibar" key={row[labelKey] ?? row.valueKey}>
          <div className="an-minibar-top">
            <span>{row[labelKey]}</span>
            <span><bdi>{fmt(n(row[valueKey]))}</bdi></span>
          </div>
          <div className="an-hbar-track">
            <i style={{ width: `${Math.max(2, (n(row[valueKey]) / max) * 100)}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function KpiCard({ label, kpi }) {
  const previous = kpi.previous === null || kpi.previous === undefined ? null : n(kpi.previous);
  const delta = deltaPct(kpi.value, kpi.previous);
  let deltaText = 'بدون مقارنة';
  let deltaState = '';
  if (kpi.previous !== null && kpi.previous !== undefined) {
    if (n(kpi.previous) === 0) {
      deltaText = n(kpi.value) > 0 ? 'من صفر' : '—';
    } else {
      deltaText = `${delta >= 0 ? '+' : ''}${fmt1(delta)}%`;
      deltaState = delta > 0 ? 'up' : delta < 0 ? 'down' : '';
    }
  }
  return (
    <div className="card an-kpi an-kpi-card">
      <div className="an-kpi-head">
        <span>{label}</span>
        {kpi.available === false && <span className="pill">بدون مقارنة</span>}
      </div>
      <strong><bdi>{fmt(kpi.value)}</bdi></strong>
      {previous !== null && <small className={`an-delta ${deltaState}`}>{deltaText}</small>}
      <details className="an-kpi-help">
        <summary>معرف المؤشر</summary>
        <p>{kpi.definition || '—'}</p>
        {kpi.note && <p>{kpi.note}</p>}
      </details>
    </div>
  );
}

function InsightCard({ item }) {
  const Icon = item.severity === 'success' ? CheckCircle2 : item.severity === 'info' ? Info : AlertTriangle;
  return (
    <article className={`an-insight sev-${item.severity || 'info'}`}>
      <div className="an-insight-head">
        <Icon size={19} aria-hidden />
        <h3>{item.title}</h3>
        <span className="pill">{SEVERITY_LABELS[item.severity] || item.severity}</span>
      </div>
      <p>{item.detail}</p>
      <dl>
        <div><dt>المؤشر</dt><dd><bdi>{item.metric || '—'}</bdi></dd></div>
        {item.currentValue !== undefined && <div><dt>القيمة الحالية</dt><dd><bdi>{fmt(item.currentValue)}</bdi></dd></div>}
        {item.previousValue !== undefined && <div><dt>القيمة السابقة</dt><dd><bdi>{fmt(item.previousValue)}</bdi></dd></div>}
        {item.period && <div><dt>الفترة</dt><dd>{item.period}</dd></div>}
      </dl>
      {item.action && <p className="an-action"><b>إجراء مقترح:</b> {item.action}</p>}
    </article>
  );
}

function UserTable({
  users,
  meta,
  loading,
  error,
  queryInput,
  onQueryChange,
  sort,
  onSortChange,
  dir,
  onDirectionChange,
  page,
  onPageChange,
  onExport,
}) {
  const total = n(meta?.total);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, totalPages - 1);
  const start = total === 0 ? 0 : current * PAGE_SIZE + 1;
  const end = Math.min(total, (current + 1) * PAGE_SIZE);

  return (
    <div className="an-user-table">
      <div className="an-user-toolbar">
        <label className="an-search">
          <Search size={16} aria-hidden />
          <input
            type="search"
            value={queryInput}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="ابحث باسم المستخدم أو البريد..."
            aria-label="بحث في المستخدمين"
          />
          {queryInput && (
            <button type="button" className="an-clear" onClick={() => onQueryChange('')} aria-label="مسح البحث">
              <X size={14} aria-hidden />
            </button>
          )}
        </label>
        <div className="an-user-controls">
          <select value={sort} onChange={(event) => onSortChange(event.target.value)} aria-label="ترتيب المستخدمين">
            {Object.entries(SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button type="button" className="btn ghost sm" onClick={() => onDirectionChange(dir === 'desc' ? 'asc' : 'desc')}>
            {dir === 'desc' ? 'تنازلي' : 'تصاعدي'}
          </button>
          <button type="button" className="btn ghost sm" disabled={!users.length} onClick={() => onExport(users)}>
            تصدير هذه الصفحة
          </button>
        </div>
      </div>

      {error && <p className="err" role="alert">{error}</p>}

      <DataTable
        rows={loading ? Array.from({ length: 5 }, (_, index) => ({ __skeleton: index })) : users}
        empty={queryInput ? 'لا توجد نتائج مطابقة للبحث.' : 'لا يوجد مستخدمون.'}
        rowKey={(row) => row.__skeleton ?? row.username}
        columns={[
          { key: 'username', label: 'المستخدم', render: (row) => row.__skeleton ? <span className="an-skeleton-line" /> : <bdi>@{row.username}</bdi> },
          { key: 'level', label: 'المستوى', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : fmt(row.level) },
          { key: 'xp', label: 'النقاط', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : <bdi>{fmt(row.xp)}</bdi> },
          { key: 'activity', label: 'النشاط', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : fmt(row.activity) },
          { key: 'joins', label: 'الانضمامات', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : fmt(row.joins) },
          { key: 'completions', label: 'الإكمالات', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : fmt(row.completions) },
          { key: 'attempts', label: 'المحاولات', render: (row) => row.__skeleton ? <span className="an-skeleton-line short" /> : fmt(row.attempts) },
        ]}
      />

      <div className="an-pager">
        <span>
          عرض <bdi>{fmt(start)}</bdi>–<bdi>{fmt(end)}</bdi> من <bdi>{fmt(total)}</bdi>
          <small> · صفحة {current + 1} من {totalPages} · {PAGE_SIZE} لكل صفحة</small>
        </span>
        <div className="an-pager-actions">
          <button type="button" className="btn ghost sm" disabled={current === 0 || loading} onClick={() => onPageChange(current - 1)}>
            <ChevronRight size={15} aria-hidden /> السابق
          </button>
          <button type="button" className="btn ghost sm" disabled={current >= totalPages - 1 || loading} onClick={() => onPageChange(current + 1)}>
            التالي <ChevronLeft size={15} aria-hidden />
          </button>
        </div>
      </div>
      <p className="an-note muted">لا ترجع RPC البريد الإلكتروني أو كلمات المرور أو الرموز. هذا العرض تجميعي فقط.</p>
    </div>
  );
}

export default function Analytics() {
  const [filters, setFilters] = useState(emptyFilters);
  const [report, setReport] = useState(null);
  const [reportState, setReportState] = useState({ loading: true, error: '' });
  const [users, setUsers] = useState([]);
  const [usersMeta, setUsersMeta] = useState({ total: 0 });
  const [usersState, setUsersState] = useState({ loading: true, error: '' });
  const [options, setOptions] = useState({ paths: [], modules: [], rooms: [] });
  const [optionsError, setOptionsError] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('activity');
  const [dir, setDir] = useState('desc');
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  const visibleModules = useMemo(() => (
    filters.path ? options.modules.filter((module) => module.path_id === filters.path) : options.modules
  ), [filters.path, options.modules]);

  const visibleRooms = useMemo(() => {
    if (filters.module) return options.rooms.filter((room) => room.module_id === filters.module);
    if (filters.path) return options.rooms.filter((room) => room.path_id === filters.path);
    return options.rooms;
  }, [filters.module, filters.path, options.rooms]);

  useEffect(() => {
    let alive = true;
    supabase
      .from('paths')
      .select('id,name_ar,slug,published')
      .order('name_ar')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setOptionsError(rpcErrorMessage(error));
        else setOptions((current) => ({ ...current, paths: data || [] }));
      });
    supabase
      .from('modules')
      .select('id,title,path_id,published')
      .order('title')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setOptionsError(rpcErrorMessage(error));
        else setOptions((current) => ({ ...current, modules: data || [] }));
      });
    supabase
      .from('rooms')
      .select('id,title,module_id,path_id,published')
      .order('title')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setOptionsError(rpcErrorMessage(error));
        else setOptions((current) => ({ ...current, rooms: data || [] }));
      });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput), 250);
    return () => clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    let alive = true;
    setReportState((current) => ({ ...current, loading: true, error: '' }));
    supabase
      .rpc('admin_analytics_report', {
        p_start: filters.start,
        p_end: filters.end,
        p_path: filters.path || null,
        p_module: filters.module || null,
        p_room: filters.room || null,
        p_task_kind: filters.kind || null,
      })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setReportState({ loading: false, error: rpcErrorMessage(error) });
        else {
          setReport(data);
          setReportState({ loading: false, error: '' });
        }
      });
    return () => { alive = false; };
  }, [filters.start, filters.end, filters.path, filters.module, filters.room, filters.kind, refreshKey]);

  useEffect(() => {
    if (page > 0 && page >= Math.max(1, Math.ceil(n(usersMeta.total) / PAGE_SIZE))) {
      setPage(Math.max(0, Math.ceil(n(usersMeta.total) / PAGE_SIZE) - 1));
    }
  }, [page, usersMeta.total]);

  useEffect(() => {
    let alive = true;
    setUsersState((current) => ({ ...current, loading: true, error: '' }));
    supabase
      .rpc('admin_analytics_users_page', {
        p_start: filters.start,
        p_end: filters.end,
        p_path: null,
        p_module: null,
        p_room: null,
        p_task_kind: null,
        p_query: query || null,
        p_sort: sort,
        p_dir: dir,
        p_limit: PAGE_SIZE,
        p_offset: page * PAGE_SIZE,
      })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setUsersState({ loading: false, error: rpcErrorMessage(error) });
          return;
        }
        setUsers(data?.users || []);
        setUsersMeta(data?.meta || { total: 0 });
        setUsersState({ loading: false, error: '' });
      });
    return () => { alive = false; };
  }, [filters.start, filters.end, query, sort, dir, page, refreshKey]);

  const updateFilter = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(0);
  };

  const changeQuery = (value) => {
    setQueryInput(value);
    setPage(0);
  };

  const changeSort = (value) => {
    setSort(value);
    setPage(0);
  };

  const changeDirection = (value) => {
    setDir(value);
    setPage(0);
  };

  const applyPreset = (days) => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    updateFilter({ start: iso(start), end: iso(end) });
  };

  const resetAll = () => {
    setFilters(emptyFilters());
    setQueryInput('');
    setQuery('');
    setSort('activity');
    setDir('desc');
    setPage(0);
  };

  const exportUsers = (rows) => {
    downloadCsv('analytics-users-page.csv', rows.map((row) => ({
      username: row.username,
      level: row.level,
      xp: row.xp,
      activity: row.activity,
      joins: row.joins,
      completions: row.completions,
      attempts: row.attempts,
    })));
  };

  if (!report && reportState.loading) return <PageLoader compact text="جار تحميل لوحة التحليلات…" />;
  if (!report && reportState.error) {
    return (
      <div className="card an-error">
        <h2><AlertTriangle size={22} aria-hidden /> تعذر تحميل التحليلات</h2>
        <p className="err" role="alert">{reportState.error}</p>
        <button type="button" className="btn" onClick={() => setRefreshKey((value) => value + 1)}>
          <RefreshCw size={16} aria-hidden /> إعادة المحاولة
        </button>
      </div>
    );
  }

  const kpis = Object.entries(report?.kpis || {}).map(([key, value]) => ({ key, label: KPI_LABELS[key] || key, ...value }));
  const meta = report?.meta || {};
  const usersReport = report?.users || {};
  const learning = report?.learning || {};
  const tasks = report?.tasks || {};
  const content = report?.content || {};
  const engagement = report?.engagement || {};
  const insights = report?.insights || [];
  const availability = report?.availability || {};
  const tables = report?.tables || {};
  const acquisition = content.acquisition || {};
  const acquisitionSources = acquisition.sources || [];
  const acquisitionCampaigns = acquisition.campaigns || [];
  const acquisitionDevices = acquisition.devices || [];
  const acquisitionPages = acquisition.topPages || [];
  const taskSummary = tasks.summary || {};
  const funnel = learning.funnel || [];
  const daily = engagement.daily || [];
  const userCohorts = usersReport.retention?.cohorts || [];
  const activeInactive = usersReport.activeInactive || {};
  const userComparison = usersReport.comparison || {};

  return (
    <section className="an-page">
      <div className="an-head">
        <div>
          <h2><BarChart3 size={22} aria-hidden /> لوحة التحليلات</h2>
          <p className="muted">
            بيانات فعلية من Supabase وRPC <code>admin_analytics_report</code> و<code>admin_analytics_users_page</code>، بدون بيانات وهمية أو بريد إلكتروني.
          </p>
        </div>
        <div className="an-controls">
          <span className="pill">{meta.start || '—'} → {meta.end || '—'}</span>
          <span className="pill">{meta.days || '—'} يوم · UTC</span>
          <button type="button" className="btn ghost sm" disabled={reportState.loading} onClick={() => setRefreshKey((value) => value + 1)}>
            <RefreshCw size={14} aria-hidden /> تحديث
          </button>
        </div>
      </div>

      <div className="card an-filters">
        <div className="an-section-head">
          <div>
            <h2><Filter size={19} aria-hidden /> الفلاتر والنطاق الزمني</h2>
            <p className="muted">الاختيارات تطبق مباشرة على التقرير. اترك مسارا أو موديول أو غرفة فارغة للكل.</p>
          </div>
          <button type="button" className="btn ghost sm" onClick={resetAll}>إعادة ضبط</button>
        </div>
        <div className="an-filter-grid">
          <div className="an-presets" role="group" aria-label="المدد الزمنية الجاهزة">
            {[7, 30, 90].map((days) => (
              <button
                key={days}
                type="button"
                className={`btn sm ${meta.days === days ? '' : 'ghost'}`}
                onClick={() => applyPreset(days)}
              >
                {days} يوم
              </button>
            ))}
          </div>
          <label>من
            <input type="date" value={filters.start} onChange={(event) => updateFilter({ start: event.target.value })} />
          </label>
          <label>إلى
            <input type="date" value={filters.end} onChange={(event) => updateFilter({ end: event.target.value })} />
          </label>
          <label>المسار
            <select value={filters.path} onChange={(event) => updateFilter({ path: event.target.value, module: '', room: '' })}>
              <option value="">الكل</option>
              {options.paths.map((path) => <option key={path.id} value={path.id}>{path.name_ar}</option>)}
            </select>
          </label>
          <label>الموديول
            <select value={filters.module} onChange={(event) => updateFilter({ module: event.target.value, room: '' })} disabled={!filters.path && !options.modules.length}>
              <option value="">{filters.path ? 'كل موديولات المسار' : 'الكل'}</option>
              {visibleModules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}
            </select>
          </label>
          <label>الغرفة
            <select value={filters.room} onChange={(event) => updateFilter({ room: event.target.value })} disabled={!visibleRooms.length}>
              <option value="">{filters.module || filters.path ? 'كل الغرف' : 'الكل'}</option>
              {visibleRooms.map((room) => <option key={room.id} value={room.id}>{room.title}</option>)}
            </select>
          </label>
          <label>نوع المهمة
            <select value={filters.kind} onChange={(event) => updateFilter({ kind: event.target.value })}>
              {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {optionsError && <p className="note">{optionsError}</p>}
        {reportState.loading && <p className="note" role="status">جار تحديث التقرير…</p>}
      </div>

      <nav className="an-subnav" aria-label="أقسام لوحة التحليلات">
        <a href="#an-overview">Overview</a>
        <a href="#an-users">Users</a>
        <a href="#an-learning">Learning</a>
        <a href="#an-tasks">Tasks & Labs</a>
        <a href="#an-content">Content</a>
        <a href="#an-engagement">Engagement</a>
        <a href="#an-insights">Insights</a>
      </nav>

      {reportState.error && <p className="err" role="alert">{reportState.error}</p>}

      <Section
        id="an-overview"
        title="Overview و KPIs"
        subtitle="صورة مختصرة بالنطاق المحدد، مع مقارنة بالفترة السابقة نفس الطول."
        actions={<span className="pill"><CalendarDays size={14} aria-hidden /> {meta.days || '—'} يوم</span>}
      >
        <div className="an-kpis">
          {kpis.map((kpi) => <KpiCard key={kpi.key} label={kpi.label} kpi={kpi} />)}
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><Activity size={19} aria-hidden /> قمع التعلم</h3>
            <div className="an-funnel an-funnel-six">
              {funnel.map((stage) => (
                <div className="an-funnel-step" key={stage.stage}>
                  <span>{FUNNEL_LABELS[stage.stage] || stage.stage}</span>
                  <strong><bdi>{fmt(stage.users)}</bdi></strong>
                  <small>{pct(stage.users, funnel[0]?.users)} من التسجيل</small>
                </div>
              ))}
            </div>
          </div>
          <div className="card an-card">
            <h3><Activity size={19} aria-hidden /> النشاط اليومي</h3>
            <DailyChart rows={daily} />
            <div className="an-legend">
              <span><i className="an-dot an-dot-active" /> مستخدمون نشطون</span>
              <span><i className="an-dot an-dot-events" /> أحداث</span>
            </div>
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><Database size={19} aria-hidden /> مصادر الزيارات</h3>
            <DataTable
              rows={acquisitionSources}
              empty="لا توجد أحداث مصدر مسجلة."
              rowKey={(row) => row.source}
              columns={[
                { key: 'source', label: 'المصدر', render: (row) => <bdi>{row.source}</bdi> },
                { key: 'visitors', label: 'الزوار', render: (row) => <bdi>{fmt(row.visitors)}</bdi> },
                { key: 'signUps', label: 'تسجيلات', render: (row) => fmt(row.signUps) },
                { key: 'roomJoins', label: 'انضمامات', render: (row) => fmt(row.roomJoins) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><BarChart3 size={19} aria-hidden /> الأجهزة والحملات</h3>
            <div className="an-devices">
              {acquisitionDevices.length ? acquisitionDevices.map((device) => (
                <HBar
                  key={device.device}
                  label={device.device || 'unknown'}
                  value={device.visitors}
                  max={Math.max(1, ...acquisitionDevices.map((item) => n(item.visitors)))}
                />
              )) : <Empty>لا توجد بيانات أجهزة.</Empty>}
            </div>
            <DataTable
              rows={acquisitionCampaigns}
              empty="لا توجد حملات UTM مسجلة."
              rowKey={(row) => `${row.campaign}:${row.source}:${row.medium}`}
              columns={[
                { key: 'campaign', label: 'الحملة', render: (row) => <bdi>{row.campaign}</bdi> },
                { key: 'source', label: 'المصدر', render: (row) => <bdi>{row.source}</bdi> },
                { key: 'visitors', label: 'الزوار', render: (row) => fmt(row.visitors) },
                { key: 'signUps', label: 'تسجيلات', render: (row) => fmt(row.signUps) },
              ]}
            />
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><BookOpen size={19} aria-hidden /> أكثر الصفحات زيارة</h3>
            <DataTable
              rows={acquisitionPages}
              empty="لا توجد مشاهدات صفحات."
              rowKey={(row) => row.path}
              columns={[
                { key: 'path', label: 'الصفحة', render: (row) => <bdi dir="ltr">{row.path}</bdi> },
                { key: 'views', label: 'المشاهدات', render: (row) => fmt(row.views) },
                { key: 'visitors', label: 'الزوار', render: (row) => fmt(row.visitors) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><LayoutDashboard size={19} aria-hidden /> المحتوى والحالة</h3>
            <div className="an-mini-grid">
              {Object.entries(content.counts || {}).map(([key, value]) => (
                <div className="an-mini-stat" key={key}>
                  <strong><bdi>{fmt(value)}</bdi></strong>
                  <span>{CONTENT_COUNT_LABELS[key] || key}</span>
                </div>
              ))}
            </div>
            <div className="an-review-list">
              {(content.needsReviewItems || []).slice(0, 5).map((item) => (
                <div className="an-review-item" key={`${item.kind}:${item.id}`}>
                  <span>{item.kind}</span>
                  <bdi>{item.title}</bdi>
                  <small>{item.reason}</small>
                </div>
              ))}
              {!(content.needsReviewItems || []).length && <Empty>لا توجد عناصر تحتاج مراجعة.</Empty>}
            </div>
          </div>
        </div>
      </Section>

      <Section
        id="an-users"
        title="User Analytics"
        subtitle="النشاط والتسجيلات والجداول التفصيلية، ثم دليل المستخدمين مع Pagination."
        actions={<span className="pill"><Users size={15} aria-hidden /> {fmt(usersMeta.total)} مستخدم في الصفحة الحالية</span>}
      >
        <div className="an-kpis">
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>مستخدمون نشطون</span></div>
            <strong><bdi>{fmt(activeInactive.active)}</bdi></strong>
            <small className="an-delta">جديد: {fmt(activeInactive.new)} · عائد: {fmt(activeInactive.returning)}</small>
          </div>
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>غير نشطين / إجمالي</span></div>
            <strong><bdi>{fmt(activeInactive.inactive)}</bdi></strong>
            <small className="an-delta">من إجمالي {fmt(n(usersReport.started) + n(activeInactive.inactive) + n(activeInactive.new))}</small>
          </div>
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>بدأت / أكملت أول مهمة</span></div>
            <strong><bdi>{fmt(usersReport.started)}</bdi></strong>
            <small className="an-delta">أكملت {fmt(usersReport.completedFirst)}</small>
          </div>
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>معدل العودة</span></div>
            <strong><bdi>{rate(activeInactive.returnRate)}</bdi></strong>
            <small className="an-delta">من نشط {fmt(activeInactive.active)}</small>
          </div>
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>تسجيلات حالية / سابقة</span></div>
            <strong><bdi>{fmt(userComparison.signups)}</bdi></strong>
            <small className="an-delta">السابقة: {fmt(userComparison.signupsPrevious)}</small>
          </div>
          <div className="card an-kpi an-kpi-card">
            <div className="an-kpi-head"><span>نشط حالي / سابق</span></div>
            <strong><bdi>{fmt(userComparison.active)}</bdi></strong>
            <small className="an-delta">السابقة: {fmt(userComparison.activePrevious)}</small>
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><Users size={19} aria-hidden /> المستخدمون حسب المسار</h3>
            <DataTable
              rows={usersReport.byPath || []}
              empty="لا توجد انضمامات مسارات في هذه الفترة."
              rowKey={(row) => row.pathId}
              columns={[
                { key: 'name', label: 'المسار', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'users', label: 'المستخدمون', render: (row) => fmt(row.users) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><TrophyIcon /> أعلى المستخدمين نشاطا</h3>
            <DataTable
              rows={usersReport.topUsers || []}
              empty="لا توجد أنشطة في هذه الفترة."
              rowKey={(row) => row.username}
              columns={[
                { key: 'username', label: 'المستخدم', render: (row) => <bdi>@{row.username}</bdi> },
                { key: 'activity', label: 'النشاط', render: (row) => fmt(row.activity) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'completions', label: 'الإكمالات', render: (row) => fmt(row.completions) },
                { key: 'xp', label: 'النقاط', render: (row) => <bdi>{fmt(row.xp)}</bdi> },
              ]}
            />
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><AlertTriangle size={19} aria-hidden /> المتوقفون / آخر نشاط</h3>
            <DataTable
              rows={usersReport.churned || []}
              empty="لا يوجد مستخدمين قيد المراقبة."
              rowKey={(row) => row.username}
              columns={[
                { key: 'username', label: 'المستخدم', render: (row) => <bdi>@{row.username}</bdi> },
                { key: 'lastActivity', label: 'آخر نشاط', render: (row) => fmtDateTime(row.lastActivity) },
                { key: 'joins', label: 'الانضمامات', render: (row) => fmt(row.joins) },
                { key: 'completions', label: 'الإكمالات', render: (row) => fmt(row.completions) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><CalendarDays size={19} aria-hidden /> الاحتفاظ بالكوورتيز</h3>
            <DataTable
              rows={userCohorts}
              empty="لا توجد كوورتيز تسجيل كافية."
              rowKey={(row) => row.month}
              columns={[
                { key: 'month', label: 'الشهر', render: (row) => row.month },
                { key: 'size', label: 'الحجم', render: (row) => fmt(row.size) },
                { key: 'm0', label: 'M0', render: (row) => rate(row.m0) },
                { key: 'm1', label: 'M1', render: (row) => rate(row.m1) },
                { key: 'm2', label: 'M2', render: (row) => rate(row.m2) },
                { key: 'm3', label: 'M3', render: (row) => rate(row.m3) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card an-user-section">
          <div className="an-section-head">
            <div>
              <h3><Users size={19} aria-hidden /> دليل المستخدمين</h3>
              <p className="muted">بحث، ترتيب، وpagination من RPC مخصص. لا يرجع البريد الإلكتروني.</p>
            </div>
            <span className="pill">{fmt(usersMeta.total)} نتيجة</span>
          </div>
          <UserTable
            users={users}
            meta={usersMeta}
            loading={usersState.loading}
            error={usersState.error}
            queryInput={queryInput}
            onQueryChange={changeQuery}
            sort={sort}
            onSortChange={changeSort}
            dir={dir}
            onDirectionChange={changeDirection}
            page={page}
            onPageChange={setPage}
            onExport={exportUsers}
          />
        </div>
      </Section>

      <Section
        id="an-learning"
        title="Learning Analytics"
        subtitle="المسارات والموديولات والغرف وقمع التعلم والغرف ذات التوقف."
        actions={<span className="pill"><BookOpen size={15} aria-hidden /> {fmt(learning.avgRoomMinutes)} دمت متوسط</span>}
      >
        <div className="an-two">
          <div className="card an-card">
            <h3><MapIcon /> المسارات</h3>
            <DataTable
              rows={learning.paths || []}
              empty="لا توجد مسارات ضمن النطاق."
              rowKey={(row) => row.id}
              columns={[
                { key: 'name', label: 'المسار', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
                { key: 'avgMinutes', label: 'دمت', render: (row) => fmt1(row.avgMinutes) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><LayoutDashboard size={19} aria-hidden /> الموديولات</h3>
            <DataTable
              rows={learning.modules || []}
              empty="لا توجد موديولات ضمن النطاق."
              rowKey={(row) => row.id}
              columns={[
                { key: 'name', label: 'الموديول', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card">
          <h3><Activity size={19} aria-hidden /> الغرف</h3>
          <DataTable
            rows={learning.rooms || []}
            empty="لا توجد غرف نشطة ضمن النطاق."
            rowKey={(row) => row.id}
            columns={[
              { key: 'title', label: 'الغرفة', render: (row) => <><bdi>{row.title}</bdi><small className="muted" dir="ltr">{row.slug}</small></> },
              { key: 'pathTitle', label: 'المسار', render: (row) => <bdi>{row.pathTitle || '—'}</bdi> },
              { key: 'difficulty', label: 'الصعوبة', render: (row) => DIFFICULTY_LABELS[row.difficulty] || row.difficulty },
              { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
              { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
              { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
              { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              { key: 'drop', label: 'التوقف', render: (row) => rate(row.drop) },
              { key: 'avgMinutes', label: 'دالت', render: (row) => fmt1(row.avgMinutes) },
              { key: 'avgRating', label: 'التقييم', render: (row) => row.avgRating === null ? '—' : `${fmt1(row.avgRating)} (${fmt(row.ratingCount)})` },
            ]}
          />
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><FlaskConical size={19} aria-hidden /> قمع التعلم</h3>
            <div className="an-funnel an-funnel-six">
              {funnel.map((stage) => (
                <div className="an-funnel-step" key={stage.stage}>
                  <span>{FUNNEL_LABELS[stage.stage] || stage.stage}</span>
                  <strong><bdi>{fmt(stage.users)}</bdi></strong>
                  <small>{pct1(stage.users, funnel[0]?.users)} من التسجيل</small>
                </div>
              ))}
            </div>
          </div>
          <div className="card an-card">
            <h3><AlertTriangle size={19} aria-hidden /> غرف التوقف</h3>
            <DataTable
              rows={learning.dropRooms || []}
              empty="لا توجد غرف بتوقف واضح."
              rowKey={(row) => row.id}
              columns={[
                { key: 'title', label: 'الغرفة', render: (row) => <bdi>{row.title}</bdi> },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'drop', label: 'التوقف', render: (row) => rate(row.drop) },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section
        id="an-tasks"
        title="Tasks & Labs"
        subtitle="ملخص المهام، أنواعها، صعوبتها، المستوى، والمهام الأكثر تحديا."
        actions={<span className="pill"><FlaskConical size={15} aria-hidden /> {fmt(taskSummary.attempts)} محاولة</span>}
      >
        <div className="an-kpis">
          <div className="card an-kpi an-kpi-card"><div className="an-kpi-head"><span>المحاولات</span></div><strong><bdi>{fmt(taskSummary.attempts)}</bdi></strong><small className="an-delta">صحيحة {fmt(taskSummary.correct)} · خاطئة {fmt(taskSummary.incorrect)}</small></div>
          <div className="card an-kpi an-kpi-card"><div className="an-kpi-head"><span>نجاح المهام</span></div><strong><bdi>{rate(taskSummary.success)}</bdi></strong><small className="an-delta">متوسط المحاولات لحل: {fmt1(taskSummary.avgAttemptsToSolve)}</small></div>
          <div className="card an-kpi an-kpi-card"><div className="an-kpi-head"><span>أسئلة فرعية</span></div><strong><bdi>{fmt(taskSummary.questionAttempts)}</bdi></strong><small className="an-delta">صحيحة {fmt(taskSummary.questionCorrect)}</small></div>
          <div className="card an-kpi an-kpi-card"><div className="an-kpi-head"><span>مهام بلا إجابة</span></div><strong><bdi>{fmt((tasks.tasks || []).filter((task) => task.attempts === 0).length)}</bdi></strong><small className="an-delta">في نطاق البيانات</small></div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><BarChart3 size={19} aria-hidden /> حسب النوع</h3>
            <DataTable
              rows={tasks.byType || []}
              empty="لا توجد بيانات مهام."
              rowKey={(row) => row.type}
              columns={[
                { key: 'label', label: 'النوع', render: (row) => <bdi>{row.label}</bdi> },
                { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'success', label: 'النجاح', render: (row) => rate(row.success) },
                { key: 'avgToSolve', label: 'متوسط لحل', render: (row) => fmt1(row.avgToSolve) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><Activity size={19} aria-hidden /> حسب الصعوبة والمستوى</h3>
            <DataTable
              rows={tasks.byDifficulty || []}
              empty="لا توجد بيانات صعوبة."
              rowKey={(row) => row.difficulty}
              columns={[
                { key: 'label', label: 'الصعوبة', render: (row) => <bdi>{row.label}</bdi> },
                { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'success', label: 'النجاح', render: (row) => rate(row.success) },
              ]}
            />
            <DataTable
              rows={tasks.byLevel || []}
              empty="لا توجد بيانات مستوى."
              className="an-spaced-table"
              rowKey={(row) => row.level}
              columns={[
                { key: 'label', label: 'المستوى', render: (row) => <bdi>{row.label}</bdi> },
                { key: 'users', label: 'المستخدمون', render: (row) => fmt(row.users) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'success', label: 'النجاح', render: (row) => rate(row.success) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card">
          <h3><CheckCircle2 size={19} aria-hidden /> المهام</h3>
          <DataTable
            rows={tasks.tasks || []}
            empty="لا توجد مهام ضمن النطاق."
            rowKey={(row) => row.id}
            columns={[
              { key: 'title', label: 'المهمة', render: (row) => <><bdi>{row.title}</bdi><small className="muted">{row.roomTitle} · {KIND_LABELS[row.kind] || row.kind}{row.labType ? ` · ${row.labType}` : ''}</small></> },
              { key: 'difficulty', label: 'الصعوبة', render: (row) => DIFFICULTY_LABELS[row.difficulty] || row.difficulty },
              { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
              { key: 'correct', label: 'صحيحة', render: (row) => fmt(row.correct) },
              { key: 'success', label: 'النجاح', render: (row) => rate(row.success) },
              { key: 'solves', label: 'حلول', render: (row) => fmt(row.solves) },
              { key: 'avgToSolve', label: 'متوسط لحل', render: (row) => fmt1(row.avgToSolve) },
              { key: 'abandoned', label: 'متروكة', render: (row) => row.abandoned ? <span className="pill warn">نعم</span> : <span className="muted">—</span> },
            ]}
          />
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><AlertTriangle size={19} aria-hidden /> الأكثر تحديا</h3>
            <DataTable
              rows={tables.tasksHardest || []}
              empty="لا توجد مهام بثلاث محاولات أو أكثر."
              rowKey={(row) => row.id}
              columns={[
                { key: 'title', label: 'المهمة', render: (row) => <><bdi>{row.title}</bdi><small className="muted">{row.roomTitle}</small></> },
                { key: 'difficulty', label: 'الصعوبة', render: (row) => DIFFICULTY_LABELS[row.difficulty] || row.difficulty },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'success', label: 'النجاح', render: (row) => rate(row.success) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><FlaskConical size={19} aria-hidden /> المختبرات الأكثر استخداما</h3>
            <DataTable
              rows={tables.labsMost || []}
              empty="لا توجد بيانات مختبرات."
              rowKey={(row) => row.type}
              columns={[
                { key: 'type', label: 'النوع', render: (row) => <bdi>{row.type}</bdi> },
                { key: 'tasks', label: 'المهام', render: (row) => fmt(row.tasks) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
                { key: 'correct', label: 'صحيحة', render: (row) => fmt(row.correct) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card">
          <h3><AlertTriangle size={19} aria-hidden /> مهام متروكة</h3>
          <DataTable
            rows={tasks.abandoned || []}
            empty="لا توجد مهام متروكة."
            rowKey={(row) => row.id}
            columns={[
              { key: 'title', label: 'المهمة', render: (row) => <><bdi>{row.title}</bdi><small className="muted">{row.roomTitle}</small></> },
              { key: 'difficulty', label: 'الصعوبة', render: (row) => DIFFICULTY_LABELS[row.difficulty] || row.difficulty },
              { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
              { key: 'solves', label: 'حلول', render: (row) => fmt(row.solves) },
            ]}
          />
        </div>
      </Section>

      <Section
        id="an-content"
        title="Content Performance"
        subtitle="المسارات والموديولات والغرف، والأداء والتقييمات، واحتياجات المراجعة."
        actions={<span className="pill"><Database size={15} aria-hidden /> {fmt(content.counts?.rooms)} غرفة</span>}
      >
        <div className="an-two">
          <div className="card an-card">
            <h3><MapIcon /> المسارات الأعلى</h3>
            <DataTable
              rows={content.topPaths || []}
              empty="لا توجد مسارات ضمن النطاق."
              rowKey={(row) => row.id}
              columns={[
                { key: 'name', label: 'المسار', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><LayoutDashboard size={19} aria-hidden /> الموديولات الأعلى</h3>
            <DataTable
              rows={content.topModules || []}
              empty="لا توجد موديولات ضمن النطاق."
              rowKey={(row) => row.id}
              columns={[
                { key: 'name', label: 'الموديول', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card">
          <h3><Activity size={19} aria-hidden /> الغرف الأعلى</h3>
          <DataTable
            rows={content.topRooms || []}
            empty="لا توجد غرف ضمن النطاق."
            rowKey={(row) => row.id}
            columns={[
              { key: 'title', label: 'الغرفة', render: (row) => <><bdi>{row.title}</bdi><small className="muted">{row.pathTitle}</small></> },
              { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
              { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
              { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              { key: 'drop', label: 'التوقف', render: (row) => rate(row.drop) },
            ]}
          />
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><CheckCircle2 size={19} aria-hidden /> الغرف الأفضل</h3>
            <DataTable
              rows={content.bestRooms || []}
              empty="لا توجد غرف بإنجاز عالي."
              rowKey={(row) => row.id}
              columns={[
                { key: 'title', label: 'الغرفة', render: (row) => <bdi>{row.title}</bdi> },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><AlertTriangle size={19} aria-hidden /> الغرف الأضعف</h3>
            <DataTable
              rows={content.worstRooms || []}
              empty="لا توجد غرف بأداء ضعيف واضح."
              rowKey={(row) => row.id}
              columns={[
                { key: 'title', label: 'الغرفة', render: (row) => <bdi>{row.title}</bdi> },
                { key: 'entered', label: 'الانضمامات', render: (row) => fmt(row.entered) },
                { key: 'completed', label: 'الإكمالات', render: (row) => fmt(row.completed) },
                { key: 'completion', label: 'الإكمال', render: (row) => rate(row.completion) },
                { key: 'drop', label: 'التوقف', render: (row) => rate(row.drop) },
              ]}
            />
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><StarIcon /> التقييمات</h3>
            <DataTable
              rows={content.ratings || []}
              empty="لا توجد تقييمات غرف."
              rowKey={(row) => row.roomId}
              columns={[
                { key: 'roomTitle', label: 'الغرفة', render: (row) => <bdi>{row.roomTitle}</bdi> },
                { key: 'average', label: 'المتوسط', render: (row) => `${fmt1(row.average)} / 10` },
                { key: 'count', label: 'التقييمات', render: (row) => fmt(row.count) },
                { key: 'promoters', label: 'موصون', render: (row) => fmt(row.promoters) },
                { key: 'detractors', label: 'غير موصين', render: (row) => fmt(row.detractors) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><Filter size={19} aria-hidden /> مصادر الحملات</h3>
            <DataTable
              rows={acquisitionSources}
              empty="لا توجد مصادر."
              rowKey={(row) => row.source}
              columns={[
                { key: 'source', label: 'المصدر', render: (row) => <bdi>{row.source}</bdi> },
                { key: 'visitors', label: 'الزوار', render: (row) => fmt(row.visitors) },
                { key: 'signUps', label: 'تسجيلات', render: (row) => fmt(row.signUps) },
                { key: 'roomJoins', label: 'انضمامات', render: (row) => fmt(row.roomJoins) },
              ]}
            />
            <DataTable
              rows={acquisitionCampaigns}
              empty="لا توجد حملات."
              className="an-spaced-table"
              rowKey={(row) => `${row.campaign}:${row.source}:${row.medium}`}
              columns={[
                { key: 'campaign', label: 'الحملة', render: (row) => <bdi>{row.campaign}</bdi> },
                { key: 'source', label: 'المصدر', render: (row) => <bdi>{row.source}</bdi> },
                { key: 'visitors', label: 'الزوار', render: (row) => fmt(row.visitors) },
                { key: 'signUps', label: 'تسجيلات', render: (row) => fmt(row.signUps) },
              ]}
            />
          </div>
        </div>

        <div className="card an-card">
          <h3><LayoutDashboard size={19} aria-hidden /> عدادات المحتوى والمراجعة</h3>
          <div className="an-mini-grid">
            {Object.entries(content.counts || {}).map(([key, value]) => (
              <div className="an-mini-stat" key={key}>
                <strong><bdi>{fmt(value)}</bdi></strong>
                <span>{CONTENT_COUNT_LABELS[key] || key}</span>
              </div>
            ))}
          </div>
          <DataTable
            rows={content.needsReviewItems || []}
            empty="لا توجد عناصر تحتاج مراجعة."
            rowKey={(row) => `${row.kind}:${row.id}`}
            columns={[
              { key: 'kind', label: 'النوع', render: (row) => row.kind },
              { key: 'title', label: 'العنوان', render: (row) => <><bdi>{row.title}</bdi><small className="muted" dir="ltr">{row.slug}</small></> },
              { key: 'reason', label: 'السبب', render: (row) => row.reason },
              { key: 'published', label: 'منشور', render: (row) => row.published ? <span className="muted">نعم</span> : <span className="pill warn">لا</span> },
            ]}
          />
        </div>
      </Section>

      <Section
        id="an-engagement"
        title="Engagement"
        subtitle="النشاط اليومي والساعي/الأسبوي، التكرار، الشارات، واللوحات."
        actions={<span className="pill"><Activity size={15} aria-hidden /> {fmt(engagement.avgActiveDays)} أيام متوسطة</span>}
      >
        <div className="an-two">
          <div className="card an-card">
            <h3><Activity size={19} aria-hidden /> النشاط اليومي</h3>
            <DailyChart rows={daily} />
          </div>
          <div className="card an-card">
            <h3><BarChart3 size={19} aria-hidden /> الساعة وفرق الأيام</h3>
            <MiniBars rows={engagement.hourly || []} valueKey="events" labelKey="label" color="var(--blue)" />
            <MiniBars rows={engagement.weekdays || []} valueKey="events" labelKey="label" color="var(--lime)" />
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><RepeatIcon /> تكرار الزيارات</h3>
            <DataTable
              rows={engagement.frequency?.buckets || []}
              empty="لا توجد بيانات تكرار."
              rowKey={(row) => row.bucket}
              columns={[
                { key: 'bucket', label: 'الفئة', render: (row) => <bdi>{row.bucket}</bdi> },
                { key: 'users', label: 'المستخدمون', render: (row) => fmt(row.users) },
              ]}
            />
            <p className="an-note muted">متوسط الأنشطة النشطة: {fmt1(engagement.avgActiveDays)} يوم · متوسط المحاولات لكل نشط: {fmt1(engagement.avgAttemptsPerUser)}</p>
          </div>
          <div className="card an-card">
            <h3><AwardIcon /> الشارات</h3>
            <div className="an-mini-grid">
              <div className="an-mini-stat"><strong><bdi>{fmt(engagement.badges?.total)}</bdi></strong><span>شارة ممنوحة</span></div>
              <div className="an-mini-stat"><strong><bdi>{fmt(engagement.badges?.newInPeriod)}</bdi></strong><span>جديدة في الفترة</span></div>
            </div>
            <DataTable
              rows={engagement.badges?.topBadges || []}
              empty="لا توجد شارات."
              rowKey={(row) => row.id}
              columns={[
                { key: 'name', label: 'الشارة', render: (row) => <bdi>{row.name}</bdi> },
                { key: 'rarity', label: 'الندرة', render: (row) => row.rarity },
                { key: 'count', label: 'العدد', render: (row) => fmt(row.count) },
              ]}
            />
          </div>
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><TrophyIcon /> أعلى المستخدمين</h3>
            <DataTable
              rows={engagement.topUsers || []}
              empty="لا توجد أنشطة."
              rowKey={(row) => row.username}
              columns={[
                { key: 'username', label: 'المستخدم', render: (row) => <bdi>@{row.username}</bdi> },
                { key: 'activity', label: 'النشاط', render: (row) => fmt(row.activity) },
                { key: 'joins', label: 'الانضمامات', render: (row) => fmt(row.joins) },
                { key: 'completions', label: 'الإكمالات', render: (row) => fmt(row.completions) },
                { key: 'attempts', label: 'المحاولات', render: (row) => fmt(row.attempts) },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><TrophyIcon /> المتصدرون بالنقاط</h3>
            <DataTable
              rows={engagement.xpLeaderboard || []}
              empty="لا توجد نقاط."
              rowKey={(row) => row.username}
              columns={[
                { key: 'username', label: 'المستخدم', render: (row) => <bdi>@{row.username}</bdi> },
                { key: 'level', label: 'المستوى', render: (row) => fmt(row.level) },
                { key: 'xp', label: 'النقاط', render: (row) => <bdi>{fmt(row.xp)}</bdi> },
              ]}
            />
            <DataTable
              rows={engagement.pointsLeaderboard || []}
              empty="لا توجد حركات نقاط."
              className="an-spaced-table"
              rowKey={(row) => row.username}
              columns={[
                { key: 'username', label: 'المستخدم', render: (row) => <bdi>@{row.username}</bdi> },
                { key: 'points', label: 'النقاط', render: (row) => <bdi>{fmt(row.points)}</bdi> },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section
        id="an-insights"
        title="Insights & Alerts"
        subtitle="تنبيهات مبنية على البيانات، مع توفر المصادر وما لم يتبعه النظام."
        actions={<span className="pill"><Sparkles size={15} aria-hidden /> {fmt(insights.length)} تنبيه</span>}
      >
        <div className="an-insights">
          {insights.length ? insights.map((item) => <InsightCard key={item.id || item.title} item={item} />) : <Empty>لا توجد تنبيهات في هذه الفترة.</Empty>}
        </div>

        <div className="an-two">
          <div className="card an-card">
            <h3><Database size={19} aria-hidden /> توفر المصادر</h3>
            <DataTable
              rows={availability.sources || []}
              empty="لا توجد بيانات توفر."
              rowKey={(row) => row.key}
              columns={[
                { key: 'label', label: 'المصدر', render: (row) => <bdi>{row.label}</bdi> },
                { key: 'available', label: 'متاح', render: (row) => row.available ? <span className="muted">نعم</span> : <span className="pill warn">لا</span> },
                { key: 'method', label: 'الطريقة', render: (row) => <small className="muted">{row.method}</small> },
              ]}
            />
          </div>
          <div className="card an-card">
            <h3><EyeOff size={19} aria-hidden /> ما لم يتبع</h3>
            <DataTable
              rows={availability.notTracked || []}
              empty="لا توجد قيود تتبع معلنة."
              rowKey={(row) => row.key}
              columns={[
                { key: 'label', label: 'الحدث', render: (row) => <bdi>{row.label}</bdi> },
                { key: 'available', label: 'متاح', render: (row) => row.available ? <span className="muted">نعم</span> : <span className="pill warn">لا</span> },
                { key: 'note', label: 'ملاحظة', render: (row) => <small className="muted">{row.note}</small> },
              ]}
            />
          </div>
        </div>
      </Section>

      <footer className="an-footer">
        <span>مصدر البيانات: RPC دالة خادمة آمنة + جداول المنصة. UTC.</span>
        <span className="muted">جميع الأرقام من الفترة المحددة، وليس تقديرات.</span>
      </footer>
    </section>
  );
}

function TrophyIcon() { return <Activity size={19} aria-hidden />; }
function MapIcon() { return <BookOpen size={19} aria-hidden />; }
function StarIcon() { return <CheckCircle2 size={19} aria-hidden />; }
function RepeatIcon() { return <Activity size={19} aria-hidden />; }
function AwardIcon() { return <CheckCircle2 size={19} aria-hidden />; }