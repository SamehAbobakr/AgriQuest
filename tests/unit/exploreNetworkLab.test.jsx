import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExploreNetworkLab from '../../src/components/labs/ExploreNetworkLab';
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
  challenges: [
    { id: 'devices', title: 'تعرّف على مكونات الشبكة', short: 'مكونات الشبكة', points: 25, intro: 'مقدمة المكونات' },
    { id: 'ip', title: 'عناوين IP', short: 'عناوين IP', points: 25, intro: 'مقدمة العناوين' },
    { id: 'route', title: 'رحلة البيانات', short: 'رحلة البيانات', points: 30, intro: 'مقدمة الرحلة' },
    { id: 'problem', title: 'اكتشف المشكلة', short: 'اكتشف المشكلة', points: 20, intro: 'مقدمة المشكلة' },
  ],
  devices: [
    { id: 'computer', name: 'الكمبيوتر', en: 'Computer', art: 'computer' },
    { id: 'router', name: 'الراوتر', en: 'Router', art: 'router' },
    { id: 'switch', name: 'السويتش', en: 'Switch', art: 'switch' },
    { id: 'printer', name: 'الطابعة الشبكية', en: 'Network Printer', art: 'printer' },
  ],
  device_slots: [
    { id: 'slot1', art: 'router', alt: 'جهاز صغير بهوائيان' },
    { id: 'slot2', art: 'computer', alt: 'جهاز كمبيوتر' },
    { id: 'slot3', art: 'switch', alt: 'جهاز بمنافذ متعددة' },
    { id: 'slot4', art: 'printer', alt: 'طابعة مكتبية' },
  ],
  device_functions: [
    { id: 'fn_computer', text: 'يشغل البرامج ويرسل البيانات' },
    { id: 'fn_router', text: 'يربط الشبكة بالإنترنت' },
    { id: 'fn_switch', text: 'يربط أجهزة الشبكة المحلية' },
    { id: 'fn_printer', text: 'يطبع المستندات' },
  ],
  ip: {
    computers: [
      { id: 'a', name: 'الكمبيوتر A', ip: '192.168.1.10' },
      { id: 'b', name: 'الكمبيوتر B', ip: '192.168.1.11' },
      { id: 'c', name: 'الكمبيوتر C', ip: '192.168.1.12' },
    ],
    questions: [
      {
        id: 'b_ip',
        prompt: 'ما عنوان IP الخاص بالكمبيوتر B؟',
        options: [
          { id: 'ip10', text: '192.168.1.10' },
          { id: 'ip11', text: '192.168.1.11' },
          { id: 'ip12', text: '192.168.1.12' },
        ],
      },
      {
        id: 'c_device',
        prompt: 'أي جهاز يحمل العنوان 192.168.1.12؟',
        options: [
          { id: 'a', text: 'الكمبيوتر A' },
          { id: 'b', text: 'الكمبيوتر B' },
          { id: 'c', text: 'الكمبيوتر C' },
        ],
      },
    ],
  },
  route: {
    steps: [
      { id: 'receive', text: 'استقبال البيانات وإعادة تجميع الملف' },
      { id: 'send', text: 'إرسال البيانات عبر الشبكة مقسّمة إلى حزم' },
      { id: 'file', text: 'اختيار الملف المراد إرساله' },
    ],
    packets_question: {
      id: 'packets',
      prompt: 'كيف تنتقل البيانات الكبيرة عبر الشبكة؟',
      options: [
        { id: 'whole', text: 'تُرسل دفعة واحدة كما هي' },
        { id: 'parts', text: 'تُقسَّم إلى أجزاء صغيرة تسمى الحزم (Packets)' },
        { id: 'images', text: 'تتحول إلى صور' },
      ],
    },
  },
  problem: {
    scenario: 'الكمبيوتر لا يستطيع الوصول إلى الطابعة الشبكية. ما أول شيء يجب أن تتحقق منه؟',
    options: [
      { id: 'connection', text: 'اتصال الجهاز بالشبكة' },
      { id: 'ink', text: 'مستوى الحبر في الطابعة' },
      { id: 'disk', text: 'المساحة الفارغة على القرص' },
    ],
  },
  final_questions: [
    { id: 'f1', prompt: 'ما الجهاز الذي يربط الأجهزة داخل الشبكة المحلية؟', options: [{ id: 'switch', text: 'السويتش' }, { id: 'printer', text: 'الطابعة' }] },
    { id: 'f2', prompt: 'ماذا يسمى العنوان الذي يحدد هوية الجهاز؟', options: [{ id: 'ip', text: 'عنوان IP' }, { id: 'filename', text: 'اسم الملف' }] },
    { id: 'f3', prompt: 'ماذا نسمي الأجزاء الصغيرة للبيانات؟', options: [{ id: 'packets', text: 'الحزم (Packets)' }, { id: 'folders', text: 'المجلدات' }] },
    { id: 'f4', prompt: 'ما وظيفة الراوتر؟', options: [{ id: 'routing', text: 'ربط الشبكات وتوجيه البيانات' }, { id: 'storage', text: 'تخزين الملفات فقط' }] },
  ],
};

const FULL = {
  devices: {
    slots: { slot1: 'router', slot2: 'computer', slot3: 'switch', slot4: 'printer' },
    functions: { computer: 'fn_computer', router: 'fn_router', switch: 'fn_switch', printer: 'fn_printer' },
  },
  ip: { b_ip: 'ip11', c_device: 'c' },
  route: { order: ['file', 'send', 'receive'], packets: 'parts' },
  problem: { first_check: 'connection' },
  final: { f1: 'switch', f2: 'ip', f3: 'packets', f4: 'routing' },
};

describe('ExploreNetworkLab', () => {
  it('places device names by click-to-select then clicking a slot, and removes on second click', () => {
    const set = vi.fn();
    const val = WIDGETS.explore_network.init(CFG);
    render(<ExploreNetworkLab cfg={CFG} val={val} set={set} />);
    fireEvent.click(screen.getByRole('button', { name: /الراوتر/ }));
    fireEvent.click(screen.getByRole('button', { name: 'ضع اسم الجهاز على الصورة 1' }));
    expect(set).toHaveBeenCalledWith({
      ...val,
      devices: { slots: { slot1: 'router' }, functions: {} },
    });
  });

  it('removes a placed device from its slot and matches devices to functions', () => {
    const set = vi.fn();
    const val = { ...WIDGETS.explore_network.init(CFG), devices: { slots: { slot1: 'router' }, functions: {} } };
    render(<ExploreNetworkLab cfg={CFG} val={val} set={set} />);
    fireEvent.click(screen.getByRole('button', { name: /إزالة الراوتر من الصورة 1/ }));
    expect(set).toHaveBeenCalledWith({ ...val, devices: { slots: {}, functions: {} } });

    fireEvent.change(screen.getByLabelText('وظيفة الكمبيوتر'), { target: { value: 'fn_computer' } });
    expect(set).toHaveBeenCalledWith({
      ...val,
      devices: { slots: { slot1: 'router' }, functions: { computer: 'fn_computer' } },
    });
  });

  it('supports drag and drop of a device chip onto a slot', () => {
    const set = vi.fn();
    const val = WIDGETS.explore_network.init(CFG);
    render(<ExploreNetworkLab cfg={CFG} val={val} set={set} />);
    const chip = screen.getByRole('button', { name: /الطابعة الشبكية/ });
    const target = screen.getByRole('button', { name: 'ضع اسم الجهاز على الصورة 4' });
    const store = {};
    const dataTransfer = {
      setData: (k, v) => { store[k] = v; },
      getData: (k) => store[k] || '',
      effectAllowed: '',
    };
    fireEvent.dragStart(chip, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(set).toHaveBeenCalledWith({
      ...val,
      devices: { slots: { slot4: 'printer' }, functions: {} },
    });
  });

  it('answers IP questions and problem question', () => {
    const set = vi.fn();
    const val = WIDGETS.explore_network.init(CFG);
    const { rerender } = render(<ExploreNetworkLab cfg={CFG} val={val} set={set} />);

    fireEvent.click(screen.getByRole('tab', { name: /عناوين IP/ }));
    fireEvent.click(screen.getByLabelText('192.168.1.11'));
    expect(set).toHaveBeenCalledWith({ ...val, ip: { b_ip: 'ip11' } });

    rerender(<ExploreNetworkLab cfg={CFG} val={{ ...val, ip: { b_ip: 'ip11' } }} set={set} />);
    fireEvent.click(screen.getByLabelText('الكمبيوتر C'));
    expect(set).toHaveBeenCalledWith({ ...val, ip: { b_ip: 'ip11', c_device: 'c' } });

    fireEvent.click(screen.getByRole('tab', { name: /اكتشف المشكلة/ }));
    fireEvent.click(screen.getByLabelText('اتصال الجهاز بالشبكة'));
    expect(set).toHaveBeenCalledWith({ ...val, ip: { b_ip: 'ip11' }, problem: { first_check: 'connection' } });
  });

  it('reorders route steps with up/down buttons and answers packets question', () => {
    const set = vi.fn();
    const val = WIDGETS.explore_network.init(CFG);
    render(<ExploreNetworkLab cfg={CFG} val={val} set={set} />);
    fireEvent.click(screen.getByRole('tab', { name: /رحلة البيانات/ }));
    fireEvent.click(screen.getByRole('button', { name: /تحريك اختيار الملف المراد إرساله للأعلى/ }));
    expect(set).toHaveBeenCalledWith({
      ...val,
      route: { order: ['receive', 'file', 'send'], packets: '' },
    });

    fireEvent.click(screen.getByLabelText('تُقسَّم إلى أجزاء صغيرة تسمى الحزم (Packets)'));
    expect(set).toHaveBeenCalledWith({
      ...val,
      route: { order: ['receive', 'send', 'file'], packets: 'parts' },
    });
  });

  it('verifies a challenge independently via submit_lab with check_stage and shows pinpoint feedback', async () => {
    supabase.rpc.mockResolvedValue({
      data: {
        stage: 'devices',
        stage_ok: false,
        items: {
          slot1: { ok: false, reason: 'wrong' },
          slot2: { ok: true, reason: 'ok' },
          slot3: { ok: true, reason: 'ok' },
          slot4: { ok: true, reason: 'ok' },
          computer: { ok: true, reason: 'ok' },
          router: { ok: true, reason: 'ok' },
          switch: { ok: true, reason: 'ok' },
          printer: { ok: true, reason: 'ok' },
        },
      },
      error: null,
    });
    render(<ExploreNetworkLab cfg={CFG} val={FULL} set={vi.fn()} taskId="task-uuid-1" />);
    fireEvent.click(screen.getByRole('button', { name: /تحقق من هذا التحدي/ }));

    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'devices', devices: FULL.devices },
      });
    });
    expect(await screen.findByText(/ليست الإجابة صحيحة بعد في: صورة 1/)).toBeInTheDocument();
    expect(screen.getByText('الاسم غير مطابق لهذه الصورة')).toBeInTheDocument();
  });

  it('verifies the route challenge with order and packets', async () => {
    supabase.rpc.mockResolvedValue({
      data: {
        stage: 'route',
        stage_ok: true,
        items: { order: { ok: true, reason: 'ok' }, packets: { ok: true, reason: 'ok' } },
      },
      error: null,
    });
    render(<ExploreNetworkLab cfg={CFG} val={FULL} set={vi.fn()} taskId="task-uuid-1" />);
    fireEvent.click(screen.getByRole('tab', { name: /رحلة البيانات/ }));
    fireEvent.click(screen.getByRole('button', { name: /تحقق من هذا التحدي/ }));
    await waitFor(() => {
      expect(supabase.rpc).toHaveBeenCalledWith('submit_lab', {
        p_task: 'task-uuid-1',
        p_response: { check_stage: 'route', route: FULL.route },
      });
    });
    expect(await screen.findByText(/جميع عناصر تحدّي «رحلة البيانات» صحيحة/)).toBeInTheDocument();
  });

  it('gates final submission until all challenges and final questions are answered', () => {
    const init = WIDGETS.explore_network.init(CFG);
    expect(WIDGETS.explore_network.canSend(init)).toBe(false);
    expect(WIDGETS.explore_network.canSend({ ...FULL, final: { f1: 'switch', f2: 'ip', f3: 'packets' } })).toBe(false);
    expect(WIDGETS.explore_network.canSend(FULL)).toBe(true);
    expect(WIDGETS.explore_network.out(FULL)).toEqual(FULL);
    expect(WIDGETS.explore_network.sendLabel).toBe('التحقق النهائي وإصدار العلم');
  });

  it('renders final verification summary chips and marks failing items across stages', async () => {
    const res = {
      ok: false,
      details: {
        all_ok: false,
        stage_ok: { devices: true, ip: false, route: true, problem: true, final: true },
        devices: Object.fromEntries(['slot1', 'slot2', 'slot3', 'slot4', 'computer', 'router', 'switch', 'printer'].map((k) => [k, { ok: true, reason: 'ok' }])),
        ip: { b_ip: { ok: false, reason: 'wrong' }, c_device: { ok: true, reason: 'ok' } },
        route: { order: { ok: true, reason: 'ok' }, packets: { ok: true, reason: 'ok' } },
        problem: { first_check: { ok: true, reason: 'ok' } },
        final: { f1: { ok: true, reason: 'ok' }, f2: { ok: true, reason: 'ok' }, f3: { ok: true, reason: 'ok' }, f4: { ok: true, reason: 'ok' } },
      },
    };
    render(<ExploreNetworkLab cfg={CFG} val={FULL} set={vi.fn()} taskId="task-uuid-1" res={res} />);
    expect(screen.getByText(/نتيجة التحقق النهائي/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /عناوين IP: 1 خطأ/ }));
    expect(await screen.findByText(/يوجد خطأ في تحدي «عناوين IP» عند: عنوان الكمبيوتر B/)).toBeInTheDocument();
    expect(screen.getByLabelText('إجابة غير صحيحة')).toBeInTheDocument();
  });

  it('answers final questions and displays the 4 MCQs', () => {
    const set = vi.fn();
    render(<ExploreNetworkLab cfg={CFG} val={FULL} set={set} taskId="task-uuid-1" />);
    fireEvent.click(screen.getByRole('tab', { name: /الاختبار النهائي/ }));
    expect(screen.getByText(/ما الجهاز الذي يربط الأجهزة داخل الشبكة المحلية/)).toBeInTheDocument();
    expect(screen.getByText(/ما وظيفة الراوتر/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('تخزين الملفات فقط'));
    expect(set).toHaveBeenCalledWith({ ...FULL, final: { ...FULL.final, f4: 'storage' } });
  });
});
