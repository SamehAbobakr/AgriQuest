import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
const auth = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: sb.rpc, from: sb.from },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: auth.useAuth }));
vi.mock('../../src/lib/certSettings', () => ({ useCertSettings: () => ({}) }));

import PathDetail from '../../src/pages/PathDetail.jsx';

const DESC = 'يهدف هذا الموديول إلى تعريف طالب الزراعة والهندسة الزراعية بأساسيات استخدام الكمبيوتر، وإدارة الملفات، والتعامل مع البيانات والمعلومات الرقمية، واستخدام الأدوات المكتبية والتقنية التي يحتاجها في دراسته وعمله.';

const shared = {
  id: 'shared-mod', slug: 'computer-fundamentals', title: 'أساسيات الكمبيوتر', description: DESC,
  cover_url: '/modules/computer-fundamentals.jpg', position: 2, upcoming_rooms: 7,
};
const first = {
  id: 'first-mod', slug: 'first-module', title: 'الموديول الأول', description: 'وصف الموديول الأول',
  cover_url: '/modules/first.png', position: 1, upcoming_rooms: 0,
};

function pathData(slug) {
  return {
    path: {
      id: slug === 'agriculture-level-1' ? 'path-a' : 'path-b', slug, name: slug === 'agriculture-level-1' ? 'أساسيات الزراعة 1' : 'أساسيات الهندسة الزراعية 1',
      description: 'وصف المسار', cover_url: null, difficulty: 'easy', access_status: 'open', prerequisites: '', certificate_url: null,
    },
    modules: [first, shared],
    rooms: [{
      id: 'r-first', slug: 'first-room', title: 'غرفة أولى', description: '', cover_url: null, difficulty: 'easy', est_minutes: 20,
      module_id: first.id, task_count: 1, total_points: 10, done_count: 1, joined: true, completed: true, prereq_ids: [], missing: [], state: 'completed',
    }],
  };
}

function renderPath(slug) {
  return render(
    <MemoryRouter initialEntries={[`/paths/${slug}`]}>
      <Routes><Route path="/paths/:slug" element={<PathDetail />} /></Routes>
    </MemoryRouter>,
  );
}

describe('PathDetail shared computer-fundamentals module', () => {
  beforeEach(() => {
    auth.useAuth.mockReturnValue({ user: null, profile: null });
    sb.rpc.mockImplementation((fn, args) => Promise.resolve({
      data: fn === 'path_map' ? pathData(args.p_slug) : null, error: null,
    }));
  });

  it('keeps path details hidden by default and reveals them from the toggle', async () => {
    const { container, unmount } = renderPath('agriculture-level-1');
    await waitFor(() => expect(container.querySelectorAll('.mod')).toHaveLength(2));
    expect(container.querySelector('.pd-details')).toBeNull();
    const toggle = container.querySelector('.pd-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('إظهار تفاصيل المسار');
    fireEvent.click(toggle);
    await waitFor(() => expect(container.querySelector('#pd-details')).toBeInTheDocument());
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    unmount();
  });

  it.each(['agriculture-level-1', 'agri-eng-level-1'])('shows the shared module second with identical metadata on %s', async (slug) => {
    const { container, unmount } = renderPath(slug);
    await waitFor(() => expect(container.querySelectorAll('.mod')).toHaveLength(2));
    expect(sb.rpc).toHaveBeenCalledWith('path_map', { p_slug: slug });

    const mods = [...container.querySelectorAll('.mod')];
    const sharedEl = mods[1];
    expect(sharedEl).toHaveAttribute('id', 'module-computer-fundamentals');
    expect(sharedEl.querySelector('.mod-info b')).toHaveTextContent(shared.title);
    expect(sharedEl.querySelector('.mod-info small')).toHaveTextContent(DESC);
    expect(sharedEl.querySelector('img.thumb')).toHaveAttribute('src', shared.cover_url);
    expect(sharedEl.querySelector('.mod-side')).toHaveTextContent('7 غرف قادمة');
    expect(sharedEl.querySelector('.mod-side')).toHaveTextContent('0/0 غرفة · 0%');
    expect(sharedEl).not.toHaveClass('is-done');
    // Existing first module keeps its own completion state and order.
    expect(mods[0]).toHaveClass('is-done');
    expect(mods[0].querySelector('.mod-side')).toHaveTextContent('1/1 غرفة · 100%');

    fireEvent.click(sharedEl.querySelector('.mod-head'));
    expect(sharedEl).toHaveTextContent('هذا الموديول قيد الإعداد: 7 غرف قادمة في هذا المسار.');
    expect(sharedEl.querySelectorAll('.rrow')).toHaveLength(0);
    unmount();
  });
});
