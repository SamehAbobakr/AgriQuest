// Real photos taken from the content of tasks 1-4 of the hand-tools room.
const R2 = 'https://pub-4ead5803365e44228283828a6e5b31a8.r2.dev/tasks/';
const url = (id) => `${R2}${id}.webp`;

export const HERO = url('e801b9fd-1265-482e-8016-7099e2756958');
export const PHOTOS = {
  driver: url('211dd7f3-8610-4eeb-87b0-1c932a9fd5ba'),
  wrench: url('82146801-cd2d-491a-a074-f0b423174545'),
  pliers: url('2effb294-5a02-4012-b198-cb90ac64369b'),
  saw: url('5a68ec0d-75b6-430a-9445-3f314d3b8956'),
  file: url('603633f8-ac86-4956-9996-419f414be4e6'),
  chisel: url('2960df96-f956-4bde-ad10-10276c8021e8'),
  vise: url('4b78b94c-32c9-43c6-a813-87827878a1b4'),
  clamp: url('b0919b5f-d1e7-49a8-84be-9d8904807fcf'),
  measure: url('9f7b3f8f-87c6-497b-b59c-cba782f6572f'),
};
// ids = answer-key tool ids this card covers (empty = practice card).
const card = (key, name, group, ids) => ({ key, name, group, ids });
export const CARDS = [
  card('wrench', 'المفاتيح', 'bind', ['wrench']),
  card('saw', 'المناشير اليدوية', 'cut', ['saw']),
  card('vise', 'الملزمة', 'hold', ['vise']),
  card('measure', 'شريط ومسطرة وقدمة', 'measure', ['tape', 'caliper']),
  card('pliers', 'الزراديات', 'bind', []),
  card('file', 'المبارد', 'cut', ['file']),
  card('driver', 'المفكات', 'bind', ['driver']),
  card('clamp', 'المشابك', 'hold', ['clamp']),
  card('chisel', 'الأزاميل', 'cut', []),
];
