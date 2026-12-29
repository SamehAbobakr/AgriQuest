import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getRoomReleases } from '../lib/queries';
import { useAuth } from '../context/AuthContext';
import { badgeCount, loadGuestState, timeAgo, unreadReleases, writeGuestState } from '../lib/notifications';
import PageLoader from './PageLoader';
import brandLogo from '../assets/logo.png';

const POLL_MS = 30_000;

// Header bell: alerts the visitor when a new room is published, TryHackMe-style, with a dropdown
// listing the latest room releases. Signed-in learners persist read marks in notification_reads;
// guests keep them in localStorage.
export default function Notifications() {
  const { user, profile, ready } = useAuth();
  const uid = user?.id || null;
  const [releases, setReleases] = useState(null);
  const [err, setErr] = useState(false);
  const [reads, setReads] = useState(null); // Set<room_id> for signed-in learners
  const [guest, setGuest] = useState(null); // { baseline, read[] } for visitors
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const box = useRef(null);

  const refresh = useCallback(() => {
    getRoomReleases().then(({ data, error }) => {
      if (error) { setErr(true); return; }
      setErr(false); setReleases(data || []); setNow(Date.now());
    });
  }, []);

  // Initial load + light polling so a room published while the tab is open raises the bell.
  useEffect(() => {
    refresh();
    const onFocus = () => { if (document.visibilityState !== 'hidden') refresh(); };
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!ready) return;
    if (user) { setGuest(null); return; }
    setGuest((g) => g || loadGuestState());
  }, [ready, user]);

  // Only check read marks for the visible release IDs (never pull the user's entire read history).
  const releaseKey = useMemo(() => (releases || []).map((r) => r.id).join(','), [releases]);
  useEffect(() => {
    if (!uid) { setReads(null); return; }
    if (!releases) return;
    const ids = releaseKey ? releaseKey.split(',') : [];
    if (!ids.length) { setReads(new Set()); return; }
    let alive = true;
    supabase.from('notification_reads').select('room_id').eq('user_id', uid).in('room_id', ids).then(({ data, error }) => {
      if (!alive) return;
      setReads(error ? new Set() : new Set((data || []).map((r) => r.room_id)));
    });
    return () => { alive = false; };
  }, [uid, releaseKey, releases]);

  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const unread = useMemo(() => {
    if (user) return reads && profile ? unreadReleases(releases, reads, profile.created_at) : [];
    if (!guest) return [];
    return unreadReleases(releases, new Set(guest.read), guest.baseline);
  }, [releases, reads, guest, user, profile]);
  const unreadIds = useMemo(() => new Set(unread.map((r) => r.id)), [unread]);

  const markRead = (ids) => {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return;
    if (user) {
      setReads((prev) => { const n = new Set(prev || []); unique.forEach((x) => n.add(x)); return n; });
      supabase.from('notification_reads')
        .upsert(unique.map((room_id) => ({ user_id: user.id, room_id })), { onConflict: 'user_id,room_id', ignoreDuplicates: true })
        .then(() => {});
    } else {
      setGuest((prev) => {
        const base = prev || loadGuestState();
        const next = { baseline: base.baseline, read: [...new Set([...(base.read || []), ...unique])] };
        writeGuestState(next);
        return next;
      });
    }
  };

  const toggle = () => {
    if (!open) { setNow(Date.now()); refresh(); }
    setOpen((o) => !o);
  };

  if (!ready) return null;
  const count = unread.length;
  const list = releases || [];

  return (
    <div className="notif-wrap" ref={box}>
      <button type="button" className="hbell" aria-haspopup="dialog" aria-expanded={open} aria-controls="notif-panel"
        aria-label={count ? `الإشعارات (${count} غير مقروءة)` : 'الإشعارات'} onClick={toggle}>
        <Bell size={26} aria-hidden />
        {count > 0 && <span className="hbell-badge" aria-hidden>{badgeCount(count)}</span>}
      </button>
      {open && (
        <div className="notif-pop" id="notif-panel" role="dialog" aria-label="الإشعارات">
          <div className="notif-head">
            <h2>الإشعارات</h2>
            <button type="button" onClick={() => markRead(list.map((r) => r.id))} disabled={!list.length || !unread.length}>
              <CheckCheck size={14} aria-hidden /> تحديد الكل كمقروء
            </button>
          </div>
          {err && <div className="notif-empty" role="alert"><BellRing size={30} aria-hidden /><p>تعذر تحميل الإشعارات.</p></div>}
          {!err && !releases && <div className="notif-empty"><PageLoader compact text="جار التحميل…" /></div>}
          {!err && releases && list.length === 0 && (
            <div className="notif-empty">
              <Bell size={30} aria-hidden />
              <p>لا توجد إشعارات بعد.</p>
              <small>ستصلك هنا إشعارات الغرف الجديدة فور نشرها.</small>
            </div>
          )}
          {!err && list.length > 0 && (
            <ul className="notif-list">
              {list.map((r) => {
                const isNew = unreadIds.has(r.id);
                return (
                  <li key={r.id}>
                    <Link to={`/rooms/${r.slug}`} className={`notif-item${isNew ? ' unread' : ''}`}
                      onClick={() => { markRead([r.id]); setOpen(false); }}>
                      <span className="notif-ico" aria-hidden>
                        <img src={brandLogo} alt="" width="28" height="28" />
                        {isNew && <span className="notif-dot" />}
                      </span>
                      <span className="notif-txt">
                        <span className="notif-title">نزلت غرفة جديدة: <span className="notif-link">{r.title}</span></span>
                        <time dateTime={r.published_at || r.created_at || undefined}>{timeAgo(r.published_at || r.created_at, now)}</time>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="notif-foot"><Link to="/learn?tab=rooms" onClick={() => setOpen(false)}>عرض كل الغرف</Link></div>
        </div>
      )}
    </div>
  );
}
