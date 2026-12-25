import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const auth = vi.hoisted(() => ({ useAuth: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { from: sb.from, rpc: sb.rpc },
  DIFFICULTY: { easy: 'سهل', medium: 'متوسط', hard: 'صعب' },
  fmtMinutes: (m) => `${m} دقيقة`,
}));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: auth.useAuth }));
vi.mock('../../src/lib/queries', () => ({ invalidateLeaderboard: vi.fn() }));
vi.mock('../../src/components/labs/Lab', () => ({
  labInit: () => ({}),
  default: ({ task }) => <div data-testid={`lab-${task.id}`}>{task.title}</div>,
}));

import Room from '../../src/pages/Room.jsx';

const ROOM = {
  id: 'r1', slug: 'lab-room', title: 'غرفة المختبرات', description: '', cover_url: null,
  difficulty: 'easy', est_minutes: 30, completion_points: 10, access_status: 'open',
  paths: { slug: 'path-1', name_ar: 'المستوى الأول' },
  tasks: [
    { id: 't1', position: 1, title: 'المختبر الأول', body: '', kind: 'lab', points: 10, hint: '', image_url: null, links: [], lab_type: 'factory', lab_config: {}, main_answer: true },
    { id: 't2', position: 2, title: 'المختبر الثاني', body: '', kind: 'lab', points: 20, hint: '', image_url: null, links: [], lab_type: 'factory', lab_config: {}, main_answer: true },
  ],
};

function mockFrom(table) {
  const q = {
    select: () => q, eq: () => q, in: () => q, order: () => q,
    maybeSingle: async () => ({
      data: table === 'rooms' ? ROOM : table === 'room_joins' ? { room_id: 'r1', user_id: 'u1' } : null,
      error: null,
    }),
    then: (resolve, reject) => Promise.resolve({
      data: table === 'task_completions' || table === 'question_completions' ? [] : null,
      error: null,
    }).then(resolve, reject),
  };
  return q;
}

function renderRoom() {
  return render(
    <MemoryRouter initialEntries={['/rooms/lab-room']}>
      <Routes><Route path="/rooms/:slug" element={<Room />} /></Routes>
    </MemoryRouter>,
  );
}

const activeTab = (container) => container.querySelector('.lab-tab-wrap.on .lab-tab');
const tabNames = (container) => [...container.querySelectorAll('.lab-tab')].map((el) => el.textContent.trim());

describe('Room lab tabs and minimize button', () => {
  beforeEach(() => {
    auth.useAuth.mockReturnValue({ user: { id: 'u1' }, refreshProfile: vi.fn() });
    sb.from.mockImplementation(mockFrom);
    sb.rpc.mockImplementation((fn) => {
      if (fn === 'room_status') return Promise.resolve({ data: { unavailable: false, missing: [] }, error: null });
      if (fn === 'my_answers') return Promise.resolve({ data: {}, error: null });
      if (fn === 'path_map') return Promise.resolve({ data: { rooms: [] }, error: null });
      return Promise.resolve({ data: null, error: null });
    });
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.scrollTo = vi.fn();
  });

  it('opens more than one lab as tabs, switches between them, and closes the active tab from the minus button', async () => {
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(2));
    expect(container.querySelector('.pane-lab')).toBeNull();

    // Open the first lab from the task body.
    const firstTask = container.querySelectorAll('.task')[0];
    fireEvent.click(within(firstTask).getByRole('button', { name: /افتح المختبر/ }));
    await waitFor(() => expect(container.querySelector('.pane-lab')).toBeTruthy());
    expect(tabNames(container)).toEqual(['المختبر الأول']);
    expect(activeTab(container)).toHaveTextContent('المختبر الأول');
    expect(within(firstTask).getByRole('button', { name: /افتح المختبر/ })).toBeInTheDocument();
    expect(container.querySelector('.pane-lab .console-h h2')).toHaveTextContent('المختبر الأول');
    expect(await screen.findByTestId('lab-t1')).toBeInTheDocument();
    // The console body is the lab itself: no «أنجز نقاط التحقق…» banner and no title card («المهمة N · مختبر تفاعلي») above it.
    const body = container.querySelector('.pane-lab .console-b');
    expect(body).not.toHaveTextContent('أنجز نقاط التحقق');
    expect(body.querySelector('.cbox')).toBeNull();
    expect(body.firstElementChild).toBe(screen.getByTestId('lab-t1'));

    // Open the second lab: it is added beside the first instead of replacing it.
    const secondTask = container.querySelectorAll('.task')[1];
    fireEvent.click(secondTask.querySelector('.task-h'));
    fireEvent.click(within(secondTask).getByRole('button', { name: /افتح المختبر/ }));
    await waitFor(() => expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(2));
    expect(tabNames(container)).toEqual(['المختبر الأول', 'المختبر الثاني']);
    expect(activeTab(container)).toHaveTextContent('المختبر الثاني');
    expect(container.querySelector('.pane-lab .console-h h2')).toHaveTextContent('المختبر الثاني');
    expect(screen.getByTestId('lab-t2')).toBeInTheDocument();

    // Clicking a tab brings its lab back without closing the others.
    fireEvent.click(container.querySelectorAll('.lab-tab')[0]);
    expect(activeTab(container)).toHaveTextContent('المختبر الأول');
    expect(container.querySelector('.pane-lab .console-h h2')).toHaveTextContent('المختبر الأول');
    expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(2);

    // The minus button closes the active lab and falls back to the remaining tab.
    const footMinus = () => container.querySelector('.console-foot button[aria-label="تصغير"]');
    fireEvent.click(footMinus());
    expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(1);
    expect(tabNames(container)).toEqual(['المختبر الثاني']);
    expect(activeTab(container)).toHaveTextContent('المختبر الثاني');
    expect(container.querySelector('.pane-lab')).toBeTruthy();
    expect(container.querySelector('.pane-lab .console-h h2')).toHaveTextContent('المختبر الثاني');

    // Closing the last tab with minus shuts the lab pane.
    fireEvent.click(footMinus());
    expect(container.querySelector('.pane-lab')).toBeNull();
    expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(0);
    // The room header has no «عرض المختبر» button any more: a lab is opened only from its own task.
    expect(screen.queryByRole('button', { name: /عرض المختبر/ })).toBeNull();
    expect(container.querySelector('.rh-actions')).not.toHaveTextContent('المختبر');

    // Reopening goes through the task's own «افتح المختبر» button and starts again with a lab tab.
    fireEvent.click(within(container.querySelectorAll('.task')[0]).getByRole('button', { name: /افتح المختبر/ }));
    await waitFor(() => expect(container.querySelector('.pane-lab')).toBeTruthy());
    expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(1);
    expect(activeTab(container)).toHaveTextContent('المختبر الأول');
  });

  it('closes a specific lab tab from its own X button while keeping the active lab', async () => {
    const { container } = renderRoom();
    await waitFor(() => expect(container.querySelectorAll('.task')).toHaveLength(2));
    const tasks = container.querySelectorAll('.task');
    fireEvent.click(within(tasks[0]).getByRole('button', { name: /افتح المختبر/ }));
    fireEvent.click(tasks[1].querySelector('.task-h'));
    fireEvent.click(within(tasks[1]).getByRole('button', { name: /افتح المختبر/ }));
    await waitFor(() => expect(container.querySelectorAll('.lab-tab-wrap')).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق المختبر الأول' }));
    expect(tabNames(container)).toEqual(['المختبر الثاني']);
    expect(activeTab(container)).toHaveTextContent('المختبر الثاني');
    expect(container.querySelector('.pane-lab')).toBeTruthy();
  });
});
