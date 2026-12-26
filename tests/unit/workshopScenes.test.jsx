import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { WIDGETS } from '../../src/components/labs/widgets';

const cfg = { theme: 'workshop', image_url: '/labs/workshop-inspection.webp',
  prompts: [{ id: 'raised', text: 'الذراع' }, { id: 'eyes', text: 'النظارات' }] };
describe('workshop inspection scenes', () => {
  it('records a point and a separate scenario decision for each photo', () => {
    const set = vi.fn();
    const next = { theme: 'workshop-inspection-v2', prompts: [{ id: 'wheel', title: 'عجلة', text: 'حدد العجلة',
      image_url: '/labs/workshop-tractor-wheel.webp', alt: 'عجلة جرار', options: [{ id: 'a', text: 'أبلغ المشرف' }] }] };
    render(<WIDGETS.hotspots.C cfg={next} val={{ decisions: { wire: 'b' } }} set={set} />);
    const photo = screen.getByRole('button', { name: /الموقف 1/ });
    photo.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
    fireEvent.click(photo, { clientX: 130, clientY: 55 });
    expect(set).toHaveBeenLastCalledWith({ wheel: { x: 65, y: 55 }, decisions: { wire: 'b' } });
    fireEvent.click(screen.getByLabelText('أبلغ المشرف'));
    expect(set).toHaveBeenLastCalledWith({ decisions: { wire: 'b', wheel: 'a' } });
  });
  it('maps a selected scene point into the shared image coordinates', () => {
    const set = vi.fn();
    render(<WIDGETS.hotspots.C cfg={cfg} val={{}} set={set} />);
    fireEvent.click(screen.getByLabelText('النظارات'));
    const scene = screen.getByRole('application', { name: /الصورة 4/ });
    scene.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
    fireEvent.click(scene, { clientX: 120, clientY: 60 });
    expect(set).toHaveBeenCalledWith({ eyes: { x: 70, y: 65 } });
  });
  it('supports keyboard positioning', () => {
    const set = vi.fn();
    render(<WIDGETS.hotspots.C cfg={cfg} val={{}} set={set} />);
    fireEvent.keyDown(screen.getByRole('application', { name: /الصورة 2/ }), { key: 'Enter' });
    expect(set).toHaveBeenCalledWith({ raised: { x: 75, y: 25 } });
  });
});
