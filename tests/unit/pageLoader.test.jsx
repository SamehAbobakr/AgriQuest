import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PageLoader from '../../src/components/PageLoader';

describe('PageLoader', () => {
  it('renders full-page cyber loader with stripped ellipsis and brand', () => {
    const { container } = render(<PageLoader text="جار تحميل الغرفة…" />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).not.toHaveClass('compact');
    expect(status).toHaveTextContent('جار تحميل الغرفة');
    expect(status.textContent).not.toContain('…');
    expect(container.querySelector('.pl-backdrop')).toBeInTheDocument();
    expect(container.querySelector('.pl-brand')).toHaveTextContent('QESTOLABX');
    expect(container.querySelectorAll('.pl-dot')).toHaveLength(3);
  });

  it('renders compact loader without backdrop or wordmark', () => {
    const { container } = render(<PageLoader compact text="جار التحميل…" />);
    const status = screen.getByRole('status');
    expect(status).toHaveClass('compact');
    expect(container.querySelector('.pl-backdrop')).not.toBeInTheDocument();
    expect(container.querySelector('.pl-brand')).not.toBeInTheDocument();
    expect(status).toHaveTextContent('جار التحميل');
  });

  it('assigns unique SVG gradient IDs across multiple instances', () => {
    const { container } = render(
      <>
        <PageLoader compact />
        <PageLoader compact />
      </>
    );
    const ids = [...container.querySelectorAll('linearGradient')].map((el) => el.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
