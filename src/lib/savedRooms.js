import { supabase } from './supabase';

// Optimistically remove a saved room from the UI, then delete the saved_rooms row.
export async function unsaveRoom(roomId, setSaved) {
  setSaved((list) => (list || []).filter((item) => item.room_id !== roomId));
  await supabase.from('saved_rooms').delete().eq('room_id', roomId);
}
