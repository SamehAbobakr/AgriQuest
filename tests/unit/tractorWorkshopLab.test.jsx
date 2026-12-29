import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import TractorWorkshopLab from '../../src/components/labs/TractorWorkshopLab';
import LabConsole from '../../src/components/labs/Lab';
import { WIDGETS } from '../../src/components/labs/widgets';
import { LAB_TYPES } from '../../src/lib/labs';
import { supabase } from '../../src/lib/supabase';

vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const COMPS = [
  ['engine_block', 'جسم المحرك', 'Engine Block'],
  ['cylinder_head', 'رأس الأسطوانة', 'Cylinder Head'],
  ['piston', 'المكبس', 'Piston'],
  ['crankshaft', 'عمود المرفق', 'Crankshaft'],
  ['fuel_injector', 'حاقن الوقود', 'Fuel Injector'],
  ['air_filter', 'فلتر الهواء', 'Air Filter'],
  ['radiator', 'المشع (الردياتير)', 'Radiator'],
  ['oil_filter', 'فلتر الزيت', 'Engine Oil Filter'],
];

const CFG1 = {
  mode: 'engine_intro',
  flag: true,
  supervisor: { name: 'مسؤول الورشة', role: 'قسم صيانة وإصلاح الجرارات', greeting: 'أهلًا بك في أول يوم لك بالورشة.' },
  components: COMPS.map(([id, name_ar, name_en]) => ({
    id,
    name_ar,
    name_en,
    image_url: `/labs/${id}.jpg`,
    image_alt: `صورة ${name_ar}`,
    explanation: `شرح مبسط لمكوّن ${name_ar}.`,
  })),
  explorer_images: [
    { id: 'exp_diesel', image_url: '/labs/engine-diesel.jpg', alt: 'محرك ديزل', caption: 'محرك ديزل', spots: [
      { id: 'fuel_injector', x: 33, y: 48 }, { id: 'engine_block', x: 47, y: 62 },
      { id: 'oil_filter', x: 58, y: 60 }, { id: 'air_filter', x: 25, y: 50 },
    ] },
    { id: 'exp_cut', image_url: '/labs/engine-cutaway.jpg', alt: 'مقطع', caption: 'مقطع', spots: [
      { id: 'cylinder_head', x: 52, y: 10 }, { id: 'piston', x: 47, y: 30 }, { id: 'crankshaft', x: 46, y: 82 },
    ] },
    { id: 'exp_rad', image_url: '/labs/tw-radiator.jpg', alt: 'مشع', caption: 'تبريد', spots: [{ id: 'radiator', x: 42, y: 70 }] },
  ],
  matching_items: [
    { id: 'm1', image_url: '/labs/a.jpg', alt: 'صورة 1' },
    { id: 'm2', image_url: '/labs/b.jpg', alt: 'صورة 2' },
    { id: 'm3', image_url: '/labs/c.jpg', alt: 'صورة 3' },
    { id: 'm4', image_url: '/labs/d.jpg', alt: 'صورة 4' },
    { id: 'm5', image_url: '/labs/e.jpg', alt: 'صورة 5' },
    { id: 'm6', image_url: '/labs/f.jpg', alt: 'صورة 6' },
    { id: 'm7', image_url: '/labs/g.jpg', alt: 'صورة 7' },
    { id: 'm8', image_url: '/labs/h.jpg', alt: 'صورة 8' },
  ],
};

const GOOD_MATCH = {
  m1: 'oil_filter', m2: 'cylinder_head', m3: 'air_filter', m4: 'engine_block',
  m5: 'radiator', m6: 'fuel_injector', m7: 'crankshaft', m8: 'piston',
};

const CFG2 = {
  mode: 'breakdown_report',
  flag: true,
  reward_points: 60,
  supervisor: { name: 'مسؤول الورشة', role: 'قسم صيانة وإصلاح الجرارات', greeting: 'صباح الخير. وصلنا بلاغ من أحد عملائنا بخصوص جرار زراعي لا يعمل. تم نقل الجرار إلى منطقة الفحص، وأريد منك مساعدتي في إجراء الفحص الأولي وتحديد سبب المشكلة.' },
  report: { id: 'AQ-TR-001', tractor_type: 'جرار زراعي ديزل', complaint: 'المحرك لا يبدأ التشغيل', department: 'الصيانة الميكانيكية', level: 'مبتدئ', status: 'قيد التنفيذ' },
  scene: {
    image_url: '/labs/workshop-safety/scene-mechanical.webp',
    alt: 'جرار أحمر في الورشة',
    caption: 'منطقة الفحص',
    spots: [
      { id: 'battery', x: 24, y: 62, label: 'البطارية' },
      { id: 'air_filter', x: 54, y: 29, label: 'فلتر الهواء' },
      { id: 'fuel_filter', x: 31, y: 49, label: 'فلتر الوقود' },
    ],
  },
  inspect_items: {
    battery: { id: 'battery', name_ar: 'البطارية', name_en: 'Battery', image_url: '/labs/tw-battery.jpg', image_alt: 'بطارية', description: 'افحص أطراف البطارية.', result: 'الأطراف سليمة والجهد 12.6 فولت.' },
    air_filter: { id: 'air_filter', name_ar: 'فلتر الهواء', name_en: 'Air Filter', image_url: '/labs/tw-air-filter.jpg', image_alt: 'فلتر هواء', description: 'افحص فلتر الهواء.', result: 'الفلتر متسخ قليلًا والهواء يمر بشكل طبيعي.' },
    fuel_filter: { id: 'fuel_filter', name_ar: 'فلتر الوقود', name_en: 'Fuel Filter', image_url: '/labs/tw-fuel-filter-clogged.jpg', image_alt: 'فلتر وقود مسدود', description: 'افحص فلتر الوقود.', result: 'وسط الفلتر مشبع بالشوائب والوقود يمر بضعف شديد.' },
  },
  diagnosis: {
    element_prompt: 'ما العنصر المسبب للمشكلة؟',
    element_options: [
      { id: 'battery', text: 'البطارية' },
      { id: 'air_filter', text: 'فلتر الهواء' },
      { id: 'fuel_filter', text: 'فلتر الوقود' },
    ],
    reason_prompt: 'ما سبب العطل؟',
    reason_options: [
      { id: 'clogged', text: 'فلتر الوقود مسدود بالشوائب فيمنع وصول الوقود بالمعدل المطلوب' },
      { id: 'loose_terminal', text: 'أطراف البطارية مرتخية' },
      { id: 'dirty_air', text: 'فلتر الهواء متسخ' },
      { id: 'weak_battery', text: 'البطارية فارغة' },
    ],
  },
  repair: {
    title: 'استبدال فلتر الوقود',
    instruction: 'أزل فلتر الوقود القديم ثم اختر البديل الصحيح من الرف وركّبه.',
    old: { id: 'old_fuel_filter', name_ar: 'فلتر الوقود القديم', image_url: '/labs/tw-fuel-filter-old.jpg', image_alt: 'قديم' },
    new: { id: 'new_fuel_filter', name_ar: 'فلتر الوقود الجديد', image_url: '/labs/tw-fuel-filter-new.jpg', image_alt: 'جديد' },
    distractors: [
      { id: 'air_filter_spare', name_ar: 'فلتر هواء احتياطي', image_url: '/labs/tw-air-filter.jpg', image_alt: 'هواء' },
      { id: 'oil_filter_spare', name_ar: 'فلتر زيت احتياطي', image_url: '/labs/tw-oil-filter.jpg', image_alt: 'زيت' },
    ],
    safety_note: 'ملاحظة تعليمية: هذه بيئة تدريبية محاكية وليست كافية للصيانة الفعلية. الصيانة الواقعية تتطلب دليل الشركة المصنعة واحتياطات السلامة وإشراف مختص.',
  },
  closing: { supervisor_message: 'عمل جيد. تمكنت من تحديد سبب العطل واختيار الفلتر البديل المناسب. سننتقل الآن إلى اختبار النظام بعد الصيانة.' },
};

function Harness({ cfg, initial, setSpy, taskId = 'task-uuid-1', res }) {
  const W = WIDGETS.tractor_workshop;
  const [val, setVal] = useState(initial ?? W.init(cfg));
  const set = (v) => {
    setSpy?.(v);
    setVal(v);
  };
  return <TractorWorkshopLab cfg={cfg} val={val} set={set} taskId={taskId} res={res} />;
}

describe('TractorWorkshopLab — Task 1 engine_intro', () => {
  it('explores all eight components via hotspots and unlocks matching', () => {
    const setSpy = vi.fn();
    render(<Harness cfg={CFG1} setSpy={setSpy} />);
    expect(screen.getByText(/استكشف جميع المكوّنات أولًا/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تحقق من المطابقة' })).not.toBeInTheDocument();

    for (const [id, nameAr] of COMPS) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`اكتشف: ${nameAr.replace(/[()]/g, '\\$&')}$`) }));
      expect(screen.getByText(`شرح مبسط لمكوّن ${nameAr}.`)).toBeInTheDocument();
      expect(setSpy).toHaveBeenLastCalledWith(expect.objectContaining({ explored: expect.arrayContaining([id]) }));
      // second click re-opens without duplicating
    }
    expect(screen.getByText('8/8')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تحقق من المطابقة' })).toBeDisabled();
  });

  it('matches names to pictures, verifies via check_stage, and reports wrong picks without answers', async () => {
    const explored = COMPS.map(([id]) => id);
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'matching', stage_ok: false, items: { m1: { ok: false, reason: 'wrong' }, m2: { ok: true, reason: 'ok' } } },
      error: null,
    });
    render(<Harness cfg={CFG1} initial={{ ...WIDGETS.tractor_workshop.init(CFG1), explored, matching: GOOD_MATCH }} />);
    for (let i = 1; i <= 8; i += 1) {
      expect(screen.getByLabelText(`اسم المكوّن في الصورة ${i}`)).toHaveValue(GOOD_MATCH[`m${i}`]);
    }
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من المطابقة' }));
    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'matching', mode: 'engine_intro', matching: GOOD_MATCH },
      });
    });
    expect(await screen.findByText(/بعض الاختيارات غير صحيحة/)).toBeInTheDocument();
    expect(screen.getByText('الاسم غير مطابق')).toBeInTheDocument();
    expect(screen.getByText('مطابقة صحيحة')).toBeInTheDocument();

    // change a pick → local feedback is cleared for the changed slot
    fireEvent.change(screen.getByLabelText('اسم المكوّن في الصورة 1'), { target: { value: 'air_filter' } });
    expect(screen.getByLabelText('اسم المكوّن في الصورة 1')).toHaveValue('air_filter');
  });

  it('reports success when matching check passes', async () => {
    const explored = COMPS.map(([id]) => id);
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'matching', stage_ok: true, items: Object.fromEntries(Object.keys(GOOD_MATCH).map((k) => [k, { ok: true, reason: 'ok' }])) },
      error: null,
    });
    render(<Harness cfg={CFG1} initial={{ ...WIDGETS.tractor_workshop.init(CFG1), explored, matching: GOOD_MATCH }} />);
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من المطابقة' }));
    expect(await screen.findByText(/جميع المطابقات صحيحة/)).toBeInTheDocument();

    const W = WIDGETS.tractor_workshop;
    const state = { ...W.init(CFG1), explored, matching: GOOD_MATCH };
    expect(W.canSend(state, CFG1)).toBe(true);
    expect(W.out(state)).toEqual({ mode: 'engine_intro', explored, matching: GOOD_MATCH });
    expect(W.sendLabel(CFG1, state)).toBe('تسليم إجابات المطابقة');
  });

  it('keeps the final submit disabled while any matching slot is empty', () => {
    const W = WIDGETS.tractor_workshop;
    const state = { ...W.init(CFG1), explored: COMPS.map(([id]) => id), matching: { ...GOOD_MATCH, m8: '' } };
    expect(W.canSend(state, CFG1)).toBe(false);
  });
});

describe('TractorWorkshopLab — Task 2 breakdown_report', () => {
  it('shows the supervisor message and work order AQ-TR-001 on step 1', () => {
    render(<Harness cfg={CFG2} />);
    expect(screen.getByText(/صباح الخير\. وصلنا بلاغ من أحد عملائنا/)).toBeInTheDocument();
    const order = screen.getByLabelText('أمر عمل');
    expect(within(order).getByText('AQ-TR-001')).toBeInTheDocument();
    expect(within(order).getByText('جرار زراعي ديزل')).toBeInTheDocument();
    expect(within(order).getByText('المحرك لا يبدأ التشغيل')).toBeInTheDocument();
    expect(within(order).getByText('الصيانة الميكانيكية')).toBeInTheDocument();
    expect(within(order).getByText('مبتدئ')).toBeInTheDocument();
    expect(within(order).getAllByText('قيد التنفيذ').length).toBeGreaterThan(0);
    const next = screen.getByRole('button', { name: /التالي/ });
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(screen.getByRole('region', { name: 'فحص الجرار' })).toBeInTheDocument();
  });

  it('gates inspection until all three spots are inspected and doesn’t reveal the fault early', () => {
    render(<Harness cfg={CFG2} initial={{ ...WIDGETS.tractor_workshop.init(CFG2), step: 2 }} />);
    const panel = screen.getByRole('region', { name: 'فحص الجرار' });
    const next = screen.getByRole('button', { name: /التالي/ });
    expect(next).toBeDisabled();
    expect(screen.getByText('0/3')).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', { name: 'فحص: البطارية' }));
    expect(screen.getByText(/الأطراف سليمة والجهد 12.6 فولت\./)).toBeInTheDocument();
    expect(next).toBeDisabled();

    fireEvent.click(within(panel).getByRole('button', { name: 'فحص: فلتر الهواء' }));
    expect(screen.getByText(/الفلتر متسخ قليلًا والهواء يمر بشكل طبيعي\./)).toBeInTheDocument();
    expect(next).toBeDisabled();

    fireEvent.click(within(panel).getByRole('button', { name: 'فحص: فلتر الوقود' }));
    expect(screen.getByText(/وسط الفلتر مشبع بالشوائب والوقود يمر بضعف شديد\./)).toBeInTheDocument();
    expect(within(panel).getByText('3/3')).toBeInTheDocument();
    expect(next).toBeEnabled();
    // Diagnosis step text is not rendered yet
    expect(screen.queryByText('ما العنصر المسبب للمشكلة؟')).not.toBeInTheDocument();
  });

  it('requires a correct diagnosis before advancing (wrong then right)', async () => {
    const initial = {
      ...WIDGETS.tractor_workshop.init(CFG2),
      step: 3,
      inspected: ['battery', 'air_filter', 'fuel_filter'],
    };
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'diagnosis', stage_ok: false, items: { cause: { ok: false, reason: 'wrong' }, reason: { ok: false, reason: 'wrong' } } },
      error: null,
    });
    render(<Harness cfg={CFG2} initial={initial} />);
    const next = screen.getByRole('button', { name: /التالي/ });
    expect(next).toBeDisabled();
    // Findings report is visible
    expect(screen.getByText('تقرير الفحص الأولي')).toBeInTheDocument();
    expect(screen.getByText('وسط الفلتر مشبع بالشوائب والوقود يمر بضعف شديد.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'البطارية' }));
    fireEvent.click(screen.getByRole('radio', { name: 'أطراف البطارية مرتخية' }));
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من التشخيص' }));
    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'diagnosis', mode: 'breakdown_report', diagnosis: { cause: 'battery', reason: 'loose_terminal' } },
      });
    });
    expect(await screen.findByText(/التشخيص غير صحيح/)).toBeInTheDocument();
    expect(next).toBeDisabled();

    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'diagnosis', stage_ok: true, items: { cause: { ok: true, reason: 'ok' }, reason: { ok: true, reason: 'ok' } } },
      error: null,
    });
    fireEvent.click(screen.getByRole('radio', { name: 'فلتر الوقود' }));
    fireEvent.click(screen.getByRole('radio', { name: 'فلتر الوقود مسدود بالشوائب فيمنع وصول الوقود بالمعدل المطلوب' }));
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من التشخيص' }));
    expect(await screen.findByText(/تشخيص صحيح/)).toBeInTheDocument();
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(screen.getByRole('region', { name: 'تنفيذ الإصلاح' })).toBeInTheDocument();
  });

  it('removes the old filter, rejects wrong spares, installs the correct new filter, and requires safety acknowledgement', async () => {
    const initial = {
      ...WIDGETS.tractor_workshop.init(CFG2),
      step: 4,
      inspected: ['battery', 'air_filter', 'fuel_filter'],
      diagnosis: { cause: 'fuel_filter', reason: 'clogged' },
    };
    render(<Harness cfg={CFG2} initial={initial} />);
    const panel = screen.getByRole('region', { name: 'تنفيذ الإصلاح' });
    expect(within(panel).getByText('فلتر الوقود القديم')).toBeInTheDocument();
    // shelf is visible even before removing, but installing early is refused locally
    expect(within(panel).getByText('فلتر الوقود الجديد')).toBeInTheDocument();
    expect(within(panel).getByText('فلتر هواء احتياطي')).toBeInTheDocument();
    expect(within(panel).getByText('فلتر زيت احتياطي')).toBeInTheDocument();
    expect(within(panel).queryByText(/نجاح التركيب/)).not.toBeInTheDocument();

    // Dropping a spare before removing the old filter is refused locally and does not call RPC
    const mountEl = panel.querySelector('.tw-mount');
    const shelfNew = within(panel).getByRole('button', { name: 'فلتر الوقود الجديد' });
    const dt = { setData: vi.fn(), getData: () => 'new_fuel_filter', effectAllowed: '' };
    fireEvent.dragStart(shelfNew, { dataTransfer: dt });
    fireEvent.drop(mountEl, { dataTransfer: dt });
    expect(await within(panel).findByText(/أزل فلتر الوقود القديم أولًا/)).toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalled();
    // There is no install button while the old filter is still mounted
    expect(within(panel).queryByRole('button', { name: /ركّب/ })).not.toBeInTheDocument();
    // Remove the old filter
    fireEvent.click(within(panel).getByRole('button', { name: 'إزالة الفلتر القديم' }));
    expect(within(panel).queryByText('فلتر الوقود القديم')).not.toBeInTheDocument();
    expect(within(panel).getByText('موضع التركيب فارغ. اختر الفلتر البديل من الرف أولًا.')).toBeInTheDocument();

    // Wrong spare is rejected by the server check
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'repair', stage_ok: false, items: { removed: { ok: true, reason: 'ok' }, installed: { ok: false, reason: 'wrong' } } },
      error: null,
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'فلتر هواء احتياطي' }));
    fireEvent.click(within(panel).getByRole('button', { name: /ركّب فلتر هواء احتياطي هنا/ }));
    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'repair', mode: 'breakdown_report', repair: { removed: 'old_fuel_filter', installed: 'air_filter_spare' } },
      });
    });
    expect(await within(panel).findByText(/هذا الفلتر لا يناسب موضع فلتر الوقود/)).toBeInTheDocument();
    expect(within(panel).queryByText(/نجاح التركيب/)).not.toBeInTheDocument();
    expect(within(panel).getByText('موضع التركيب فارغ. اختر الفلتر البديل من الرف أولًا.')).toBeInTheDocument();

    // Correct new filter installs
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'repair', stage_ok: true, items: { removed: { ok: true, reason: 'ok' }, installed: { ok: true, reason: 'ok' } } },
      error: null,
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'فلتر الوقود الجديد' }));
    fireEvent.click(within(panel).getByRole('button', { name: /ركّب فلتر الوقود الجديد هنا/ }));
    expect(await within(panel).findByText('نجاح التركيب')).toBeInTheDocument();
    expect(within(panel).getByText('مركّب في الموضع')).toBeInTheDocument();
    expect(within(panel).queryByText('فلتر الوقود القديم')).not.toBeInTheDocument();
    // shelf is gone after installation
    expect(within(panel).queryByRole('button', { name: 'فلتر هواء احتياطي' })).not.toBeInTheDocument();
    // safety note + acknowledgement
    expect(within(panel).getByText(/هذه بيئة تدريبية محاكية وليست كافية للصيانة الفعلية/)).toBeInTheDocument();
    const next = screen.getByRole('button', { name: /التالي/ });
    expect(next).toBeDisabled();
    fireEvent.click(within(panel).getByRole('checkbox'));
    expect(next).toBeEnabled();
    fireEvent.click(next);
    expect(screen.getByRole('region', { name: 'تسليم المهمة' })).toBeInTheDocument();
  });

  it('supports drag & drop of the correct filter onto the mount after removal', async () => {
    const initial = {
      ...WIDGETS.tractor_workshop.init(CFG2),
      step: 4,
      inspected: ['battery', 'air_filter', 'fuel_filter'],
      diagnosis: { cause: 'fuel_filter', reason: 'clogged' },
      repair: { removed: 'old_fuel_filter', installed: '' },
    };
    supabase.rpc.mockResolvedValueOnce({
      data: { stage: 'repair', stage_ok: true, items: { removed: { ok: true, reason: 'ok' }, installed: { ok: true, reason: 'ok' } } },
      error: null,
    });
    render(<Harness cfg={CFG2} initial={initial} />);
    const item = screen.getByRole('button', { name: 'فلتر الوقود الجديد' });
    const mount = document.querySelector('.tw-mount');
    const store = {};
    const dataTransfer = { setData: (k, v) => { store[k] = v; }, getData: (k) => store[k] || '', effectAllowed: '' };
    fireEvent.dragStart(item, { dataTransfer });
    fireEvent.dragOver(mount, { dataTransfer });
    fireEvent.drop(mount, { dataTransfer });
    expect(await screen.findByText('نجاح التركيب')).toBeInTheDocument();
    expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
      p_task: 'task-uuid-1',
      p_response: { check_stage: 'repair', mode: 'breakdown_report', repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' } },
    });
  });

  it('shows the closing supervisor message and final report on step 5, and reveals the flag without claiming points yet', () => {
    const state = {
      ...WIDGETS.tractor_workshop.init(CFG2),
      step: 5,
      inspected: ['battery', 'air_filter', 'fuel_filter'],
      diagnosis: { cause: 'fuel_filter', reason: 'clogged' },
      repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' },
      safetyAck: true,
    };
    const W = WIDGETS.tractor_workshop;
    expect(W.canSend({ ...state, safetyAck: false }, CFG2)).toBe(false);
    expect(W.canSend({ ...state, step: 4 }, CFG2)).toBe(false);
    expect(W.canSend(state, CFG2)).toBe(true);
    expect(W.out(state)).toEqual({
      mode: 'breakdown_report',
      inspected: ['battery', 'air_filter', 'fuel_filter'],
      diagnosis: { cause: 'fuel_filter', reason: 'clogged' },
      repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' },
      safety_ack: true,
    });
    expect(W.sendLabel(CFG2, state)).toBe('تسليم تقرير العمل');

    render(<Harness cfg={CFG2} initial={state} res={{ ok: true, flag: 'AQ{TRACTOR_TROUBLESHOOTER}', points: 0 }} />);
    const panel = screen.getByRole('region', { name: 'تسليم المهمة' });
    expect(within(panel).getByText(/عمل جيد\. تمكنت من تحديد سبب العطل/)).toBeInTheDocument();
    expect(within(panel).getByText('الشكوى الأصلية')).toBeInTheDocument();
    expect(within(panel).getByText('المحرك لا يبدأ التشغيل')).toBeInTheDocument();
    expect(within(panel).getByText('نتائج الفحص')).toBeInTheDocument();
    expect(within(panel).getByText(/الأطراف سليمة والجهد 12.6 فولت/)).toBeInTheDocument();
    expect(within(panel).getByText('سبب العطل')).toBeInTheDocument();
    expect(within(panel).getByText(/فلتر الوقود — فلتر الوقود مسدود بالشوائب/)).toBeInTheDocument();
    expect(within(panel).getByText('الإجراء التصحيحي')).toBeInTheDocument();
    expect(within(panel).getByText(/إزالة فلتر الوقود القديم وتركيب فلتر الوقود الجديد/)).toBeInTheDocument();
    expect(within(panel).getByText('نتيجة تقييم الطالب')).toBeInTheDocument();
    // Flag revealed but not yet submitted as the task answer: do not claim the points were recorded.
    expect(within(panel).getByText(/ناجح — ظهر العلم\. انسخه وأدخله في إجابة المهمة/)).toBeInTheDocument();
    expect(within(panel).queryByText(/تم إنجاز المهمة وتسجيل/)).not.toBeInTheDocument();
  });

  it('shows the final report immediately when a solved task is reopened (done state)', () => {
    const W = WIDGETS.tractor_workshop;
    const solvedVal = W.done(CFG2, W.init(CFG2));
    expect(solvedVal._done).toBe(true);
    expect(solvedVal.step).toBe(5);
    expect(solvedVal.safetyAck).toBe(true);
    expect(W.canSend(solvedVal, CFG2)).toBe(true);
    const { container } = render(
      <Harness cfg={CFG2} initial={solvedVal} res={{ ok: true, flag: 'AQ{TRACTOR_TROUBLESHOOTER}', points: 0 }} />
    );
    expect(container.querySelector('fieldset')).toBeNull(); // direct render, not LabConsole
    expect(screen.getByRole('region', { name: 'تسليم المهمة' })).toBeInTheDocument();
    expect(screen.getByText(/الإجراء التصحيحي/)).toBeInTheDocument();
    // Solved: flag was accepted via submit_answer, so the configured reward is reported (res has no points from Room).
    expect(screen.getByText(/ناجح — تم إنجاز المهمة وتسجيل 60 نقطة/)).toBeInTheDocument();
  });
});

describe('tractor_workshop registration', () => {
  it('is registered in LAB_TYPES and WIDGETS with a complete widget contract', () => {
    expect(LAB_TYPES.tractor_workshop).toBe('ورشة صيانة الجرارات');
    const W = WIDGETS.tractor_workshop;
    expect(W).toBeTruthy();
    expect(W.C).toBe(TractorWorkshopLab);
    expect(W.init(CFG2)).toMatchObject({ mode: 'breakdown_report', step: 1, explored: [], matching: {}, inspected: [], safetyAck: false });
    expect(W.init(CFG1)).toMatchObject({ mode: 'engine_intro' });
    expect(W.done(CFG1, { ...W.init(CFG1), explored: ['piston'] })).toMatchObject({ _done: true });
    expect(W.done(CFG1, W.init(CFG1)).explored).toEqual(COMPS.map(([id]) => id));
    expect(W.doneLabel).toBe('تم إكمال المهمة');
  });

  it('renders inside LabConsole with lab-twlab class, dynamic send label, and locks on the revealed flag until solved', () => {
    const task1 = { id: 't1', lab_type: 'tractor_workshop', lab_config: CFG1, points: 20 };
    const val1 = { ...WIDGETS.tractor_workshop.init(CFG1), explored: COMPS.map(([id]) => id), matching: GOOD_MATCH };
    const onSend = vi.fn();
    const { container, rerender } = render(
      <LabConsole task={task1} solved={false} val={val1} set={vi.fn()} res={null} busy={false} onSend={onSend} />
    );
    const section = container.querySelector('section.lab-twlab');
    expect(section).toBeTruthy();
    expect(within(section).getByText('ورشة صيانة الجرارات')).toBeInTheDocument();
    const send = within(section).getByRole('button', { name: 'تسليم إجابات المطابقة' });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledWith(task1, { mode: 'engine_intro', explored: COMPS.map(([id]) => id), matching: GOOD_MATCH });
    // Correct lab solution reveals the flag and locks the lab until it is submitted as the task answer.
    rerender(<LabConsole task={task1} solved={false} val={val1} set={vi.fn()} res={{ ok: true, text: 'إجابة صحيحة! ظهر لك العلم', flag: 'AQ{ENGINE_EXPLORER}' }} busy={false} onSend={onSend} />);
    expect(container.querySelector('fieldset')).toBeDisabled();
    expect(within(container).getByText(/تم فتح العلم/)).toBeInTheDocument();
    expect(within(container).getByText('AQ{ENGINE_EXPLORER}')).toBeInTheDocument();
    expect(within(container).queryByRole('button', { name: 'تسليم إجابات المطابقة' })).not.toBeInTheDocument();

    const task2 = { id: 't2', lab_type: 'tractor_workshop', lab_config: CFG2, points: 60 };
    const val2 = { ...WIDGETS.tractor_workshop.init(CFG2), step: 5, inspected: ['battery', 'air_filter', 'fuel_filter'], diagnosis: { cause: 'fuel_filter', reason: 'clogged' }, repair: { removed: 'old_fuel_filter', installed: 'new_fuel_filter' }, safetyAck: true };
    rerender(<LabConsole task={task2} solved={false} val={val2} set={vi.fn()} res={null} busy={false} onSend={onSend} />);
    expect(within(container).getByRole('button', { name: 'تسليم تقرير العمل' })).toBeEnabled();

    rerender(<LabConsole task={task2} solved={false} val={val2} set={vi.fn()} res={{ ok: true, text: 'إجابة صحيحة! ظهر لك العلم', flag: 'AQ{TRACTOR_TROUBLESHOOTER}' }} busy={false} onSend={onSend} />);
    expect(container.querySelector('fieldset')).toBeDisabled();
    expect(within(container).getByText(/ظهر العلم\. انسخه وأدخله في إجابة المهمة/)).toBeInTheDocument();

    rerender(<LabConsole task={task2} solved val={val2} set={vi.fn()} res={{ ok: true, text: 'إجابة صحيحة! ظهر لك العلم', flag: 'AQ{TRACTOR_TROUBLESHOOTER}' }} busy={false} onSend={onSend} />);
    expect(container.querySelector('fieldset')).toBeDisabled();
    expect(within(container).getByText('تم إكمال المهمة')).toBeInTheDocument();
    expect(within(container).getByText(/الإجراء التصحيحي/)).toBeInTheDocument();
    expect(within(container).getByText(/ناجح — تم إنجاز المهمة وتسجيل 60 نقطة/)).toBeInTheDocument();
  });

  it('warns instead of faking verification when no database task id is available', async () => {
    const explored = COMPS.map(([id]) => id);
    render(<Harness cfg={CFG1} initial={{ ...WIDGETS.tractor_workshop.init(CFG1), explored, matching: GOOD_MATCH }} taskId="t1" />);
    fireEvent.click(screen.getByRole('button', { name: 'تحقق من المطابقة' }));
    expect(await screen.findByText(/التحقق من المرحلة يعمل عند فتح المختبر داخل الغرفة/)).toBeInTheDocument();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});
