import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FactoryTourLab from '../../src/components/labs/FactoryTourLab.jsx';
import { WIDGETS } from '../../src/components/labs/widgets.jsx';

const CFG = {
  flag: true,
  intro: 'جولة تجريبية',
  stations: [
    { id: 'washing', name: 'منطقة الغسيل والتنظيف', en: 'Washing & Cleaning', image_url: '/labs/factory-washing.jpg', short: 'غسل الثمار', info: 'شرح الغسيل' },
    { id: 'peeling', name: 'منطقة التقشير ونزع النواة', en: 'Peeling & Pitting', image_url: '/labs/factory-peeling.jpg', short: 'تقشير الثمار', info: 'شرح التقشير' },
    { id: 'extraction', name: 'منطقة استخلاص اللب', en: 'Pulp Extraction', image_url: '/labs/factory-extraction.jpg', short: 'عصر اللب', info: 'شرح الاستخلاص' },
    { id: 'thermal', name: 'منطقة المعالجة الحرارية', en: 'Thermal Processing', image_url: '/labs/factory-thermal.jpg', short: 'بسترة العصير', info: 'شرح البسترة' },
    { id: 'packaging', name: 'منطقة التعبئة والتغليف', en: 'Filling & Packaging', image_url: '/labs/factory-packaging.png', fit: 'contain', short: 'تعبئة العبوات', info: 'شرح التعبئة' },
  ],
  faults: [
    { id: 'f1', text: 'عطل في الغسيل' },
    { id: 'f2', text: 'عطل في الحرارة' },
  ],
};

function Harness({ initial, locked = false }) {
  const [val, setVal] = useState(initial || WIDGETS.factory.init());
  const shown = locked ? WIDGETS.factory.done(CFG, val) : val;
  return (
    <>
      <FactoryTourLab cfg={CFG} val={shown} set={setVal} />
      <pre data-testid="out">{JSON.stringify(WIDGETS.factory.out(val))}</pre>
    </>
  );
}

const out = () => JSON.parse(screen.getByTestId('out').textContent);
const mapNodes = (container) => [...container.querySelectorAll('.fac-node')];

describe('FactoryTourLab — juice factory tour lab', () => {
  it('starts with the explore map, five stations and zero progress', () => {
    const { container } = render(<Harness />);
    expect(mapNodes(container)).toHaveLength(5);
    expect(container.querySelectorAll('.fac-item')).toHaveLength(5);
    expect(container.querySelector('.fac-prog-top')).toHaveTextContent('0/5');
    expect(screen.getByText(/اختر محطة من خريطة المصنع/)).toBeInTheDocument();
    expect(out()).toEqual({ visited: [], mini: {}, order: [], faults: {} });
  });

  it('explore mode shows the real equipment photo, names, function and mini challenge', () => {
    const { container } = render(<Harness />);
    fireEvent.click(mapNodes(container)[2]);
    expect(out().visited).toEqual(['extraction']);
    expect(screen.getByAltText(/منطقة استخلاص اللب/)).toHaveAttribute('src', '/labs/factory-extraction.jpg');
    expect(container.querySelector('.fac-name')).toHaveTextContent('Pulp Extraction');
    expect(screen.getByText('شرح الاستخلاص')).toBeInTheDocument();
    expect(container.querySelector('.fac-prog-top')).toHaveTextContent('1/5');

    // Wrong function is rejected and flagged; choosing the right one masters the station.
    fireEvent.click(screen.getByRole('radio', { name: 'غسل الثمار' }));
    expect(out().mini.extraction).toBe('washing');
    expect(screen.getByRole('alert')).toHaveTextContent('هذه الوظيفة تخص محطة أخرى');
    fireEvent.click(screen.getByRole('radio', { name: 'عصر اللب' }));
    expect(out().mini.extraction).toBe('extraction');
    expect(screen.getByText(/إجابة صحيحة/)).toBeInTheDocument();
    expect(container.querySelector('.fac-node.on .fac-tick')).toBeTruthy();
    expect(container.querySelector('.fac-tab')).toHaveTextContent('1/5');
  });

  it('trace mode orders the five stages and lets the learner remove a step', () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('tab', { name: /تتبّع/ }));
    for (const name of ['منطقة الغسيل والتنظيف', 'منطقة التقشير ونزع النواة', 'منطقة استخلاص اللب', 'منطقة المعالجة الحرارية', 'منطقة التعبئة والتغليف']) {
      fireEvent.click(screen.getByRole('button', { name }));
    }
    expect(out().order).toEqual(['washing', 'peeling', 'extraction', 'thermal', 'packaging']);
    expect(screen.getByRole('tab', { name: /تتبّع/ })).toHaveTextContent('5/5');
    expect(screen.getByText(/أكملت ترتيب المحطات الخمس/)).toBeInTheDocument();
    expect(container.querySelectorAll('.fac-slot.filled')).toHaveLength(5);

    fireEvent.click(container.querySelectorAll('.fac-slot-btn')[0]);
    expect(out().order).toEqual(['peeling', 'extraction', 'thermal', 'packaging']);
    expect(container.querySelectorAll('.fac-slot.filled')).toHaveLength(4);
  });

  it('quiz mode records a chosen station for each fault scenario', () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('tab', { name: /اختبر نفسك/ }));
    const groups = container.querySelectorAll('.fac-fault');
    expect(groups).toHaveLength(2);
    fireEvent.click(groups[0].querySelector('input[value="washing"]'));
    fireEvent.click(groups[1].querySelector('input[value="thermal"]'));
    expect(out().faults).toEqual({ f1: 'washing', f2: 'thermal' });
    expect(screen.getByRole('tab', { name: /اختبر نفسك/ })).toHaveTextContent('2/2');
  });

  it('reports missing work until all modes are complete and supports the solved state', () => {
    const { container } = render(<Harness />);
    const ready = container.querySelector('.fac-ready');
    expect(ready).toHaveTextContent('زيارة 5 محطة');
    expect(ready).toHaveTextContent('ترتيب 5 محطة');
    expect(ready).toHaveTextContent('تشخيص 2 عطل');
  });

  it('done() reconstructs a solved state; out() keeps the hidden key out of the response', () => {
    const solved = WIDGETS.factory.done(CFG, WIDGETS.factory.init());
    expect(solved._done).toBe(true);
    expect(solved.visited).toEqual(['washing', 'peeling', 'extraction', 'thermal', 'packaging']);
    expect(solved.mini).toEqual({ washing: 'washing', peeling: 'peeling', extraction: 'extraction', thermal: 'thermal', packaging: 'packaging' });
    expect(solved.order).toEqual(['washing', 'peeling', 'extraction', 'thermal', 'packaging']);
    const response = WIDGETS.factory.out(solved);
    expect(Object.keys(response).sort()).toEqual(['faults', 'mini', 'order', 'visited']);
    expect(JSON.stringify(response)).not.toContain('step');
    const { container } = render(<Harness locked />);
    expect(screen.getByText(/أتممت جولة المصنع كاملة/)).toBeInTheDocument();
    expect(container.querySelector('.fac-item.seen')).toHaveTextContent('أتقنت المحطة');
    expect(container.querySelectorAll('.fac-node.seen')).toHaveLength(5);
  });
});
