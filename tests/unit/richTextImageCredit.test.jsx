import { it, expect } from 'vitest';
import { render } from '@testing-library/react';
import RichText from '../../src/components/RichText.jsx';
it('hides credit line under images', () => {
  const { container } = render(<RichText text={'![طلمبة — صورة: Mar11، CC BY-SA 4.0، ويكيميديا كومنز](/labs/a.jpg)'} />);
  expect(container.textContent).not.toContain('Mar11');
  expect(container.querySelector('figcaption').textContent).toBe('طلمبة');
});
