import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Avatar, FollowBox, ProfileLinks } from '../components/Social';

export default function Profile() {
  const { username } = useParams(); const [p, setP] = useState(undefined);
  useEffect(() => {
    setP(undefined);
    supabase.from('profiles').select('id,username,full_name,avatar_url,links,xp,level,created_at').eq('username', username).maybeSingle().then(({ data }) => setP(data));
  }, [username]);
  if (p === undefined) return <p className="muted">جار التحميل…</p>;
  if (!p) return <p className="err">لا يوجد مستخدم بهذا الاسم.</p>;
  return (<div className="card pubprof">
    <Avatar p={p} className="ava-prev" />
    <h1><bdi>{p.username}</bdi></h1>
    {p.full_name && <p>{p.full_name}</p>}
    <p className="muted">المستوى <bdi>{p.level}</bdi> · <bdi>{p.xp}</bdi> XP · انضم في {new Date(p.created_at).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}</p>
    <ProfileLinks links={p.links} />
    <FollowBox key={p.id} id={p.id} />
  </div>);
}
