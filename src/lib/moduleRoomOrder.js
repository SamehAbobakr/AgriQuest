// Keep the Internet room third in Computer Fundamentals while preserving the
// relative order of the remaining rooms.
export function orderModuleRooms(moduleSlug, rooms) {
  if (moduleSlug !== 'computer-fundamentals') return rooms;
  const index = rooms.findIndex((room) => room.slug === 'cf-internet-search');
  if (index < 0 || index === 2 || rooms.length < 3) return rooms;
  const ordered = [...rooms];
  const [internet] = ordered.splice(index, 1);
  ordered.splice(2, 0, internet);
  return ordered;
}
