import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc } }));
import Privacy from '../../src/pages/Privacy.jsx';

describe('Privacy page image credits', () => {
  beforeEach(() => { rpc.mockResolvedValue({ data: [], error: null }); });
  it('does not credit the removed factory hero image (USAID in Africa)', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    expect(container.querySelector('h2')).toBeTruthy();
    expect(text).not.toContain('USAID in Africa');
    expect(text).not.toContain('محطة معالجة المانجو');
    expect(text).not.toContain('مصدر الصورة');
  });

  it('keeps credits for the remaining factory photos on the privacy page', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    for (const name of ['IPPA photographer', 'Yahuzaishat', 'Thomas Fehring', 'Ctechmarketing', 'Li7618u', 'Nikitha Jotheswari']) {
      expect(text).toContain(name);
    }
    expect(text).toContain('مصادر الصور');
  });

  it('lists the irrigation/water room photo sources on the privacy page', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    for (const name of [
      'MIR ABU KALAM', 'KishanMalaviyaatCHETAK ELECTRICALS', 'Mar11', 'Le plombier du désert', 'Acroterion',
    ]) expect(text).toContain(name);
    expect(text).toContain('هندسة نظم المياه والري');
    expect(text).toContain('public/labs/CREDITS.md');
    expect(text).not.toContain('Vraj Acharya');
  });

  it('lists the tractor workshop photo sources and credits page on the privacy page', () => {
    const { container } = render(<Privacy />);
    const text = container.textContent;
    for (const name of [
      'Garett Mizunaka', 'Dana60Cummins', 'Panoha', 'Ilya Plekhanov', 'Dvortygirl', 'Ivan Radic',
      'Zafar24', 'Kat1100', 'Diego Torres Silvestre', 'Johann H. Addicks',
    ]) expect(text).toContain(name);
    expect(text).toContain('أول يوم في ورشة صيانة الجرارات');
    expect(text).toContain('public/labs/CREDITS.md');
    const link = container.querySelector('a[href="/labs/tractor-workshop-credits.html"]');
    expect(link).toBeTruthy();
  });

  it('adds credits found in room content automatically, without repeating the known ones', async () => {
    rpc.mockResolvedValue({ data: [
      { src: '/labs/x.jpg', label: 'جرار حديث', credit: 'Jane Doe، رخصة CC BY 4.0، ويكيميديا كومنز' },
      { src: '/labs/y.jpg', label: 'طلمبة', credit: 'Mar11، CC BY-SA 4.0، ويكيميديا كومنز' },
    ], error: null });
    const { container } = render(<Privacy />);
    expect(await screen.findByText('Jane Doe')).toBeTruthy();
    expect(container.textContent).toContain('جرار حديث');
    expect(container.textContent.match(/Mar11/g)).toHaveLength(1);
  });
});
