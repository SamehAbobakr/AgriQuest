import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Privacy from '../../src/pages/Privacy.jsx';

describe('Privacy page image credits', () => {
  it('lists the factory hero image source (USAID in Africa) on the privacy page', () => {
    render(<Privacy />);
    expect(screen.getByRole('heading', { name: 'مصادر الصور' })).toBeInTheDocument();
    expect(screen.getByText(/محطة معالجة المانجو ضمن سلسلة قيمة المانجو في مالي/)).toBeInTheDocument();
    expect(screen.getByText(/مصدر الصورة/)).toBeInTheDocument();
    expect(screen.getAllByText(/USAID in Africa/).length).toBeGreaterThan(0);
  });
});
