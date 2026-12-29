import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const sb = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc: sb.rpc } }));

import RoomCompleteFlow from '../../src/components/RoomCompleteFlow.jsx';

const ROOM = { id: 'r1', slug: 'test-room', title: 'غرفة تجريبية', completion_points: 10 };
const TASKS = [{ id: 't1', points: 20 }, { id: 't2', points: 20 }];

function renderFlow(props = {}) {
  const onClose = vi.fn();
  const view = render(
    <MemoryRouter initialEntries={['/rooms/test-room']}>
      <Routes>
        <Route path="/rooms/:slug" element={<RoomCompleteFlow room={ROOM} tasks={TASKS} result={{ points: 10, badges: [] }} user={{ id: 'u1', email: 'learner@example.com' }} profile={{ username: 'سالم' }} onClose={onClose} {...props} />} />
        <Route path="/dashboard" element={<div>DASHBOARD PAGE</div>} />
      </Routes>
    </MemoryRouter>,
  );
  return { ...view, onClose };
}

function toShare() {
  fireEvent.click(screen.getByRole('button', { name: /متابعة/ }));
}

function toFeedback() {
  toShare();
  fireEvent.click(screen.getByRole('button', { name: /متابعة/ }));
}

describe('RoomCompleteFlow (celebration → share → feedback → dashboard)', () => {
  beforeEach(() => { sb.rpc.mockReset().mockResolvedValue({ data: { saved: true }, error: null }); });

  it('opens on the celebration step with the new animated sprout art and only two steps', () => {
    const { container } = renderFlow();
    expect(screen.getByRole('heading', { name: /أحسنت يا سالم! أكملت الغرفة!/ })).toBeInTheDocument();
    expect(container.querySelector('.rcf-sprout')).toBeTruthy();
    expect(container.querySelector('.rcf-pulse')).toBeTruthy();
    expect(screen.getByText('المهام المنجزة')).toBeInTheDocument();
    expect(screen.getByText('نقاط الغرفة')).toBeInTheDocument();
    expect(screen.getAllByText('50')).toHaveLength(1);
    const steps = [...container.querySelectorAll('.rcf-steps li')];
    expect(steps).toHaveLength(2);
    expect(steps[0]).toHaveTextContent('اكتمال الغرفة');
    expect(steps[1]).toHaveTextContent('المشاركة');
    expect(screen.queryByText(/السلسلة/)).toBeNull();
    expect(screen.queryByText(/الدوري/)).toBeNull();
    expect(screen.queryByText(/برونزي/)).toBeNull();
    expect(screen.queryByText(/تعلّمي/)).toBeNull();
    expect(container.querySelector('.rcf-goal')).toBeNull();
    expect(container.querySelector('.rcf-board')).toBeNull();
  });

  it('moves to share then dashboard when skipping the celebration', async () => {
    const { onClose } = renderFlow();
    toShare();
    expect(screen.getByRole('heading', { name: /شارك تقدمك/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /LinkedIn/ })).toHaveAttribute('href', expect.stringContaining('linkedin.com/sharing'));
    expect(screen.getByRole('link', { name: /WhatsApp/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تخطَّ، أحب الاحتفال بهدوء' }));
    expect(await screen.findByText('DASHBOARD PAGE')).toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('shows the feedback dialog after share and submits all three answers before going to the dashboard', async () => {
    const { onClose } = renderFlow();
    toFeedback();
    const dialog = screen.getByRole('dialog', { name: /شاركنا رأيك/ });
    expect(within(dialog).getByLabelText('ما الذي أعجبك في الغرفة؟')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('ما الذي لم يعجبك في الغرفة؟')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/أرسل اقتراحاتك وأفكارك وتعليقاتك/)).toBeInTheDocument();
    const send = within(dialog).getByRole('button', { name: 'إرسال الملاحظات' });
    expect(send).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText('ما الذي أعجبك في الغرفة؟'), { target: { value: 'الشرح واضح' } });
    fireEvent.change(within(dialog).getByLabelText('ما الذي لم يعجبك في الغرفة؟'), { target: { value: 'بعض الأسئلة طويلة' } });
    fireEvent.change(within(dialog).getByLabelText(/أرسل اقتراحاتك وأفكارك وتعليقاتك/), { target: { value: 'أضيفوا أمثلة' } });
    expect(send).toBeEnabled();
    fireEvent.click(send);

    await waitFor(() => expect(sb.rpc).toHaveBeenCalledWith('submit_room_feedback', {
      p_room: 'r1', p_liked: 'الشرح واضح', p_disliked: 'بعض الأسئلة طويلة', p_suggestions: 'أضيفوا أمثلة',
    }));
    expect(await screen.findByText('DASHBOARD PAGE')).toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
  });

  it('lets the learner skip the feedback dialog straight to the dashboard', async () => {
    renderFlow();
    toFeedback();
    const dialog = screen.getByRole('dialog', { name: /شاركنا رأيك/ });
    // The skip link sits outside the form card but inside the flow dialog.
    fireEvent.click(screen.getAllByRole('button', { name: 'تخطَّ، أحب الاحتفال بهدوء' }).at(-1));
    expect(await screen.findByText('DASHBOARD PAGE')).toBeInTheDocument();
    expect(dialog).not.toBeInTheDocument();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('reports a helpful message when the feedback migration is not applied yet', async () => {
    sb.rpc.mockResolvedValue({ data: null, error: { message: 'Could not find the function public.submit_room_feedback' } });
    renderFlow();
    toFeedback();
    const dialog = screen.getByRole('dialog', { name: /شاركنا رأيك/ });
    fireEvent.change(within(dialog).getByLabelText('ما الذي أعجبك في الغرفة؟'), { target: { value: 'جيد' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'إرسال الملاحظات' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('080_room_feedback.sql'));
    expect(screen.queryByText('DASHBOARD PAGE')).toBeNull();
  });
});
