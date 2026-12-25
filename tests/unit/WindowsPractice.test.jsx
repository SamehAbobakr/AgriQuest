import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import WindowsPractice from '../../src/components/WindowsPractice';
import { initialPractice, operate, children, PRACTICE_FLAG } from '../../src/lib/windowsPractice';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Windows practice desktop', () => {
  it('reveals the scenario flag after completion and accepts the answer locally', () => {
    let s = initialPractice();
    const run = a => { s = operate(s, a).state; };
    const find = (p, n) => children(s, p).find(x => x.name === n).id;
    for (const id of ['pc', 'docs', 'pics']) run({ type: 'visit', id });
    run({ type: 'create', parent: 'docs', name: 'Agriculture', kind: 'folder' });
    const a = find('docs', 'Agriculture');
    for (const name of ['Images', 'Documents']) run({ type: 'create', parent: a, name, kind: 'folder' });
    run({ type: 'copy', ids: ['sample'], parent: 'docs' });
    const c = find('docs', 'Field.txt');
    run({ type: 'move', ids: [c], parent: 'pics' });
    run({ type: 'rename', id: c, name: 'Survey.txt' });
    for (const [id, value] of Object.entries({ tractor:'jpg', lecture:'pdf', notes:'txt', video:'mp4' })) run({ type: 'answer', id, value });
    run({ type: 'delete', ids: ['notes'] }); run({ type: 'restore', ids: ['notes'] });
    for (const id of ['map', 'crop']) run({ type: 'move', ids: [id], parent: find(a, 'Images') });
    for (const id of ['report', 'film']) run({ type: 'move', ids: [id], parent: find(a, 'Documents') });
    run({ type: 'rename', id: 'report', name: 'Agriculture Report.docx' });
    localStorage.setItem('aq-windows-practice-v1', JSON.stringify(s));
    render(<WindowsPractice />);
    expect(screen.getByText(PRACTICE_FLAG)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('إجابة المهمة'), { target: { value: PRACTICE_FLAG } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال الإجابة' }));
    expect(JSON.parse(localStorage.getItem('aq-windows-practice-v1')).flagSubmitted).toBe(true);
  });
  it('opens folders, creates items and restores local progress on reload', () => {
    const view = render(<WindowsPractice />);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'This PC' }));
    const pc = screen.getByRole('region', { name: 'This PC' });
    fireEvent.doubleClick(within(pc).getByRole('button', { name: 'Documents' }));
    const docs = screen.getByRole('region', { name: 'Documents' });
    fireEvent.click(within(docs).getByRole('button', { name: 'مجلد' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Agriculture' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'تأكيد' }));
    expect(within(docs).getByRole('button', { name: 'Agriculture' })).toBeTruthy();
    view.unmount();
    render(<WindowsPractice />);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Documents' }));
    expect(screen.getByRole('button', { name: 'Agriculture' })).toBeTruthy();
  });
  it('supports start menu and touch-friendly selection controls', () => {
    render(<WindowsPractice />);
    fireEvent.click(screen.getByRole('button', { name: 'قائمة ابدأ' }));
    const start = screen.getByText('Start').parentElement;
    fireEvent.click(within(start).getByRole('button', { name: 'Pictures' }));
    const pics = screen.getByRole('region', { name: 'Pictures' });
    fireEvent.click(within(pics).getByRole('button', { name: 'تحديد متعدد' }));
    fireEvent.click(within(pics).getByRole('button', { name: 'Tractor.jpg' }));
    expect(within(pics).getByRole('button', { name: 'Tractor.jpg' }).getAttribute('aria-pressed')).toBe('true');
  });
});
