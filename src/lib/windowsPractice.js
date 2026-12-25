// Browser-only practice filesystem. Paths are represented by stable node IDs.
export const TYPES = ['jpg', 'pdf', 'txt', 'mp4', 'png', 'docx'];
export const PRACTICE_FLAG = 'AQ{WINDOWS_FILES_MASTER}';
export function isWindowsRoom(room) {
  if (room?.slug === 'cf-operating-systems-windows') return true;
  const title = String(room?.title || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return /(نظام|انظمه)\s+التشغيل/.test(title)
    && (title.includes('windows') || title.includes('ويندوز') || title === 'التعامل مع نظام التشغيل');
}
export const TYPE_NAMES = { jpg: 'صورة JPEG', pdf: 'مستند PDF', txt: 'ملف نصي', mp4: 'فيديو', png: 'صورة PNG', docx: 'مستند Word' };
export const CHALLENGES = [
  'افتح This PC واستكشف المجلدات.',
  'أنشئ Agriculture وبداخله Images وDocuments.',
  'انسخ الملف Field.txt من مجلد Practice إلى Documents.',
  'حدد نوع كل ملف حسب امتداده.',
  'احذف ملفًا ثم استعده من Recycle Bin.',
  'انقل الصورة Crop.jpg من Farm Project إلى Pictures.',
];
const folder = (id, parent, name) => ({ id, parent, name, kind: 'folder' });
const file = (id, parent, name) => ({ id, parent, name, kind: 'file' });
export function initialPractice() {
  return {
    version: 1, next: 1, openedPC: false, visited: [], events: [], answers: {},
    nodes: [
      folder('pc', null, 'This PC'), folder('docs', 'pc', 'Documents'), folder('pics', 'pc', 'Pictures'),
      folder('project', 'pc', 'Farm Project'), folder('source', 'docs', 'Practice'),
      file('sample', 'source', 'Field.txt'), file('tractor', 'pics', 'Tractor.jpg'),
      file('lecture', 'docs', 'Lecture.pdf'), file('notes', 'docs', 'Notes.txt'), file('video', 'docs', 'Video.mp4'),
      file('map', 'project', 'Field Map.png'), file('report', 'project', 'Report.docx'),
      file('crop', 'project', 'Crop.jpg'), file('film', 'project', 'Harvest.mp4'),
      folder('trash', null, 'Recycle Bin'),
    ],
  };
}
export const getNode = (s, id) => s.nodes.find(n => n.id === id);
export const children = (s, id) => s.nodes.filter(n => n.parent === id);
export const extension = (name) => name.includes('.') ? name.split('.').at(-1).toLowerCase() : '';
export function inTree(s, id, root) {
  const seen = new Set();
  while (id && !seen.has(id)) {
    if (id === root) return true;
    seen.add(id); id = getNode(s, id)?.parent;
  }
  return false;
}
const fixed = new Set(['pc', 'docs', 'pics', 'trash']);
const validName = n => typeof n === 'string' && n.trim().length > 0 && n.trim().length <= 100 && !/[\\/:*?"<>|]/.test(n) && !['.', '..'].includes(n.trim()) && !n.trim().endsWith('.');
export function operate(state, action) {
  const s = { ...state, nodes: state.nodes.map(n => ({ ...n })), events: [...state.events], visited: [...state.visited], answers: { ...state.answers } };
  const fail = message => ({ state, error: message });
  const node = id => getNode(s, id);
  const record = (type, id, extra = {}) => s.events.push({ type, id, ...extra });
  const conflict = (parent, name, except) => children(s, parent).some(n => n.id !== except && n.name.toLowerCase() === name.toLowerCase());
  const writable = id => node(id)?.kind === 'folder' && id !== 'pc' && !inTree(s, id, 'trash');
  const unique = (parent, name) => {
    if (!conflict(parent, name)) return name;
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let i = 2; while (conflict(parent, `${base} (${i})${ext}`)) i++;
    return `${base} (${i})${ext}`;
  };
  const add = (parent, name, kind, extra = {}) => {
    const id = 'n' + s.next++; s.nodes.push({ id, parent, name, kind, ...extra }); return id;
  };
  const ids = [...new Set(action.ids || [])].filter(id => node(id));
  const roots = ids.filter(id => !ids.some(other => other !== id && inTree(s, id, other)));
  switch (action.type) {
    case 'visit':
      if (action.id === 'pc') s.openedPC = true;
      if (node(action.id) && !s.visited.includes(action.id)) s.visited.push(action.id);
      break;
    case 'create': {
      const name = action.name?.trim();
      if (!writable(action.parent) || !validName(name)) return fail('اختر اسمًا ومجلدًا صالحين.');
      if (conflict(action.parent, name)) return fail('يوجد عنصر بهذا الاسم.');
      const id = add(action.parent, name, action.kind === 'folder' ? 'folder' : 'file');
      record('create', id); break;
    }
    case 'rename': {
      const n = node(action.id); const name = action.name?.trim();
      if (!n || fixed.has(n.id) || inTree(s, n.id, 'trash') || !validName(name)) return fail('تعذر تغيير الاسم.');
      if (n.kind === 'file' && extension(name) !== extension(n.name)) return fail('احتفظ بامتداد الملف عند إعادة التسمية.');
      if (conflict(n.parent, name, n.id)) return fail('يوجد عنصر بهذا الاسم.');
      if (name !== n.name) { const old = n.name; n.name = name; record('rename', n.id, { old }); }
      break;
    }
    case 'copy':
    case 'move': {
      if (!writable(action.parent) || !roots.length || roots.some(id => fixed.has(id) || inTree(s, id, 'trash') || inTree(s, action.parent, id))) return fail('تعذر نقل أو نسخ العناصر إلى هذا المكان.');
      const clone = (id, parent, name) => {
        const original = node(id); const descendants = children(s, id);
        const newId = add(parent, name, original.kind, { copiedFrom: id });
        descendants.forEach(c => clone(c.id, newId, c.name)); return newId;
      };
      roots.forEach(id => {
        const n = node(id);
        if (action.type === 'copy') { const newId = clone(id, action.parent, unique(action.parent, n.name)); record('copy', newId, { from: id }); }
        else if (n.parent !== action.parent) { const from = n.parent; n.name = unique(action.parent, n.name); n.parent = action.parent; record('move', id, { from }); }
      }); break;
    }
    case 'delete':
      if (!roots.length || roots.some(id => fixed.has(id) || inTree(s, id, 'trash'))) return fail('تعذر حذف العناصر المحددة.');
      roots.forEach(id => { const n = node(id); n.originalParent = n.parent; n.parent = 'trash'; record('delete', id); }); break;
    case 'restore':
      if (!roots.length || roots.some(id => node(id).parent !== 'trash')) return fail('اختر عناصر من سلة المحذوفات.');
      roots.forEach(id => {
        const n = node(id); const parent = node(n.originalParent) && !inTree(s, n.originalParent, 'trash') ? n.originalParent : 'docs';
        n.name = unique(parent, n.name); n.parent = parent; delete n.originalParent; record('restore', id);
      }); break;
    case 'answer':
      if (!['tractor', 'lecture', 'notes', 'video'].includes(action.id) || !TYPES.includes(action.value)) return fail('اختر نوع الملف.');
      s.answers[action.id] = action.value; break;
    default: return fail('عملية غير معروفة.');
  }
  return { state: s, error: '' };
}
export function progress(s) {
  const path = (parent, name, kind) => children(s, parent).find(n => n.name === name && n.kind === kind);
  const agriculture = path('docs', 'Agriculture', 'folder');
  const copied = s.events.filter(e => e.type === 'copy' && nodeFile(e.id));
  function nodeFile(id) { return getNode(s, id)?.kind === 'file'; }
  const movedCopy = copied.some(c => {
    const copyIndex = s.events.indexOf(c);
    const moveIndex = s.events.findIndex((e, i) => i > copyIndex && e.type === 'move' && e.id === c.id);
    return moveIndex > copyIndex && s.events.some((e, i) => i > moveIndex && e.type === 'rename' && e.id === c.id)
      && !inTree(s, c.id, 'trash') && !!getNode(s, c.id);
  });
  const deletedRestored = s.events.some(e => e.type === 'restore' && s.events.slice(0, s.events.indexOf(e)).some(p => p.type === 'delete' && p.id === e.id) && !inTree(s, e.id, 'trash'));
  const projectFiles = ['map', 'report', 'crop', 'film'];
  const organized = agriculture && path(agriculture.id, 'Images', 'folder') && path(agriculture.id, 'Documents', 'folder');
  const images = organized && path(agriculture.id, 'Images', 'folder').id;
  const docs = organized && path(agriculture.id, 'Documents', 'folder').id;
  const previousFinal = organized && projectFiles.every(id => {
    const n = getNode(s, id);
    return n?.parent === (['map', 'crop'].includes(id) ? images : docs);
  }) && getNode(s, 'report')?.name === 'Agriculture Report.docx';
  return [
    s.openedPC && s.visited.includes('docs') && s.visited.includes('pics'),
    !!organized, movedCopy || copied.some(c => c.from === 'sample' && getNode(s, c.id)?.parent === 'docs'),
    Object.entries({ tractor: 'jpg', lecture: 'pdf', notes: 'txt', video: 'mp4' }).every(([id, ext]) => s.answers[id] === ext),
    deletedRestored, getNode(s, 'crop')?.parent === 'pics' || !!previousFinal,
  ];
}
