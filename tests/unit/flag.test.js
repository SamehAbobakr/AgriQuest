import { describe, expect, it } from 'vitest';
import { canonicalFlag, normalizeFlagInput, stripTashkeel } from '../../src/lib/flag';

describe('flag normalisation', () => {
  it('rewrites legacy AGRI/AQ prefixes (any case) to QLX and strips tashkeel', () => {
    expect(normalizeFlagInput('AQ{test_flag}')).toBe('QLX{test_flag}');
    expect(normalizeFlagInput('agri{old}')).toBe('QLX{old}');
    expect(normalizeFlagInput('qlx{lower}')).toBe('QLX{lower}');
    expect(normalizeFlagInput('AQ{\u0628\u0650\u0646\u064e\u0627\u0621}')).toBe('QLX{\u0628\u0646\u0627\u0621}');
    expect(normalizeFlagInput('QLX{keep_case}')).toBe('QLX{keep_case}');
  });

  it('canonical comparison ignores surrounding spaces, legacy prefixes and diacritics but not case', () => {
    expect(canonicalFlag('  aq{flag_one} ')).toBe(canonicalFlag('QLX{flag_one}'));
    expect(canonicalFlag('QLX{flag_one}')).toBe('QLX{flag_one}');
    expect(canonicalFlag('QLX{FLAG_ONE}')).not.toBe(canonicalFlag('QLX{flag_one}'));
  });

  it('strips all Arabic diacritic ranges', () => {
    expect(stripTashkeel('\u0645\u064f\u0647\u064e\u0646\u0652\u062f\u0650\u0633')).toBe('\u0645\u0647\u0646\u062f\u0633');
  });
});
