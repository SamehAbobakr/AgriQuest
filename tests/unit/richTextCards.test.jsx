import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import RichText from '../../src/components/RichText.jsx';

const BODY = `## المواد

:::cards
- 💧 | الري السطحي (Surface Irrigation) | وصف قصير للمادة.
- 🏗️ | مهندس ري الموقع (Site Irrigation Engineer) | مسار أساسي | وصف قصير للمسار.
- 🐟 | الزراعة المائية (Hydroponics) | مسار إضافي | **ملاحظة:** يحتاج دورات.
:::

نص عادي بعده.`;

describe('RichText icon cards block', () => {
  it('renders :::cards lines as a calm card grid (title, optional tag and text) without icons', () => {
    const { container } = render(<RichText text={BODY} />);
    const grid = container.querySelector('.rt-cards');
    expect(grid).toBeTruthy();
    const cards = container.querySelectorAll('.rt-card');
    expect(cards).toHaveLength(3);
    expect(container.querySelector('.rt-card-ico')).toBeNull();
    expect(container.textContent).not.toMatch(/[💧🏗🐟]/u);
    expect(cards[0].querySelector('.rt-card-t').textContent).toBe('الري السطحي (Surface Irrigation)');
    expect(cards[0].querySelector('.rt-card-p').textContent).toContain('وصف قصير للمادة.');
    expect(cards[0].querySelector('.rt-card-tag')).toBeNull();

    expect(cards[1].querySelector('.rt-card-tag').textContent).toBe('مسار أساسي');
    expect(cards[1].querySelector('.rt-card-tag').classList.contains('extra')).toBe(false);
    expect(cards[2].querySelector('.rt-card-tag').textContent).toBe('مسار إضافي');
    expect(cards[2].querySelector('.rt-card-tag').classList.contains('extra')).toBe(true);
    expect(cards[2].querySelector('.rt-card-p strong').textContent).toBe('ملاحظة:');

    expect(container.textContent).not.toContain(':::cards');
    expect(container.textContent).not.toContain(':::\n');
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.textContent).toContain('نص عادي بعده.');
  });

  it('keeps the cards block inside a task body with no images even when empty', () => {
    const { container } = render(<RichText text={':::cards\n:::'} />);
    expect(container.querySelector('.rt-cards')).toBeTruthy();
    expect(container.querySelectorAll('.rt-card')).toHaveLength(0);
  });

  it('removes emoji icons from headings and paragraphs but keeps code untouched', () => {
    const { container } = render(<RichText text={'## من أين تأتي المياه؟ 💧\n\nنص ⏱️ عادي ✅ هنا.\n\n```\nprint("💧")\n```'} />);
    expect(container.querySelector('.rt-h').textContent).toBe('من أين تأتي المياه؟');
    expect(container.textContent).toContain('نص عادي هنا.');
    expect(container.querySelector('pre').textContent).toContain('💧');
  });
});
