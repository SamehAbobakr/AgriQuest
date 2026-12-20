import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent } from '@testing-library/react';
import manifest from '../../src/lib/imageManifest.json';
import { getImageMeta, buildSrcSet, imageVariant } from '../../src/lib/images.js';
import ResponsiveImage from '../../src/components/ResponsiveImage.jsx';
import { Thumb } from '../../src/components/ui.jsx';

const ROOT = process.cwd();
const STATE = JSON.parse(readFileSync(path.join(ROOT, 'scripts/image-optimization-state.json'), 'utf8'));

const rasterSources = () => {
  const out = [];
  for (const dir of ['labs', 'modules']) {
    for (const name of readdirSync(path.join(ROOT, 'public', dir))) {
      if (/\.(jpe?g|png)$/i.test(name)) out.push(`/${dir}/${name}`);
    }
  }
  if (existsSync(path.join(ROOT, 'public/auth-farm.jpg'))) out.push('/auth-farm.jpg');
  return out;
};

describe('responsive image pipeline', () => {
  it('has an optimized manifest entry, state hash and all variants for every local raster image', () => {
    const sources = rasterSources();
    expect(sources.length).toBeGreaterThan(30);
    for (const url of sources) {
      const meta = manifest[url];
      expect(meta, `manifest entry for ${url}`).toBeTruthy();
      expect(meta.w).toBeGreaterThan(0);
      expect(meta.h).toBeGreaterThan(0);
      expect(meta.widths.length).toBeGreaterThan(0);
      const stem = path.join(ROOT, 'public', url.replace(/\.[a-z0-9]+$/i, ''));
      for (const w of meta.widths) expect(existsSync(`${stem}-${w}.webp`), `${url} webp@${w}`).toBe(true);
      for (const w of meta.avif) expect(existsSync(`${stem}-${w}.avif`), `${url} avif@${w}`).toBe(true);
      expect(meta.avif.length).toBeGreaterThan(0);
      const st = STATE[url];
      expect(st, `state entry for ${url}`).toBeTruthy();
      expect(st.optimizedBytes).toBeLessThanOrEqual(st.originalBytes);
      expect(existsSync(path.join(ROOT, 'public', url)), url).toBe(true);
    }
    // Every raster source retains its original URL/format as a fallback.
    for (const url of sources) expect(url).toMatch(/\.(jpe?g|png)$/);
  });

  it('keeps vector SVGs out of the raster pipeline', () => {
    for (const svg of ['/labs/greenhouse.svg', '/labs/water-pump-station-diagram.svg', '/room-banner.svg']) {
      expect(manifest[svg]).toBeUndefined();
      expect(existsSync(path.join(ROOT, 'public', svg))).toBe(true);
    }
  });

  it('builds srcset URLs from the manifest widths and picks a variant for a width budget', () => {
    const meta = getImageMeta('/labs/tractor-plow.jpg');
    expect(meta.widths.at(-1)).toBe(meta.w);
    const set = buildSrcSet('/labs/tractor-plow.jpg', meta.widths, 'webp');
    for (const w of meta.widths) expect(set).toContain(`/labs/tractor-plow-${w}.webp ${w}w`);
    expect(imageVariant('/labs/tractor-plow.jpg', 'webp', 500)).toMatch(/-480\.webp$/);
    expect(imageVariant('/labs/tractor-plow.jpg', 'avif', 9999)).toMatch(new RegExp(`-${meta.avif.at(-1)}\\.avif$`));
    // Unknown / remote URLs pass through unchanged.
    expect(getImageMeta('https://media.example.com/covers/x.jpg')).toBeNull();
    expect(imageVariant('/labs/water-pump-station-diagram.svg', 'webp', 480)).toBe('/labs/water-pump-station-diagram.svg');
  });

  it('renders a picture with AVIF, WebP, fallback src and intrinsic dimensions', () => {
    const meta = manifest['/labs/tractor-plow.jpg'];
    const { container } = render(<ResponsiveImage src="/labs/tractor-plow.jpg" alt="جرار" sizes="(max-width: 900px) 100vw, 720px" />);
    const pic = container.querySelector('picture');
    expect(pic).toBeTruthy();
    const sources = [...pic.querySelectorAll('source')].map((s) => s.getAttribute('type'));
    expect(sources).toEqual(['image/avif', 'image/webp']);
    expect(pic.querySelector('source[type="image/webp"]').getAttribute('srcset')).toContain('/labs/tractor-plow-480.webp 480w');
    const img = screen.getByRole('img', { name: 'جرار' });
    expect(img).toHaveAttribute('src', '/labs/tractor-plow.jpg');
    expect(img).toHaveAttribute('width', String(meta.w));
    expect(img).toHaveAttribute('height', String(meta.h));
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
    // The <picture> is layout-transparent so existing CSS child selectors keep targeting the <img>.
    const css = readFileSync(path.join(ROOT, 'src/styles.css'), 'utf8');
    expect(css).toMatch(/picture\{display:contents\}/);
  });

  it('marks priority images eager with fetchpriority=high and leaves remote images as plain <img>', () => {
    const { container } = render(<ResponsiveImage src="/auth-farm.jpg" alt="" priority sizes="(max-width: 900px) 100vw, 460px" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
    expect(container.querySelector('source[type="image/avif"]')).toBeTruthy();

    const remote = render(<ResponsiveImage src="https://media.example.com/covers/room.jpg" alt="غرفة" width={200} height={120} />);
    expect(remote.container.querySelector('picture')).toBeNull();
    const rimg = remote.getByRole('img', { name: 'غرفة' });
    expect(rimg).toHaveAttribute('src', 'https://media.example.com/covers/room.jpg');
    expect(rimg).toHaveAttribute('width', '200');
    expect(rimg).toHaveAttribute('height', '120');
    expect(rimg).toHaveAttribute('loading', 'lazy');
  });

  it('falls back to the generated tile when a cover image fails to load', () => {
    const { container } = render(<Thumb src="https://media.example.com/covers/missing.jpg" seed="room-x" />);
    const img = container.querySelector('img.thumb');
    expect(img).toBeTruthy();
    fireEvent.error(img);
    expect(container.querySelector('img.thumb')).toBeNull();
    expect(container.querySelector('.thumb.gen')).toBeTruthy();
  });

  it('routes lab, auth and cover images through ResponsiveImage instead of bare <img> tags', () => {
    for (const file of ['src/pages/Auth.jsx', 'src/components/ZoomImage.jsx', 'src/components/ui.jsx', 'src/components/labs/EngineLab.jsx',
      'src/components/labs/TractorLab.jsx', 'src/components/labs/LivestockBarn.jsx', 'src/components/labs/FactoryTourLab.jsx',
      'src/components/labs/widgets.jsx']) {
      const src = readFileSync(path.join(ROOT, file), 'utf8');
      expect(src, file).toMatch(/ResponsiveImage|ZoomImage/);
    }
    // ResponsiveImage itself owns the only intentional raw <img> in the media path.
    const direct = readFileSync(path.join(ROOT, 'src/components/ZoomImage.jsx'), 'utf8');
    expect(direct).not.toMatch(/<img\b/);
  });
});
