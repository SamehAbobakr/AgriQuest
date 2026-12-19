import { describe, it, expect } from 'vitest';
import { stripCredit } from '../../src/lib/imageCredit.js';

describe('stripCredit', () => {
  it('removes the photographer/licence suffix from captions', () => {
    expect(stripCredit('طلمبة طاردة مركزية أحادية الكتلة — صورة: KishanMalaviyaatCHETAK ELECTRICALS، CC BY-SA 4.0، ويكيميديا كومنز')).toBe('طلمبة طاردة مركزية أحادية الكتلة');
    expect(stripCredit('محرك ديزل حقيقي لجرار زراعي (Oliver Super 77) — الصورة: Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز')).toBe('محرك ديزل حقيقي لجرار زراعي (Oliver Super 77)');
    expect(stripCredit('1) المحرك (Flickr، CC BY)')).toBe('1) المحرك');
    expect(stripCredit('2) القابض (ويكيميديا، CC BY-SA)')).toBe('2) القابض');
  });
  it('leaves normal captions alone', () => {
    expect(stripCredit('مخطط توضيحي')).toBe('مخطط توضيحي');
    expect(stripCredit('المكبس (الجزء المتحرك)')).toBe('المكبس (الجزء المتحرك)');
    expect(stripCredit(undefined)).toBe('');
  });
});

import { parseCredit, groupCredits } from '../../src/lib/imageCredit.js';

describe('parseCredit / groupCredits', () => {
  it('splits author, licence and source', () => {
    expect(parseCredit('Acroterion، رخصة CC BY-SA 4.0، ويكيميديا كومنز')).toEqual({ author: 'Acroterion', license: 'CC BY-SA 4.0', source: 'ويكيميديا كومنز' });
    expect(parseCredit('Spiritualfade، ملكية عامة، ويكيميديا كومنز')).toEqual({ author: 'Spiritualfade', license: 'ملكية عامة', source: 'ويكيميديا كومنز' });
    expect(parseCredit('Flickr، CC BY')).toEqual({ author: 'Flickr', license: 'CC BY', source: 'Flickr' });
  });
  it('groups by source and author, skipping known authors', () => {
    const rows = [
      { label: 'أ', credit: 'Jane، CC BY 4.0، ويكيميديا كومنز' }, { label: 'ب', credit: 'Jane، CC BY 4.0، ويكيميديا كومنز' },
      { label: 'ج', credit: 'Acroterion، CC BY-SA 4.0، ويكيميديا كومنز' },
    ];
    const g = groupCredits(rows, ['acroterion']);
    expect(g).toHaveLength(1);
    expect(g[0].source).toBe('ويكيميديا كومنز');
    expect(g[0].items).toEqual([{ author: 'Jane', license: 'CC BY 4.0', labels: ['أ', 'ب'] }]);
  });
});
