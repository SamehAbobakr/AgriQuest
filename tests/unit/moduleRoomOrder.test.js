import { describe, expect, it } from 'vitest';
import { orderModuleRooms } from '../../src/lib/moduleRoomOrder';

describe('Computer Fundamentals room order', () => {
  const rooms = ['cf-computer-components', 'cf-operating-systems-windows', 'cf-files-folders', 'cf-internet-search', 'cf-word-excel'].map(slug => ({ slug }));
  it('shows Internet third and preserves the remaining order', () => {
    const ordered = orderModuleRooms('computer-fundamentals', rooms);
    expect(ordered.map(r => r.slug)).toEqual([
      'cf-computer-components', 'cf-operating-systems-windows', 'cf-internet-search', 'cf-files-folders', 'cf-word-excel',
    ]);
    expect(rooms[2].slug).toBe('cf-files-folders');
    expect(orderModuleRooms('computer-fundamentals', ordered)).toBe(ordered);
  });
  it('leaves other modules and missing Internet rooms alone', () => {
    expect(orderModuleRooms('other', rooms)).toBe(rooms);
    const missing = rooms.filter(r => r.slug !== 'cf-internet-search');
    expect(orderModuleRooms('computer-fundamentals', missing)).toBe(missing);
  });
});
