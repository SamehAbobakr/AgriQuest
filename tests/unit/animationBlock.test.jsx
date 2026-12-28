import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import RichText from '../../src/components/RichText.jsx';
import RichEditor from '../../src/pages/admin/RichEditor.jsx';
import {
  buildAnimationDoc, decodeAnimation, encodeAnimation, findAnimationBlocks, hasAnimationMotion, updateAnimationBlock,
} from '../../src/lib/animationBlock.js';

const ANIM = {
  html: '<div class="leaf">🌱</div>',
  css: '.leaf { animation: pop 1.2s ease-out; } @keyframes pop { from { transform: scale(.4) } to { transform: scale(1) } }',
  js: 'window.ready = true;',
  loop: true,
};

describe('Animation block storage and rendering', () => {
  it('round-trips HTML/CSS/JS and Loop inside the existing task body text', () => {
    const block = encodeAnimation(ANIM);
    expect(block.startsWith(':::animation\n')).toBe(true);
    expect(block.endsWith('\n:::')).toBe(true);
    expect(decodeAnimation(block.split('\n')[1])).toEqual(ANIM);

    const body = `## مقدمة\n\n${block}\n\nنص ختامي.`;
    const blocks = findAnimationBlocks(body);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].data).toEqual(ANIM);
    expect(blocks[0].raw).toBe(block);

    const second = { html: '<b>2</b>', css: '', js: '', loop: false };
    const replaced = updateAnimationBlock(body, 0, second);
    expect(replaced).toContain('## مقدمة');
    expect(replaced).toContain('نص ختامي.');
    expect(replaced).toContain(encodeAnimation(second));
    expect(replaced).not.toContain(encodeAnimation(ANIM));

    const added = `${body}\n\n${encodeAnimation(second)}`;
    expect(findAnimationBlocks(added)).toHaveLength(2);
    const removed = updateAnimationBlock(added, 0, null);
    expect(findAnimationBlocks(removed)).toHaveLength(1);
    expect(removed).not.toContain('🌱');
    expect(removed).toContain('نص ختامي.');
  });

  it('renders the animation in a script-only sandboxed iframe instead of showing its code as text', () => {
    const { container, unmount } = render(<RichText text={`## شرح\n\n${encodeAnimation(ANIM)}\n\nنص بعده.`} />);
    const iframe = container.querySelector('.rt-anim iframe');
    expect(iframe).toBeTruthy();
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');

    const doc = iframe.getAttribute('srcdoc');
    expect(doc).toContain('<div class="leaf">🌱</div>');
    expect(doc).toContain('.leaf { animation: pop 1.2s ease-out; }');
    expect(doc).toContain('window.ready = true;');
    expect(doc).toContain('animation-iteration-count:infinite');
    expect(doc).toContain('window.agriAnimation=Object.freeze({loop:true})');
    expect(doc).toContain("default-src 'none'");
    expect(container.textContent).not.toContain('window.ready');
    expect(container.textContent).not.toContain(':::animation');
    expect(container.textContent).toContain('نص بعده.');

    const replay = screen.getByRole('button', { name: 'إعادة تشغيل الرسم المتحرك' });
    fireEvent.click(replay);
    expect(container.querySelector('.rt-anim iframe')).not.toBe(iframe);
    unmount();

    const noLoop = render(<RichText text={encodeAnimation({ ...ANIM, loop: false })} />);
    const doc2 = noLoop.container.querySelector('iframe').getAttribute('srcdoc');
    expect(doc2).toContain('animation-iteration-count:1!important');
    expect(doc2).toContain('window.agriAnimation=Object.freeze({loop:false})');
    noLoop.unmount();
  });

  it('keeps static drawings visible on small screens without the old animated label, and hides moving ones', () => {
    const STATIC_SVG = {
      html: '<svg viewBox="0 0 120 60"><rect width="120" height="60" rx="8" fill="#273449" /></svg>',
      css: '',
      js: '',
      loop: true,
    };
    expect(hasAnimationMotion(ANIM)).toBe(true);
    expect(hasAnimationMotion({ ...STATIC_SVG, css: '.leaf { animation: pop 1s; }' })).toBe(true);
    expect(hasAnimationMotion({ ...STATIC_SVG, html: '<svg viewBox="0 0 10 10"><animate /></svg>' })).toBe(true);
    expect(hasAnimationMotion({ ...STATIC_SVG, html: '<div style="animation: pop 1s"></div>' })).toBe(true);
    expect(hasAnimationMotion(STATIC_SVG)).toBe(false);

    // شاشة كبيرة (الافتراضي في بيئة الاختبار): يظهر البلوك الثابت بدون كلمة "رسم متحرك" في الهيدر
    const big = render(<RichText text={encodeAnimation(STATIC_SVG)} />);
    expect(big.container.querySelector('.rt-anim')).toBeTruthy();
    expect(big.container.querySelector('.rt-anim-head').textContent).not.toContain('رسم متحرك');
    expect(big.container.querySelector('.rt-anim img')).toBeTruthy();
    big.unmount();

    // شاشة صغيرة: الرسم المتحرك يختفي تمامًا بينما يبقى الرسم الثابت ظاهرًا
    const original = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query.includes('max-width'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    });
    try {
      const moving = render(<RichText text={encodeAnimation(ANIM)} />);
      expect(moving.container.querySelector('.rt-anim')).toBeNull();
      expect(moving.container.querySelector('iframe')).toBeNull();
      moving.unmount();

      const still = render(<RichText text={encodeAnimation(STATIC_SVG)} />);
      const img = still.container.querySelector('.rt-anim img');
      expect(img).toBeTruthy();
      expect(img.getAttribute('src')).toContain('data:image/svg+xml');
      expect(still.container.querySelector('.rt-anim-head').textContent).not.toContain('رسم متحرك');
      still.unmount();
    } finally {
      if (original === undefined) delete window.matchMedia;
      else window.matchMedia = original;
    }
  });

  it('escapes closing script/style tags in user code and does not break older content types', () => {
    const doc = buildAnimationDoc({ html: '<p>ok</p>', css: '</style><b>x</b>', js: 'var x = "</script><img src=x>";', loop: true });
    expect(doc).not.toContain('</style><b>x</b>');
    expect(doc).not.toContain('"</script><img');
    expect(doc).toContain('<\\/script>');
    const { container } = render(<RichText text={'## عنوان عادي\n\n:::cards\n- 💧 | البطاقة | وصف\n:::\n\n![صورة](/labs/a.jpg "تعليق")'} />);
    expect(container.querySelector('.rt-cards')).toBeTruthy();
    expect(container.querySelector('.rt-fig')).toBeTruthy();
    expect(container.querySelector('.rt-anim')).toBeNull();
  });
});

function EditorHarness() {
  const [value, setValue] = useState('');
  return (<div>
    <RichEditor id="body" value={value} onChange={setValue} />
    <output data-testid="body-out">{value}</output>
  </div>);
}

describe('Admin RichEditor Animation content type', () => {
  it('adds, previews, edits and deletes an Animation block using the toolbar button', () => {
    const { unmount } = render(<EditorHarness />);
    const toolbar = screen.getByRole('toolbar', { name: 'أدوات التنسيق' });
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Animation (رسوم متحركة)' }));

    const panel = screen.getByRole('region', { name: 'محرر Animation (رسوم متحركة)' });
    expect(within(panel).getByText('Animation جديد')).toBeInTheDocument();
    expect(within(panel).getByText('معاينة حية')).toBeInTheDocument();
    expect(panel.querySelector('.rt-anim iframe')).toBeTruthy();

    fireEvent.change(within(panel).getByLabelText('HTML'), { target: { value: '<p class="demo">مرحبا</p>' } });
    fireEvent.change(within(panel).getByLabelText('CSS'), { target: { value: '.demo { animation: fade 1s; }' } });
    fireEvent.change(within(panel).getByLabelText('JavaScript'), { target: { value: 'console.log("hi");' } });
    const loop = within(panel).getByLabelText(/Loop/);
    expect(loop).toBeChecked();
    fireEvent.click(loop);
    expect(loop).not.toBeChecked();
    fireEvent.click(within(panel).getByRole('button', { name: /إضافة Animation إلى الشرح/ }));

    let body = screen.getByTestId('body-out').textContent;
    expect(body).toContain(':::animation');
    expect(findAnimationBlocks(body)).toHaveLength(1);
    expect(findAnimationBlocks(body)[0].data).toEqual({
      html: '<p class="demo">مرحبا</p>',
      css: '.demo { animation: fade 1s; }',
      js: 'console.log("hi");',
      loop: false,
    });
    expect(within(panel).getByText('الرسوم المتحركة في الشرح (1)')).toBeInTheDocument();
    expect(within(panel).getByText('Animation 1 — بدون تكرار')).toBeInTheDocument();
    expect(panel.querySelector('.rt-anim iframe').getAttribute('srcdoc')).toContain('مرحبا');

    // Edit the existing block from the list.
    fireEvent.click(within(panel).getByRole('button', { name: 'تعديل Animation 1' }));
    expect(within(panel).getByText('تعديل Animation 1')).toBeInTheDocument();
    fireEvent.change(within(panel).getByLabelText('HTML'), { target: { value: '<p class="demo">معدل</p>' } });
    fireEvent.click(within(panel).getByRole('button', { name: /حفظ تعديل Animation/ }));
    body = screen.getByTestId('body-out').textContent;
    expect(findAnimationBlocks(body)).toHaveLength(1);
    expect(findAnimationBlocks(body)[0].data.html).toBe('<p class="demo">معدل</p>');
    expect(within(panel).getByText('تم حفظ تعديل الرسم المتحرك.')).toBeInTheDocument();

    // Delete the block entirely.
    fireEvent.click(within(panel).getByRole('button', { name: 'حذف Animation 1' }));
    body = screen.getByTestId('body-out').textContent;
    expect(body).toBe('');
    expect(findAnimationBlocks(body)).toHaveLength(0);
    expect(within(panel).queryByText(/الرسوم المتحركة في الشرح/)).toBeNull();
    expect(within(panel).getByText('تم حذف الرسم المتحرك من الشرح.')).toBeInTheDocument();
    unmount();
  });
});
