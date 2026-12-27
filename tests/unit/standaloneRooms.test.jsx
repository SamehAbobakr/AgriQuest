import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Landing from '../../src/pages/Landing';

const mocks = vi.hoisted(() => ({
  getRoomsCatalog: vi.fn(),
  getRoadmapPaths: vi.fn(),
  getDomains: vi.fn(),
  getSpecializations: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null }),
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc },
  fmtMinutes: (m) => `${m} د`,
  DIFFICULTY: { easy: 'سهل', medium: 'متوسط', hard: 'صعب', insane: 'مجنون' },
}));
vi.mock('../../src/lib/queries', () => ({
  getRoomsCatalog: mocks.getRoomsCatalog,
  getRoadmapPaths: mocks.getRoadmapPaths,
  getDomains: mocks.getDomains,
  getSpecializations: mocks.getSpecializations,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRoadmapPaths.mockResolvedValue({ data: [], error: null });
  mocks.getDomains.mockResolvedValue({
    data: [
      { id: 'd-eng', name_ar: 'الهندسة الزراعية', position: 1 },
      { id: 'd-agri', name_ar: 'الزراعة العامة', position: 2 },
    ],
    error: null,
  });
  mocks.getSpecializations.mockResolvedValue({ data: [], error: null });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  mocks.getRoomsCatalog.mockResolvedValue({
    data: [
      {
        id: 'r1',
        slug: 'path-room',
        title: 'غرفة داخل مسار',
        description: 'مرتبطة بمسار',
        difficulty: 'easy',
        est_minutes: 20,
        path_id: 'p1',
        module_id: 'm1',
        domain_id: null,
        domains: null,
      },
      {
        id: 'r2',
        slug: 'standalone-eng',
        title: 'غرفة مستقلة هندسة',
        description: 'تحت الهندسة الزراعية',
        difficulty: 'medium',
        est_minutes: 30,
        path_id: null,
        module_id: null,
        domain_id: 'd-eng',
        domains: { id: 'd-eng', name_ar: 'الهندسة الزراعية', slug: 'agri-eng' },
      },
      {
        id: 'r3',
        slug: 'standalone-agri',
        title: 'غرفة مستقلة زراعة',
        description: 'تحت الزراعة العامة',
        difficulty: 'easy',
        est_minutes: 15,
        path_id: null,
        module_id: null,
        domain_id: 'd-agri',
        domains: { id: 'd-agri', name_ar: 'الزراعة العامة', slug: 'agri' },
      },
    ],
    error: null,
  });
});

describe('Standalone rooms tab filtering', () => {
  it('filters between all, standalone, and path rooms, and by domain', async () => {
    render(
      <MemoryRouter initialEntries={['/learn?tab=rooms']}>
        <Landing />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('غرفة داخل مسار')).toBeInTheDocument());
    expect(screen.getByText('غرفة مستقلة هندسة')).toBeInTheDocument();
    expect(screen.getByText('غرفة مستقلة زراعة')).toBeInTheDocument();
    expect(screen.getByText('مستقلة · الهندسة الزراعية')).toBeInTheDocument();

    // Filter to standalone only
    fireEvent.click(screen.getByRole('tab', { name: /غرف مستقلة/ }));
    expect(screen.queryByText('غرفة داخل مسار')).not.toBeInTheDocument();
    expect(screen.getByText('غرفة مستقلة هندسة')).toBeInTheDocument();
    expect(screen.getByText('غرفة مستقلة زراعة')).toBeInTheDocument();

    // Filter by domain
    fireEvent.change(screen.getByLabelText('تصفية حسب المجال'), { target: { value: 'd-eng' } });
    expect(screen.getByText('غرفة مستقلة هندسة')).toBeInTheDocument();
    expect(screen.queryByText('غرفة مستقلة زراعة')).not.toBeInTheDocument();

    // Switch to path rooms only (clear domain filter first)
    fireEvent.change(screen.getByLabelText('تصفية حسب المجال'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('tab', { name: /ضمن مسارات/ }));
    expect(screen.getByText('غرفة داخل مسار')).toBeInTheDocument();
    expect(screen.queryByText('غرفة مستقلة هندسة')).not.toBeInTheDocument();
  });
});
