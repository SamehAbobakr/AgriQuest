import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WorkshopSafetyLab from '../../src/components/labs/WorkshopSafetyLab';
import { WIDGETS } from '../../src/components/labs/widgets';
import { supabase } from '../../src/lib/supabase';

vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const CFG = {
  flag: true,
  hero_url: '/labs/workshop-safety/hero.webp',
  ppe_banner_url: '/labs/workshop-safety/scene-ppe.webp',
  emergency_banner_url: '/labs/workshop-safety/scene-emergency.webp',
  scenes: [
    { id: 'mechanical', title: 'منطقة الصيانة الميكانيكية', short: 'الصيانة', image_url: '/labs/workshop-safety/scene-mechanical.webp' },
    { id: 'electrical', title: 'منطقة الكهرباء والقياس', short: 'الكهرباء', image_url: '/labs/workshop-safety/scene-electrical.webp' },
    { id: 'sparks', title: 'منطقة اللحام والجلخ', short: 'الشرر', image_url: '/labs/workshop-safety/scene-sparks.webp' },
    { id: 'ppe', title: 'طاولة معدات الوقاية الشخصية', short: 'الوقاية', image_url: '/labs/workshop-safety/scene-ppe.webp' },
  ],
  prompts: [
    { id: 'moving', text: 'حدد البكرة والسير' },
    { id: 'wires', text: 'حدد الأسلاك التالفة' },
    { id: 'sparks', text: 'حدد الشرر' },
    { id: 'eyes', text: 'حدد نظارات الحماية' },
  ],
  ppe: [
    { id: 'q1', prompt: 'سؤال 1', options: [{ id: 'a', text: 'خيار أ' }, { id: 'b', text: 'خيار ب' }] },
    { id: 'q2', prompt: 'سؤال 2', options: [{ id: 'a', text: 'خيار أ' }] },
    { id: 'q3', prompt: 'سؤال 3', options: [{ id: 'a', text: 'خيار أ' }] },
    { id: 'q4', prompt: 'سؤال 4', options: [{ id: 'a', text: 'خيار أ' }] },
    { id: 'q5', prompt: 'سؤال 5', options: [{ id: 'a', text: 'خيار أ' }] },
  ],
  emergency: [
    { id: 'e1', prompt: 'طارئ 1', options: [{ id: 'x', text: 'إجراء س' }] },
    { id: 'e2', prompt: 'طارئ 2', options: [{ id: 'x', text: 'إجراء س' }] },
    { id: 'e3', prompt: 'طارئ 3', options: [{ id: 'x', text: 'إجراء س' }] },
    { id: 'e4', prompt: 'طارئ 4', options: [{ id: 'x', text: 'إجراء س' }] },
  ],
};

describe('WorkshopSafetyLab', () => {
  it('places a scene-scoped hotspot pin on click', () => {
    const set = vi.fn();
    render(<WorkshopSafetyLab cfg={CFG} val={WIDGETS.workshop_safety.init()} set={set} />);
    const canvas = screen.getByRole('application');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200 });
    fireEvent.click(canvas, { clientX: 160, clientY: 100 });
    expect(set).toHaveBeenCalledWith({
      inspect: { moving: { scene: 'mechanical', x: 40, y: 50 } },
      ppe: {},
      emergency: {},
    });
  });

  it('supports keyboard positioning and scene switching', () => {
    const set = vi.fn();
    render(<WorkshopSafetyLab cfg={CFG} val={WIDGETS.workshop_safety.init()} set={set} />);
    fireEvent.click(screen.getByRole('button', { name: /الكهرباء/ }));
    fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
    expect(set).toHaveBeenCalledWith({
      inspect: { moving: { scene: 'electrical', x: 50, y: 50 } },
      ppe: {},
      emergency: {},
    });
  });

  it('records PPE and emergency choices across tabs', () => {
    const set = vi.fn();
    render(<WorkshopSafetyLab cfg={CFG} val={WIDGETS.workshop_safety.init()} set={set} />);
    fireEvent.click(screen.getByRole('tab', { name: /الوقاية والمخاطر/ }));
    fireEvent.click(screen.getByLabelText('خيار أ', { selector: 'input[name="wsl-ppe-q1"]' }));
    expect(set).toHaveBeenCalledWith({
      inspect: {},
      ppe: { q1: 'a' },
      emergency: {},
    });

    fireEvent.click(screen.getByRole('tab', { name: /الاستجابة للطوارئ/ }));
    expect(screen.getByText('123')).toBeInTheDocument();
    expect(screen.getByText('180')).toBeInTheDocument();
    expect(screen.getByText('122')).toBeInTheDocument();
  });

  it('gates submission until all 3 stages are answered', () => {
    expect(WIDGETS.workshop_safety.canSend({ inspect: {}, ppe: {}, emergency: {} })).toBe(false);
    expect(
      WIDGETS.workshop_safety.canSend({
        inspect: {
          moving: { scene: 'mechanical', x: 40, y: 40 },
          wires: { scene: 'electrical', x: 60, y: 50 },
          sparks: { scene: 'sparks', x: 55, y: 45 },
          eyes: { scene: 'ppe', x: 70, y: 30 },
        },
        ppe: { q1: 'a', q2: 'a', q3: 'a', q4: 'a', q5: 'a' },
        emergency: { e1: 'x', e2: 'x', e3: 'x', e4: 'x' },
      })
    ).toBe(true);
  });

  it('runs per-stage verification and shows pinpoint hotspot error reasons', async () => {
    supabase.rpc.mockResolvedValue({
      data: {
        stage: 'inspect',
        stage_ok: false,
        items: {
          moving: { ok: true, reason: 'ok' },
          wires: { ok: false, reason: 'wrong_scene' },
          sparks: { ok: false, reason: 'off_target' },
          eyes: { ok: true, reason: 'ok' },
        },
      },
      error: null,
    });
    const fullInspect = {
      inspect: {
        moving: { scene: 'mechanical', x: 40, y: 40 },
        wires: { scene: 'sparks', x: 60, y: 50 },
        sparks: { scene: 'sparks', x: 10, y: 10 },
        eyes: { scene: 'ppe', x: 70, y: 30 },
      },
      ppe: {},
      emergency: {},
    };
    render(<WorkshopSafetyLab cfg={CFG} val={fullInspect} set={vi.fn()} taskId="task-uuid-1" />);
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من هذه المرحلة' }));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'inspect', inspect: fullInspect.inspect },
      });
    });
    expect(await screen.findByText(/يوجد خطأ في رقم/)).toBeInTheDocument();
    expect(screen.getByText(/اخترت مشهدًا غير صحيح/)).toBeInTheDocument();
    expect(screen.getByText(/العلامة بعيدة قليلًا/)).toBeInTheDocument();
  });

  it('renders final verification summary chips and marks failing items across stages', () => {
    const val = {
      inspect: {
        moving: { scene: 'mechanical', x: 40, y: 40 },
        wires: { scene: 'electrical', x: 60, y: 50 },
        sparks: { scene: 'sparks', x: 55, y: 45 },
        eyes: { scene: 'ppe', x: 70, y: 30 },
      },
      ppe: { q1: 'b', q2: 'a', q3: 'a', q4: 'a', q5: 'a' },
      emergency: { e1: 'x', e2: 'x', e3: 'x', e4: 'x' },
    };
    const res = {
      ok: false,
      details: {
        stage_ok: { inspect: true, ppe: false, emergency: true },
        inspect: {
          moving: { ok: true, reason: 'ok' },
          wires: { ok: true, reason: 'ok' },
          sparks: { ok: true, reason: 'ok' },
          eyes: { ok: true, reason: 'ok' },
        },
        ppe: {
          q1: { ok: false, reason: 'wrong' },
          q2: { ok: true, reason: 'ok' },
          q3: { ok: true, reason: 'ok' },
          q4: { ok: true, reason: 'ok' },
          q5: { ok: true, reason: 'ok' },
        },
        emergency: {
          e1: { ok: true, reason: 'ok' },
          e2: { ok: true, reason: 'ok' },
          e3: { ok: true, reason: 'ok' },
          e4: { ok: true, reason: 'ok' },
        },
      },
    };
    render(<WorkshopSafetyLab cfg={CFG} val={val} set={vi.fn()} taskId="task-uuid-1" res={res} />);
    expect(screen.getByText(/نتيجة التحقق النهائي/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /الوقاية والمخاطر: 1 خطأ/ }));
    expect(screen.getByText(/إجابة غير صحيحة/)).toBeInTheDocument();
  });
});
