// الغرفة المشتركة تظهر في أكثر من مسار، لكن rooms.path_id يحمل مسارا واحدا فقط.
// هنا نختار مسار «العودة»: آخر مسار فتحه المتعلم إن كان يحتوي الغرفة، وإلا المسار الأساسي، وإلا أي مسار منشور.
import { supabase } from './supabase';

const KEY = 'aq-last-path';
export const rememberPath = (slug) => { try { sessionStorage.setItem(KEY, slug); } catch { /* storage blocked */ } };
const lastPath = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };

const PATH_COLS = 'id,slug,name_ar,published,position,specializations(published,domain_id,domains(published))';

// Admin reads bypass RLS, so filter unpublished paths explicitly (path_map returns nothing for them).
const isPublic = (p) => {
  if (!p?.published) return false;
  const sp = p.specializations;
  return !sp || (sp.published !== false && (!sp.domain_id || (!!sp.domains && sp.domains.published !== false)));
};

export async function resolveRoomPath(room) {
  const [own, shared] = await Promise.all([
    room.path_id ? supabase.from('paths').select(PATH_COLS).eq('id', room.path_id).maybeSingle() : Promise.resolve({ data: null }),
    room.module_id ? supabase.from('module_paths').select(`paths(${PATH_COLS})`).eq('module_id', room.module_id) : Promise.resolve({ data: [] }),
  ]);
  const others = (shared.data || []).map((x) => x.paths).filter(Boolean).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const list = [own.data, ...others].filter(isPublic);
  const last = lastPath();
  return list.find((p) => p.slug === last) || list[0] || null;
}
