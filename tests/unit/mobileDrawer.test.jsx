import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Layout } from '../../src/components/Layout';

const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: 'u1' },
    profile: { username: 'SamehAbobakr', full_name: 'Sameh Abobakr', xp: 1250, level: 5, role: 'user' },
    signOut: vi.fn(),
  },
  rpc: vi.fn(),
  getLevels: vi.fn(),
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => mocks.auth,
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc },
}));
vi.mock('../../src/lib/queries', () => ({
  getLevels: mocks.getLevels,
}));
vi.mock('../../src/components/Notifications', () => ({
  default: () => <div data-testid="notif" />,
}));
vi.mock('../../src/components/HeaderStats', () => ({
  default: () => <div data-testid="hstats" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: { streak: { cur: 4 } }, error: null });
  mocks.getLevels.mockResolvedValue({
    data: [{ level: 5, name_ar: 'مهندس واعد', min_xp: 1000 }],
    error: null,
  });
});

describe('TryHackMe-style mobile drawer', () => {
  it('opens, renders profile/stat cards/nav links, expands account links, and closes', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Layout />
      </MemoryRouter>
    );

    expect(screen.queryByRole('dialog', { name: 'القائمة الرئيسية' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'فتح القائمة' }));
    const drawer = await screen.findByRole('dialog', { name: 'القائمة الرئيسية' });
    expect(drawer).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('4')).toBeInTheDocument());
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('سلسلة الأيام')).toBeInTheDocument();
    expect(screen.getByText('النقاط')).toBeInTheDocument();
    expect(screen.getByText('المستوى')).toBeInTheDocument();
    expect(screen.getByText('القائمة')).toBeInTheDocument();

    // Expand account options inside the drawer
    const d = within(drawer);
    fireEvent.click(d.getByRole('button', { name: /Sameh Abobakr/ }));
    expect(d.getByRole('link', { name: /ملفي الشخصي/ })).toBeInTheDocument();
    expect(d.getByRole('button', { name: /تسجيل الخروج/ })).toBeInTheDocument();

    // Close drawer
    fireEvent.click(d.getByRole('button', { name: 'إغلاق القائمة' }));
    expect(screen.queryByRole('dialog', { name: 'القائمة الرئيسية' })).not.toBeInTheDocument();
  });
});
