# Image optimization system

AgriQuest serves every local photo in three formats from the same static folder:

| File | Purpose |
| --- | --- |
| `/labs/foo.jpg` (unchanged URL) | Optimized original-format fallback. **Never changes the URL stored in Supabase.** |
| `/labs/foo-<w>.webp` | Responsive WebP variant (`w` = 320 / 480 / 640 / 800 / 960 / 1200 / source width). |
| `/labs/foo-<w>.avif` | Responsive AVIF variant, generated only when it is ≥8% smaller than the WebP variant. |

SVG illustrations (`greenhouse.svg`, `water-pump-station-diagram.svg`, `room-banner.svg`) are kept as vector files and never converted.

## How the app consumes them

- `src/components/ResponsiveImage.jsx` renders `<picture>` with AVIF → WebP → original fallback, `srcset`/`sizes`, intrinsic `width`/`height` (prevents layout shift), and `loading="lazy" decoding="async"` by default. `priority` marks above-the-fold images (`loading="eager"`, `fetchpriority="high"`; used on `/auth-farm.jpg`).
- Local metadata comes from `src/lib/imageManifest.json` (generated). Remote/R2 URLs, avatars and SVGs simply render as a normal `<img>` with the same lazy behavior.
- `ZoomImage` (rich-text tasks, room task images), `Thumb` (covers: rooms, modules, paths, dashboard, leaderboard), the camera labs (engine, tractor, livestock, factory tour, widgets), and the login visual all use `ResponsiveImage`.
- `Thumb` falls back to the generated AgriQuest tile when a remote cover fails to load.
- `picture { display: contents }` in `src/styles.css` keeps existing `>` child selectors (`.tlab-photo > img`, `.auth-visual > img`, `.rm-card > .thumb`) targeting the `<img>`.

## Adding or replacing images later

1. Put the file in `public/labs/`, `public/modules/` (or replace `public/auth-farm.jpg`). Use the **original** file; the optimizer keeps its own backup under `artifacts/image-originals/` (not committed).
2. Run:

```bash
npm run images:optimize
```

The script (`scripts/optimize-images.mjs`, powered by `sharp`):

- backs up untouched originals to `artifacts/image-originals/`;
- rewrites the original path in place as an optimized fallback (JPEG q72 progressive for labs, q74 modules, PNG palette for PNGs; max 1280px side for labs);
- emits WebP + AVIF width variants and prunes stale variants;
- updates `src/lib/imageManifest.json`, `scripts/image-optimization-state.json` (hashes + sizes, committed so fresh clones skip recompression) and `artifacts/image-optimization-report.json`;
- is idempotent: unchanged images are skipped; replacing an image or changing settings re-derives outputs from the backup.

3. Verify in CI/local:

```bash
npm run images:check
```

`tests/unit/images.test.jsx` also fails if a local raster image is missing its manifest entry, state entry or any variant file.

## Cloudflare R2 uploads

- `functions/api/upload.js` writes every uploaded object with `Cache-Control: public, max-age=31536000, immutable` (keys contain a random UUID and are never overwritten) and accepts PNG / JPEG / WebP / AVIF up to 5 MB (1 MB for avatars).
- `src/lib/upload.js` optimizes uploads in the browser first: raster images are downscaled to max 1920px and re-encoded as WebP (q0.82) whenever that is smaller; SVG/GIF and already-small WebP are sent untouched. Existing R2 URLs and objects are not modified.
- `public/_headers` caches `/labs/*` and `/modules/*` (fallbacks and variants) for 7 days with `stale-while-revalidate=86400`, and root images for a day.

## Commands

| Command | What it does |
| --- | --- |
| `npm run images:optimize` | Optimize new/changed images and refresh manifest + report |
| `npm run images:check` | Fail if a raster image is not optimized or a variant is missing |
