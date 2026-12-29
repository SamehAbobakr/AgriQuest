import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const q = vi.hoisted(() => ({
  getModulePaths: vi.fn(), getPublishedModules: vi.fn(), getModuleRooms: vi.fn(), getModulePathLinks: vi.fn(),
}));
vi.mock('../../src/lib/queries', () => q);
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => Promise.resolve({ data: [], error: null }) }) },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null, ready: true }) }));

import Modules from '../../src/pages/Modules.jsx';

const PUB_PATH = { id: 'path-pub', slug: 'agri-eng-level-1', name_ar: 'Level 1', position: 1, published: true };
const OLD_PATH = { id: 'path-old', slug: 'old-published', name_ar: 'قديم', position: 2, published: true };

describe('Modules catalogue path membership', () => {
  beforeEach(() => {
    Object.values(q).forEach((fn) => fn.mockReset());
    q.getModulePaths.mockResolvedValue({ data: [PUB_PATH, OLD_PATH], error: null });
    // The shared module's primary path_id points at an unpublished path that is not in getModulePaths.
    q.getPublishedModules.mockResolvedValue({
      data: [{ id: 'mod-cf', slug: 'computer-fundamentals', title: 'أساسيات الكمبيوتر', description: 'وصف', cover_url: null, position: 2, path_id: 'path-draft' }],
      error: null,
    });
    q.getModuleRooms.mockResolvedValue({
      data: [
        { id: 'r1', module_id: 'mod-cf', difficulty: 'easy', position: 1 },
        { id: 'r2', module_id: 'mod-cf', difficulty: 'easy', position: 2 },
      ],
      error: null,
    });
    q.getModulePathLinks.mockResolvedValue({
      data: [
        { module_id: 'mod-cf', path_id: 'path-draft', position: 2 },
        { module_id: 'mod-cf', path_id: 'path-old', position: 2 },
        { module_id: 'mod-cf', path_id: 'path-pub', position: 2 },
      ],
      error: null,
    });
  });

  it('shows a shared module whose modules.path_id is unpublished but is linked to a published path', async () => {
    render(<MemoryRouter><Modules /></MemoryRouter>);
    const title = await screen.findByText('أساسيات الكمبيوتر');
    expect(title).toBeInTheDocument();
    await waitFor(() => expect(q.getModulePathLinks).toHaveBeenCalled());
    const card = title.closest('a');
    expect(card).toHaveAttribute('href', '/paths/agri-eng-level-1?module=computer-fundamentals');
  });

  it('still hides a module that has no published path link', async () => {
    q.getModulePathLinks.mockResolvedValue({ data: [{ module_id: 'mod-cf', path_id: 'path-draft', position: 2 }], error: null });
    render(<MemoryRouter><Modules /></MemoryRouter>);
    await waitFor(() => expect(q.getModulePathLinks).toHaveBeenCalled());
    expect(screen.queryByText('أساسيات الكمبيوتر')).toBeNull();
  });
});
