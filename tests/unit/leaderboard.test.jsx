import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ getLevels: vi.fn(), getLeaderboard: vi.fn() }));
vi.mock('../../src/lib/queries', () => ({ getLevels: mocks.getLevels, getLeaderboard: mocks.getLeaderboard }));
vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-me' } }) }));

import Leaderboard from '../../src/pages/Leaderboard.jsx';

const LEVELS = { data: [{ level: 1, name_ar: 'مبتدئ' }, { level: 3, name_ar: 'ممارس' }], error: null };
const row = (n, extra = {}) => ({
  user_id: `u${n}`, rnk: n, username: `player${n}`, level: n === 1 ? 3 : 1, pts: 1000 - n * 10, rooms: 5 - (n % 3),
  chg: n === 1 ? 2 : n === 2 ? -1 : 0, avatar_url: n === 1 ? 'https://cdn.example/a.webp' : null, ...extra,
});
const BOARD = {
  rows: [row(1), row(2), row(3), row(4), row(5), row(6), row(7)],
  me: { user_id: 'u-me', rnk: 120, username: 'me_user', level: 1, pts: 25, rooms: 1, chg: 3, avatar_url: null },
};

function renderBoard() {
  return render(<MemoryRouter><Leaderboard /></MemoryRouter>);
}

describe('Leaderboard page', () => {
  beforeEach(() => {
    mocks.getLevels.mockResolvedValue(LEVELS);
    mocks.getLeaderboard.mockResolvedValue({ data: BOARD, error: null });
  });

  it('renders the podium, grid, line rows and the out-of-list "me" row with Arabic labels', async () => {
    const { container } = renderBoard();
    expect(await screen.findByText('player1')).toBeInTheDocument();

    // 7 rows: #1 as the big card, #2–#5 in the grid, #6–#7 as line rows, plus my own row appended at the end.
    const cards = container.querySelectorAll('.ldr-card');
    expect(cards).toHaveLength(8);
    expect(container.querySelectorAll('.ldr-card.first')).toHaveLength(1);
    expect(container.querySelectorAll('.ldr-card.podium')).toHaveLength(4);
    expect(container.querySelectorAll('.ldr-card.line')).toHaveLength(3);
    expect(container.querySelector('.ldr-card.first')).toHaveTextContent('player1');
    expect(container.querySelector('.ldr-card.first .ldr-crown')).toBeTruthy();

    // Level names come from the levels table.
    expect(screen.getByText('player1').closest('.ldr-card')).toHaveTextContent('ممارس');
    expect(screen.getByText('player2').closest('.ldr-card')).toHaveTextContent('مبتدئ');

    // Header shows my rank; my appended row is marked .me.
    expect(container.querySelector('.ldr-mine')).toHaveTextContent('120');
    const mine = container.querySelectorAll('.ldr-card.me');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toHaveTextContent('me_user');
    expect(mine[0]).toHaveClass('line');

    // Rank changes use accessible up/down markers and a dash for no change.
    expect(screen.getByText('player1').closest('.ldr-card').querySelector('.ldr-stats .ok')).toHaveTextContent('2');
    expect(screen.getByText('player2').closest('.ldr-card').querySelector('.ldr-stats .err')).toHaveTextContent('1');
    expect(screen.getByText('player3').closest('.ldr-card').querySelector('.ldr-stats')).toHaveTextContent('—');

    // Each row links to the public profile and images are lazy-loaded.
    expect(container.querySelector('a.ldr-card.first')).toHaveAttribute('href', '/u/player1');
    const img = container.querySelector('img.ldr-ava');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
  });

  it('loads the leaderboard for the signed-in user and switches period on tab click', async () => {
    renderBoard();
    await screen.findByText('player1');
    expect(mocks.getLeaderboard).toHaveBeenCalledWith('weekly', 50, 'u-me');

    mocks.getLeaderboard.mockResolvedValueOnce({ data: { rows: [row(9)], me: null }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'الشهر' }));
    await waitFor(() => expect(mocks.getLeaderboard).toHaveBeenCalledWith('monthly', 50, 'u-me'));
    expect(await screen.findByText('player9')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الشهر' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'الأسبوع' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('does not duplicate the "me" row when it is already inside the top rows', async () => {
    mocks.getLeaderboard.mockResolvedValue({
      data: { rows: [row(1), row(2, { user_id: 'u-me', username: 'me_user' })], me: row(2, { user_id: 'u-me', username: 'me_user' }) },
      error: null,
    });
    const { container } = renderBoard();
    await screen.findByText('player1');
    expect(container.querySelectorAll('.ldr-card.me')).toHaveLength(1);
    expect(container.querySelectorAll('.ldr-card')).toHaveLength(2);
    expect(container.querySelector('.ldr-mine')).toHaveTextContent('2');
  });

  it('renders the empty state when there are no rows', async () => {
    mocks.getLeaderboard.mockResolvedValue({ data: { rows: [], me: null }, error: null });
    const { container } = renderBoard();
    expect(await screen.findByText(/لا توجد نقاط في هذه الفترة بعد/)).toBeInTheDocument();
    expect(container.querySelector('.ldr-mine')).toBeNull();
    expect(container.querySelectorAll('.ldr-card')).toHaveLength(0);
  });

  it('shows the error alert when the RPC fails', async () => {
    mocks.getLeaderboard.mockResolvedValue({ data: null, error: { message: 'boom' } });
    renderBoard();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('تعذر تحميل الترتيب');
    expect(screen.queryByText('player1')).toBeNull();
  });

  it('shows the loading hint before data arrives', async () => {
    let resolve;
    mocks.getLeaderboard.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { container } = renderBoard();
    expect(within(container).getByText('جار التحميل…')).toBeInTheDocument();
    resolve({ data: BOARD, error: null });
    expect(await screen.findByText('player1')).toBeInTheDocument();
  });
});
