import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

// العرض فقط: الحماية الفعلية في RLS ودوال قاعدة البيانات
export function useAdminAccess(userId) {
  const [state, setState] = useState(null);
  const load = useCallback(async () => {
    if (!userId) return setState(null);
    const { data, error } = await supabase.rpc('get_admin_context');
    setState(error ? { error: true, is_admin: false, permissions: [] } : data);
  }, [userId]);
  useEffect(() => { load(); window.addEventListener('focus', load); return () => window.removeEventListener('focus', load); }, [load]);
  return state;
}
