import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen, fireEvent, within } from '@testing-library/react';
import RichText from '../../src/components/RichText.jsx';
import ZoomImage from '../../src/components/ZoomImage.jsx';

describe('task images: full-size rendering and click-to-enlarge', () => {
  it('renders a figure image as a zoom button, opens a lightbox, and closes it', () => {
    render(<RichText text={'![مخطط محطة الرفع](/labs/water-pump-station-diagram.svg "مخطط توضيحي")'} />);
    const img = screen.getByRole('button', { name: 'تكبير الصورة: مخطط توضيحي' });
    expect(img).toHaveAttribute('src', '/labs/water-pump-station-diagram.svg');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(img);
    const dialog = screen.getByRole('dialog', { name: 'عرض الصورة مكبرة' });
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/labs/water-pump-station-diagram.svg');
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('opens with the keyboard and closes with the close button or backdrop click', () => {
    render(<RichText text={'![صورة تجربة](/labs/water-pump-submersible.jpg)'} />);
    const img = screen.getByRole('button', { name: 'تكبير الصورة: صورة تجربة' });

    fireEvent.keyDown(img, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق الصورة' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(img, { key: ' ' });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('works for inline table images and multi-image galleries', () => {
    const body = `| الجزء | الصورة |
| --- | --- |
| المكبس | ![المكبس](/labs/engine-piston.jpg) |

![أول صورة](/labs/tractor-engine.jpg)
![ثانية صورة](/labs/tractor-engine.jpg)`;
    const { container } = render(<RichText text={body} />);
    expect(container.querySelectorAll('.rt-gallery .rt-fig')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'تكبير الصورة: المكبس' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/labs/engine-piston.jpg');
    expect(within(dialog).getByRole('img')).toHaveAttribute('alt', 'المكبس');
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق الصورة' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders Room task images with the same zoom behavior', () => {
    render(<ZoomImage className="task-img" src="/labs/water-pump-station.jpg" alt="" />);
    const img = screen.getByRole('button', { name: 'تكبير الصورة' });
    expect(img).toHaveClass('task-img');
    fireEvent.click(img);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', '/labs/water-pump-station.jpg');
  });

  it('never forces a cropped desktop frame on task images', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    const figImg = css.match(/\.rt-fig img\{[^}]*\}/)?.[0] || '';
    expect(figImg).toContain('height:auto');
    expect(figImg).toContain('width:auto');
    expect(figImg).toContain('object-fit:contain');
    expect(figImg).not.toContain('object-fit:cover');
    expect(figImg).not.toContain('aspect-ratio:16/10');
    expect(css).not.toMatch(/\.rt-gallery \.rt-fig img\{aspect-ratio:4\/3\}/);
    expect(css).not.toMatch(/\.rt-inline-img\{[^}]*object-fit:cover/);
  });
});
