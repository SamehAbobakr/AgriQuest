import { buildSrcSet, getImageMeta } from '../lib/images';

// Responsive image: AVIF → WebP → original fallback URL.
// For local static photos listed in imageManifest.json it adds srcset/sizes plus width/height (no layout shift);
// any other URL (R2 uploads, avatars, SVGs, external images) renders as a plain <img> with the same behavior.
// `priority` marks above-the-fold images: eager loading + fetchpriority=high. Everything else lazy-loads.
export default function ResponsiveImage({
  src, alt = '', className = '', sizes = '(max-width: 900px) 100vw, 800px',
  priority = false, loading, decoding, width, height, ...rest
}) {
  const meta = getImageMeta(src);
  if (!meta) {
    return <img {...rest} src={src} alt={alt} className={className} width={width} height={height}
      loading={priority ? 'eager' : (loading || 'lazy')} decoding={decoding || 'async'}
      {...(priority ? { fetchpriority: 'high' } : {})} />;
  }
  const webp = buildSrcSet(src, meta.widths, 'webp');
  const avif = meta.avif?.length ? buildSrcSet(src, meta.avif, 'avif') : '';
  return (
    <picture>
      {avif && <source type="image/avif" srcSet={avif} sizes={sizes} />}
      <source type="image/webp" srcSet={webp} sizes={sizes} />
      <img {...rest} src={src} alt={alt} className={className}
        width={width ?? meta.w} height={height ?? meta.h}
        loading={loading || (priority ? 'eager' : 'lazy')} decoding={decoding || 'async'}
        {...(priority ? { fetchpriority: 'high' } : {})} />
    </picture>
  );
}
