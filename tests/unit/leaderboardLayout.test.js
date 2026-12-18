import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Regression guard for the mobile leaderboard layout: on phones the boards must be a single full-width
// column with bottom clearance for the fixed tab bar, so a player card can never sit half-width or
// slide underneath the next row / tab bar.
const css = readFileSync(path.resolve(process.cwd(), 'src/styles.css'), 'utf8');

// Concatenate the bodies of every `@media (max-width:<w>px){...}` block in the stylesheet. The file
// has several blocks at the same breakpoint, and the leaderboard rules live in one of them.
function mediaBlocks(maxWidth) {
  const needle = `@media (max-width:${maxWidth}px){`;
  const bodies = [];
  let from = 0;
  for (;;) {
    const start = css.indexOf(needle, from);
    if (start === -1) break;
    let depth = 0;
    let i = css.indexOf('{', start);
    const bodyFrom = i + 1;
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') { depth--; if (depth === 0) break; }
    }
    bodies.push(css.slice(bodyFrom, i));
    from = i + 1;
  }
  expect(bodies.length, `at least one @media (max-width:${maxWidth}px) block`).toBeGreaterThan(0);
  return bodies.join('\n');
}

describe('leaderboard mobile CSS', () => {
  const small = mediaBlocks(640);
  const tablet = mediaBlocks(900);

  it('uses a single full-width card column on phones', () => {
    const grid = /\.ldr-grid\{[^}]*grid-template-columns:minmax\(0,1fr\)/.test(small);
    expect(grid).toBe(true);
    expect(small).toMatch(/\.ldr-card[^{]*\{[^}]*width:100%/);
    expect(small).toMatch(/\.ldr-card[^{]*\{[^}]*min-width:0/);
  });

  it('renders phone cards as rows and keeps them clear of the bottom tab bar', () => {
    expect(small).toMatch(/\.ldr-card\.podium\{[^}]*flex-direction:row/);
    expect(small).toMatch(/\.ldr-page\{[^}]*padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)\)/);
    expect(tablet).toMatch(/\.ldr-page\{[^}]*padding-bottom:calc\([^)]*env\(safe-area-inset-bottom\)\)/);
    expect(tablet).toMatch(/\.ldr-card\{[^}]*min-width:0/);
  });

  it('a lone card in the tablet two-column grid spans the row', () => {
    expect(tablet).toMatch(/\.ldr-grid>\.ldr-card:last-child:nth-child\(odd\)\{grid-column:1\/-1\}/);
    // and that span is reset on phones where every card is already full-width
    expect(small).toMatch(/\.ldr-grid>\.ldr-card:last-child:nth-child\(odd\)\{grid-column:auto\}/);
  });

  it('the fixed mobile tab bar is accounted for by body bottom padding', () => {
    expect(css).toMatch(/@media \(max-width:900px\)\{[\s\S]*?\.main-nav\{position:fixed;[^}]*bottom:0/);
    expect(css).toMatch(/body\{padding-bottom:calc\(64px \+ env\(safe-area-inset-bottom\)\)\}/);
  });
});
