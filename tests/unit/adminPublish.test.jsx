import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: sb.from, rpc: sb.rpc } }));
vi.mock('../../src/lib/dataCache', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, invalidateCache: vi.fn() };
});
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ profile: { role: 'admin' } }) }));

import Admin from '../../src/pages/admin/Admin.jsx';
import { invalidateCache } from '../../src/lib/dataCache.js';

const ROWS = [
  { id: 'd1', slug: 'agriculture', name_ar: 'الزراعة', position: 1, published: true },
  { id: 'd2', slug: 'agricultural-engineering', name_ar: 'الهندسة الزراعية', position: 2, published: false },
];

function mockTable(rows, { updateError = null } = {}) {
  const calls = [];
  sb.from.mockImplementation((table) => {
    const state = { table, update: null, eq: [], result: null };
    const b = {
      select: vi.fn(() => b),
      order: vi.fn(() => { state.result = { data: rows, error: null }; return b; }),
      update: vi.fn((payload) => { state.update = payload; state.result = { data: null, error: updateError }; return b; }),
      eq: vi.fn((k, v) => { state.eq.push([k, v]); return b; }),
      then: (resolve, reject) => Promise.resolve(state.result ?? { data: rows, error: null }).then(resolve, reject),
    };
    calls.push(state);
    return b;
  });
  return calls;
}

function renderAdmin(section = 'domains') {
  return render(
    <MemoryRouter initialEntries={[`/admin/${section}`]}>
      <Routes><Route path="/admin/:section" element={<Admin />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Admin publish / unpublish controls', () => {
  beforeEach(() => {
    sb.from.mockReset();
    sb.rpc.mockReset();
    invalidateCache.mockClear();
  });

  it('shows publish state and an inline toggle for domains, and toggles both ways', async () => {
    const calls = mockTable(ROWS);
    renderAdmin();
    expect(await screen.findByText('الزراعة (agriculture)')).toBeInTheDocument();
    expect(screen.getByText('الهندسة الزراعية (agricultural-engineering) (مسودة)')).toBeInTheDocument();

    const publishedRow = screen.getByText('الزراعة (agriculture)').closest('li');
    const draftRow = screen.getByText('الهندسة الزراعية (agricultural-engineering) (مسودة)').closest('li');
    expect(within(publishedRow).getByRole('button', { name: 'إلغاء النشر' })).toBeInTheDocument();
    expect(within(draftRow).getByRole('button', { name: 'نشر' })).toBeInTheDocument();

    // Unpublish the published domain.
    fireEvent.click(within(publishedRow).getByRole('button', { name: 'إلغاء النشر' }));
    await waitFor(() => {
      const upd = calls.find((c) => c.update);
      expect(upd.table).toBe('domains');
      expect(upd.update).toEqual({ published: false });
      expect(upd.eq).toEqual([['id', 'd1']]);
    });
    expect(invalidateCache).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('الزراعة (agriculture) (مسودة)')).toBeInTheDocument());
    expect(within(screen.getByText('الزراعة (agriculture) (مسودة)').closest('li')).getByRole('button', { name: 'نشر' })).toBeInTheDocument();

    // Publish the draft domain.
    const draftRowNow = screen.getByText('الهندسة الزراعية (agricultural-engineering) (مسودة)').closest('li');
    fireEvent.click(within(draftRowNow).getByRole('button', { name: 'نشر' }));
    await waitFor(() => {
      const updates = calls.filter((c) => c.update);
      expect(updates[updates.length - 1].update).toEqual({ published: true });
      expect(updates[updates.length - 1].eq).toEqual([['id', 'd2']]);
    });
    await waitFor(() => expect(screen.getByText('الهندسة الزراعية (agricultural-engineering)')).toBeInTheDocument());
  });

  it('defaults the published checkbox to unchecked for new domains and reflects it when editing', async () => {
    mockTable(ROWS);
    renderAdmin();
    await screen.findByText('الزراعة (agriculture)');
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    expect(screen.getByLabelText('منشور')).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    const row = screen.getByText('الزراعة (agriculture)').closest('li');
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }));
    expect(screen.getByLabelText('منشور')).toBeChecked();
  });

  it('explains how to apply migration 060 when the published column is missing', async () => {
    mockTable(ROWS, { updateError: { code: '42703', message: 'column "published" of relation "domains" does not exist' } });
    renderAdmin();
    const row = (await screen.findByText('الزراعة (agriculture)')).closest('li');
    fireEvent.click(within(row).getByRole('button', { name: 'إلغاء النشر' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('060_publish_domains_specializations.sql');
    expect(screen.getByText('الزراعة (agriculture)')).toBeInTheDocument();
  });
});
