import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const q = vi.hoisted(() => ({
  getRoomsCatalog: vi.fn(), getRoadmapPaths: vi.fn(), getDomains: vi.fn(), getSpecializations: vi.fn(),
  getModulePaths: vi.fn(), getPublishedModules: vi.fn(), getModuleRooms: vi.fn(), getModulePathLinks: vi.fn(),
}));
const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/lib/queries', () => q);
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: null, profile: null, ready: true }) }));

import Landing from '../../src/pages/Landing.jsx';

const ok = (data = []) => Promise.resolve({ data, error: null });

describe('Modules moved into Learn', () => {
  beforeEach(() => {
    Object.values(q).forEach((fn) => fn.mockReset().mockImplementation(() => ok([])));
    rpc.mockReset().mockResolvedValue({ data: [], error: null });
  });

  it('removes Modules from the top navigation and redirects /modules to the Learn tab', () => {
    const layout = readFileSync(path.resolve(process.cwd(), 'src/components/Layout.jsx'), 'utf8');
    expect(layout).not.toMatch(/to="\/modules"/);
    expect(layout).not.toContain('الموديولات');
    expect(layout).toContain('<NavLink to="/learn"');
    expect(layout).toContain('<Notifications');
    const app = readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    expect(app).toMatch(/<Route path="\/learn" element=\{<Landing \/>\} \/>/);
    expect(app).toMatch(/<Route path="\/modules" element=\{<Navigate to="\/learn\?tab=modules" replace \/>\} \/>/);
  });

  it('renders Modules as a tab inside the Learn page instead of leaving to /modules', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/learn?tab=modules']}>
        <Routes><Route path="/learn" element={<Landing />} /></Routes>
      </MemoryRouter>,
    );
    const tab = screen.getByRole('tab', { name: 'الموديولات' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('a[href="/modules"]')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'الموديولات' })).toBeInTheDocument();
    await waitFor(() => expect(q.getModulePaths).toHaveBeenCalled());
  });

  it('loads modules only when the Modules tab is selected', async () => {
    render(
      <MemoryRouter initialEntries={['/learn']}>
        <Routes><Route path="/learn" element={<Landing />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('tab', { name: 'الموديولات' })).toHaveAttribute('aria-selected', 'false');
    await waitFor(() => expect(q.getRoomsCatalog).toHaveBeenCalled());
    expect(q.getModulePaths).not.toHaveBeenCalled();
  });
});
