# AgriQuest — Dependency Inventory

**Date:** 2026-12-17
**Commands:** `npm ls --depth=0`, `npm audit`, `npm outdated` (raw outputs: `artifacts/npm-outdated.txt`,
`artifacts/npm-audit.txt`, initial audit snapshot `artifacts/npm-audit-initial.json`).
**Node used for validation:** v26.14.0 (scripts target Node ≥ 20; Vite 6 requires Node ≥ 18).
**Package manager:** npm with `package-lock.json` committed.

---

## 1. Production dependencies (`dependencies`)

| Package | Declared range | Installed | Purpose | Notes |
|---|---|---|---|---|
| `@supabase/supabase-js` | `^2.45.0` | 2.120.0 | PostgREST / GoTrue client | Patch 2.120.1 available (not taken automatically) |
| `lucide-react` | `^0.383.0` | 0.383.0 | Icons (chunked as `vendor-icons`) | Latest major 1.94.0 — **not** upgraded (breaking icon API changes possible) |
| `qrcode` | `^1.5.4` | 1.5.4 | Certificate QR code | Lazy-loaded only where needed |
| `react` | `^18.3.1` | 18.3.1 | UI runtime | React 19 is latest — **not** upgraded during a performance mission |
| `react-dom` | `^18.3.1` | 18.3.1 | DOM renderer | same |
| `react-router-dom` | `^7.18.7` | 7.18.7 | Routing | Patch 7.18.8 available |

**Vulnerabilities in production dependencies: 0.**

No runtime dependency was added, removed or upgraded in this mission.

---

## 2. Development dependencies (`devDependencies`)

| Package | Declared range | Installed | Added/changed this mission | Purpose |
|---|---|---|---|---|
| `vite` | `^6.4.6` | 6.4.6 | pre-existing | Build/dev server |
| `@vitejs/plugin-react` | `^4.7.0` | 4.7.0 | pre-existing | React plugin for Vite/Vitest |
| `vitest` | `^5.1.2` | 5.1.2 | **added** | Unit test runner (`npm test`) |
| `@testing-library/react` | `^16.3.3` | 16.3.3 | **added** | Component tests (Leaderboard, AuthContext) |
| `@testing-library/dom` | `^10.4.2` | 10.4.2 | **added** | Peer of Testing Library / query utilities |
| `@testing-library/jest-dom` | `^8.0.0` | 8.0.0 | **added** | DOM matchers (`toBeInTheDocument`, etc.) |
| `jsdom` | `^31.3.0` | 31.3.0 | **added** | DOM environment for Vitest |
| `eslint` | `^9.39.5` | 9.39.5 | **added** | Linter (`npm run lint`), flat config |
| `@eslint/js` | `^9.39.5` | 9.39.5 | **added** | ESLint recommended rules |
| `globals` | `^17.15.0` | 17.15.0 | **added** | Browser/Node globals for ESLint |
| `eslint-plugin-react-hooks` | `^7.1.1` | 7.1.1 | **added** | `rules-of-hooks` (error) + `exhaustive-deps` (warn) only — v7's React Compiler rules are not enabled because the codebase is React 18 |
| `eslint-plugin-react-refresh` | `^0.5.8` | 0.5.8 | **removed** (cleanup) | Added during this mission, then removed in the cleanup campaign because its only rule was disabled |
| `prettier` | `^3.10.3` | 3.10.3 | **added** | Formatter config only (`.prettierrc.json`); not enforced in scripts |
| `typescript` | `^7.0.2` | 7.0.2 | **added** | `npm run typecheck` (`tsc -p tsconfig.json`, `allowJs`, `checkJs:false`, `noEmit`) — syntax/import-resolution gate for the JS codebase |
| `rollup-plugin-visualizer` | `^7.3.0` | 7.3.0 | **added** | `npm run analyze` treemap → `artifacts/bundle-stats.html`; not loaded in normal builds |
| `@electric-sql/pglite` | `^0.6.3` | 0.6.3 | **added** | In-process Postgres used to validate migrations 001–036 (`npm run test:db`) |
| `@playwright/test` | `^1.66.0` | 1.66.0 | **removed** (cleanup) | Pre-existing but unused (no Playwright specs in the repo); removed in the cleanup campaign |

**Vulnerabilities in dev dependencies: 0.**

Installer note: `npm install` prints an `esbuild` postinstall allow-scripts warning on this npm configuration; the
build works because the esbuild binary is already resolvable. No script allow-list change was made.

---

## 3. `npm audit`

```
found 0 vulnerabilities
```

Initial snapshot taken at the start of the mission is preserved as `artifacts/npm-audit-initial.json`; final result
in `artifacts/npm-audit.txt`.

---

## 4. Outdated packages (`npm outdated`, 2026-12-17)

| Package | Current | Wanted | Latest | Decision |
|---|---|---|---|---|
| `@supabase/supabase-js` | 2.120.0 | 2.120.1 | 2.120.1 | Patch available; optional low-risk bump in a separate change |
| `react-router-dom` | 7.18.7 | 7.18.8 | 7.18.8 | Patch available; optional separate bump |
| `react` / `react-dom` | 18.3.1 | 18.3.1 | 19.3.1 | Major — defer (React 19 migration not in scope) |
| `vite` | 6.4.6 | 6.4.6 | 8.4.4 | Major — defer (config/plugin ecosystem upgrade) |
| `@vitejs/plugin-react` | 4.7.0 | 4.7.0 | 6.3.1 | Major — defer with Vite |
| `lucide-react` | 0.383.0 | 0.383.0 | 1.94.0 | Major — defer (icon set/API changes, bundle impact must be re-measured) |
| `eslint` / `@eslint/js` | 9.39.5 | 9.39.5 | 10.x | Major — defer until plugin ecosystem (react-hooks) supports v10 |

No major upgrade was attempted during a performance mission to avoid mixing behavioural risk with performance
changes. All new dev tooling is pinned by `package-lock.json`.

---

## 5. Non-npm / external tooling and services (not installed here)

| Tool / service | Where | Status |
|---|---|---|
| k6 | binary, operator machine | Not installed in this environment; suite authored but not executed. Install from k6.io, or via a package manager; `K6_BIN` can point to a custom path |
| Cloudflare Workers / Wrangler | Worker + Static Assets hosting / local dev (`npm run deploy`, `npm run cf:dev`) | `wrangler@^4.177.0` added as a devDependency; config in `wrangler.jsonc`, entry in `worker.js` |
| Supabase project (Postgres, PostgREST, GoTrue, Storage/R2) | `https://<ref>.supabase.co` | Existing project; only anon/publishable key in `.env` |
| Cloudflare R2 bucket `agriquest` (`MEDIA`) | Worker R2 binding in `wrangler.jsonc` | Existing bucket; binding preserved |
| Google Fonts | `index.html` | Third-party stylesheet, now loaded non-blocking; self-hosting is an optional future improvement |

---

## 6. Bundle impact of dependency choices

Bundle chunking (`vite.config.js`) is unchanged from the start of the mission: `vendor-react` (React, ReactDOM,
React Router), `vendor-supabase`, `vendor-icons` (lucide-react), lazy route/lab chunks, `qrcode` stays in the lazy
chunk that imports it. Added tooling is dev-only and not shipped (Vitest, PGlite, ESLint, TypeScript, visualizer).
Final sizes are recorded in `artifacts/build-after.txt` and visualised in `artifacts/bundle-stats.html`.

---

## 7. Inventory summary

* **6** production dependencies (unchanged), **17** dev dependencies (**14 added** this mission + 3 pre-existing:
  `vite`, `@vitejs/plugin-react`; the unused `@playwright/test` was removed in the cleanup campaign).
* **0** known vulnerabilities before and after.
* Lockfile updated and consistent (`npm ls --depth=0` clean).
* Reproducible install: `npm ci` (uses `package-lock.json`).
