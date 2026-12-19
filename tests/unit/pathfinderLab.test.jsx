import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PathFinderLab, { scoreAnswers } from '../../src/components/labs/PathFinderLab.jsx';
import { WIDGETS } from '../../src/components/labs/widgets.jsx';

// The real shipped content: lab_config is read straight from migration 058 so the test tracks what gets deployed.
const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/058_discover_path_missions.sql'), 'utf8');
const parts = sql.split('$cfg$');
if (parts.length !== 3) throw new Error('058 must contain exactly one $cfg$ ... $cfg$ block');
const CFG = JSON.parse(parts[1]);
const W = WIDGETS.pathfinder;
const IDS = ['structures', 'power', 'processing', 'irrigation'];

// The option that gives 3 points to `dept` in question `qi` (every question has exactly one per department).
const best = (dept, qi) => CFG.questions[qi].options.findIndex((o) => o.scores[dept] === 3);

function Harness({ locked = false }) {
  const [val, setVal] = useState(W.init(CFG));
  const shown = locked ? W.done(CFG, val) : val;
  return (
    <>
      <PathFinderLab cfg={CFG} val={shown} set={setVal} />
      <pre data-testid="out">{JSON.stringify(W.out(val))}</pre>
      <pre data-testid="can">{String(W.canSend(val))}</pre>
    </>
  );
}
const answers = () => JSON.parse(screen.getByTestId('out').textContent).answers;
const canSend = () => screen.getByTestId('can').textContent === 'true';
const next = () => fireEvent.click(screen.getByRole('button', { name: /^(التالي|عرض النتيجة)/ }));

// Answers every scenario with the option that favours `dept` and lands on the results screen.
function finishFor(dept) {
  fireEvent.click(screen.getByRole('button', { name: /ابدأ الاختبار|أعد الاختبار/ }));
  for (let qi = 0; qi < CFG.questions.length; qi++) {
    fireEvent.click(screen.getAllByRole('radio')[best(dept, qi)]);
    next();
  }
}

describe('scoreAnswers — same maths as the original lab', () => {
  it('ships 4 departments in a fixed order and 8 balanced scenarios', () => {
    expect(CFG.departments.map((d) => d.id)).toEqual(IDS);
    expect(CFG.questions).toHaveLength(8);
    for (const id of IDS) expect(CFG.questions.every((_, qi) => best(id, qi) >= 0)).toBe(true);
  });

  it('gives 100% to the department whose option is picked in every scenario, and ranks it first', () => {
    for (const id of IDS) {
      const ranked = scoreAnswers(CFG, CFG.questions.map((_, qi) => best(id, qi)));
      expect(ranked[0].id).toBe(id);
      expect(ranked[0].percent).toBe(100);
      expect(ranked.every((d, i) => i === 0 || d.percent <= ranked[i - 1].percent)).toBe(true);
      expect(ranked.every((d) => d.percent >= 0 && d.percent <= 100)).toBe(true);
    }
  });

  it('with no answers every department is 0% and the configured order is kept', () => {
    const ranked = scoreAnswers(CFG, Array(8).fill(null));
    expect(ranked.map((d) => d.id)).toEqual(IDS);
    expect(ranked.every((d) => d.percent === 0)).toBe(true);
  });

  it('ignores out-of-range or non-integer picks instead of crashing', () => {
    const ranked = scoreAnswers(CFG, [9, -1, 1.5, 'x', undefined, null, 0, 0]);
    expect(ranked).toHaveLength(4);
    expect(ranked.every((d) => Number.isFinite(d.percent))).toBe(true);
  });
});

describe('PathFinderLab — welcome → 8 scenarios → results', () => {
  it('opens on the welcome screen with the four departments and nothing to send yet', () => {
    const { container } = render(<Harness />);
    expect(screen.getByText('أي قسم في الهندسة الزراعية يناسبك أكثر؟')).toBeInTheDocument();
    expect(container.querySelectorAll('.pf-depts li')).toHaveLength(4);
    expect(screen.getByText('هندسة نظم المياه والري')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ابدأ الاختبار/ })).toBeInTheDocument();
    expect(screen.queryByText(/XP/)).toBeNull(); // no fake in-lab XP; real XP comes from the task
    expect(canSend()).toBe(false);
  });

  it('walks the scenarios: next needs an answer, back keeps it, the last button shows the result', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /ابدأ الاختبار/ }));
    expect(screen.getByText('موقف عملي 1 من 8')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByRole('button', { name: /^التالي/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /السابق/ })).toBeDisabled();

    fireEvent.click(screen.getAllByRole('radio')[2]);
    expect(screen.getAllByRole('radio')[2]).toHaveAttribute('aria-checked', 'true');
    expect(answers()[0]).toBe(2);
    next();
    expect(screen.getByText('موقف عملي 2 من 8')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'تقدمك في الاختبار' })).toHaveAttribute('aria-valuenow', '2');

    fireEvent.click(screen.getByRole('button', { name: /السابق/ }));
    expect(screen.getByText('موقف عملي 1 من 8')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[2]).toHaveAttribute('aria-checked', 'true');

    // changing the answer replaces it
    fireEvent.click(screen.getAllByRole('radio')[0]);
    expect(answers()[0]).toBe(0);
    expect(canSend()).toBe(false);
  });

  it('shows the best-match card, four bars and enables sending only on the results screen', () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /ابدأ الاختبار/ }));
    for (let qi = 0; qi < 8; qi++) {
      expect(canSend()).toBe(false);
      fireEvent.click(screen.getAllByRole('radio')[best('power', qi)]);
      if (qi === 7) expect(screen.getByRole('button', { name: /^عرض النتيجة/ })).toBeEnabled();
      next();
    }
    expect(screen.getByText('التخصص الأنسب لك')).toBeInTheDocument();
    expect(container.querySelector('.pf-top-name')).toHaveTextContent('هندسة القوى والآلات');
    expect(container.querySelector('.pf-pct b')).toHaveTextContent('100%');
    const bars = screen.getAllByRole('progressbar').filter((b) => b.classList.contains('pf-track'));
    expect(bars).toHaveLength(4);
    expect(bars[0]).toHaveAttribute('aria-label', 'هندسة القوى والآلات');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '100');
    expect(container.querySelector('.pf-bar-name em')).toHaveTextContent('الأعلى');
    expect(screen.getByText(/لتسجيل المهمة اضغط/)).toBeInTheDocument();
    expect(canSend()).toBe(true);
    expect(answers()).toHaveLength(8);
    expect(answers().every(Number.isInteger)).toBe(true);
  });

  it('reviews the answers inline and can retake the test from scratch', () => {
    const { container } = render(<Harness />);
    finishFor('irrigation');
    expect(container.querySelector('.pf-top-name')).toHaveTextContent('هندسة نظم المياه والري');
    expect(container.querySelector('.pf-review')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /مراجعة إجاباتي/ }));
    const items = container.querySelectorAll('.pf-review li');
    expect(items).toHaveLength(8);
    expect(within(items[0]).getByText(CFG.questions[0].options[best('irrigation', 0)].text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /إخفاء إجاباتي/ }));
    expect(container.querySelector('.pf-review')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /إعادة الاختبار/ }));
    expect(screen.getByText('موقف عملي 1 من 8')).toBeInTheDocument();
    expect(answers()).toEqual(Array(8).fill(null));
    expect(canSend()).toBe(false);
  });

  it('after the task is done the lab stays replayable and says so', () => {
    expect(W.replayable).toBe(true);
    render(<Harness locked />);
    expect(screen.getByText(/أنجزت هذه المهمة من قبل/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /أعد الاختبار/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /أعد الاختبار/ }));
    expect(screen.getByText('موقف عملي 1 من 8')).toBeInTheDocument();
    expect(screen.queryByText(/لتسجيل المهمة اضغط/)).toBeNull();
  });

  it('has no icons at all: no svg and no emoji on the welcome, question and results screens', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    const { container } = render(<Harness />);
    expect(container.querySelectorAll('svg')).toHaveLength(0);
    expect(container.textContent).not.toMatch(emoji);
    fireEvent.click(screen.getByRole('button', { name: /ابدأ الاختبار/ }));
    expect(container.querySelectorAll('svg')).toHaveLength(0);
    expect(container.textContent).not.toMatch(emoji);
    for (let qi = 0; qi < 8; qi++) { fireEvent.click(screen.getAllByRole('radio')[qi % 4]); next(); }
    fireEvent.click(screen.getByRole('button', { name: /مراجعة إجاباتي/ }));
    expect(container.querySelectorAll('svg')).toHaveLength(0);
    expect(container.textContent).not.toMatch(emoji);
  });

  it('a broken config shows a message instead of crashing', () => {
    render(<PathFinderLab cfg={{ questions: [], departments: [] }} val={{ phase: 'welcome' }} set={() => {}} />);
    expect(screen.getByText('إعداد المختبر غير مكتمل.')).toBeInTheDocument();
  });
});
