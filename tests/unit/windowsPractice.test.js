import { describe, expect, it } from 'vitest';
import { children, getNode, initialPractice, isWindowsRoom, operate, progress } from '../../src/lib/windowsPractice';

function session() {
  let state = initialPractice();
  return {
    get state() { return state; },
    do(action) { const result = operate(state, action); expect(result.error).toBe(''); state = result.state; },
    find(parent, name) { return children(state, parent).find(n => n.name === name)?.id; },
  };
}
describe('Windows practice filesystem', () => {
  it('recognizes the Windows room with an alternative slug', () => {
    expect(isWindowsRoom({ slug: 'custom-room', title: 'التعامل مع نظام التشغيل' })).toBe(true);
    expect(isWindowsRoom({ slug: 'custom-room', title: 'أنظمة التشغيل والتعامل مع Windows' })).toBe(true);
    expect(isWindowsRoom({ title: 'الملفات والمجلدات' })).toBe(false);
  });
  it('creates folders and text files and navigates', () => {
    const s = session();
    s.do({ type: 'visit', id: 'pc' }); s.do({ type: 'visit', id: 'docs' }); s.do({ type: 'visit', id: 'pics' });
    s.do({ type: 'create', parent: 'docs', name: 'Agriculture', kind: 'folder' });
    const folder = s.find('docs', 'Agriculture');
    s.do({ type: 'create', parent: folder, name: 'Images', kind: 'folder' });
    s.do({ type: 'create', parent: folder, name: 'Documents', kind: 'folder' });
    s.do({ type: 'create', parent: folder, name: 'Example.txt', kind: 'file' });
    expect(s.find(folder, 'Example.txt')).toBeTruthy();
    expect(progress(s.state).slice(0, 2)).toEqual([true, true]);
  });
  it('copies, moves and renames a file in sequence', () => {
    const s = session();
    s.do({ type: 'copy', ids: ['sample'], parent: 'docs' });
    const copy = s.find('docs', 'Field.txt');
    s.do({ type: 'move', ids: [copy], parent: 'pics' });
    s.do({ type: 'rename', id: copy, name: 'Survey.txt' });
    expect(getNode(s.state, copy)).toMatchObject({ parent: 'pics', name: 'Survey.txt' });
    expect(progress(s.state)[2]).toBe(true);
  });
  it('completes the simplified third and sixth challenges with one operation each', () => {
    const s = session();
    expect(progress(s.state)[2]).toBe(false);
    expect(progress(s.state)[5]).toBe(false);
    s.do({ type: 'copy', ids: ['sample'], parent: 'docs' });
    s.do({ type: 'move', ids: ['crop'], parent: 'pics' });
    expect(progress(s.state)[2]).toBe(true);
    expect(progress(s.state)[5]).toBe(true);
  });
  it('deletes and restores to the original folder', () => {
    const s = session();
    s.do({ type: 'delete', ids: ['notes'] });
    expect(getNode(s.state, 'notes').parent).toBe('trash');
    s.do({ type: 'restore', ids: ['notes'] });
    expect(getNode(s.state, 'notes').parent).toBe('docs');
    expect(progress(s.state)[4]).toBe(true);
  });
  it('completes all six challenges through operations and survives serialization', () => {
    const s = session();
    expect(progress(s.state)).toEqual(Array(6).fill(false));
    for (const id of ['pc', 'docs', 'pics']) s.do({ type: 'visit', id });
    s.do({ type: 'create', parent: 'docs', name: 'Agriculture', kind: 'folder' });
    const a = s.find('docs', 'Agriculture');
    for (const name of ['Images', 'Documents']) s.do({ type: 'create', parent: a, name, kind: 'folder' });
    s.do({ type: 'copy', ids: ['sample'], parent: 'docs' });
    const c = s.find('docs', 'Field.txt');
    s.do({ type: 'move', ids: [c], parent: 'pics' });
    s.do({ type: 'rename', id: c, name: 'Survey.txt' });
    for (const [id, value] of Object.entries({ tractor:'jpg', lecture:'pdf', notes:'txt', video:'mp4' })) s.do({ type: 'answer', id, value });
    s.do({ type: 'delete', ids: ['notes'] }); s.do({ type: 'restore', ids: ['notes'] });
    for (const id of ['map', 'crop']) s.do({ type: 'move', ids: [id], parent: s.find(a, 'Images') });
    for (const id of ['report', 'film']) s.do({ type: 'move', ids: [id], parent: s.find(a, 'Documents') });
    s.do({ type: 'rename', id: 'report', name: 'Agriculture Report.docx' });
    expect(progress(JSON.parse(JSON.stringify(s.state)))).toEqual(Array(6).fill(true));
  });
  it('does not mark challenges complete from unrelated actions', () => {
    const s = session();
    s.do({ type: 'create', parent: 'docs', name: 'Wrong', kind: 'folder' });
    s.do({ type: 'answer', id: 'tractor', value: 'pdf' });
    expect(progress(s.state)).toEqual(Array(6).fill(false));
    expect(operate(s.state, { type: 'move', ids: ['source'], parent: 'source' }).error).toBeTruthy();
  });
});
