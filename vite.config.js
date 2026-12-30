import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';

// ملاحظة: ناتج البناء موزّع إلى chunks منفصلة: vendor-react (React/ReactDOM/Router)، vendor-supabase (عميل Supabase
// plus its small polyfills), vendor-icons (lucide-react), and every page/lab is already a dynamic import (lazyRetry),
// so its code is emitted as its own chunk and only downloaded when the page is visited.
// `npm run analyze` (vite build --mode analyze) writes artifacts/bundle-stats.html; normal builds skip the plugin.
function requireSupabaseEnvPlugin() {
  return {
    name: 'require-supabase-env',
    apply: 'build',
    configResolved(config) {
      const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
      const missing = required.filter((key) => !String(config.env[key] ?? '').trim());
      if (missing.length) {
        throw new Error(
          `Missing required Supabase build variable(s): ${missing.join(', ')}. ` +
          'Set them in Cloudflare Workers Builds -> Settings -> Build -> Build variables and secrets ' +
          '(or in .env locally), then rebuild.',
        );
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  envPrefix: 'VITE_',
  envDir: '.',
  plugins: [
    react(),
    requireSupabaseEnvPlugin(),
    mode === 'analyze' && visualizer({ filename: 'artifacts/bundle-stats.html', gzipSize: true, brotliSize: true, template: 'treemap' }),
  ].filter(Boolean),
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(id)) return 'vendor-react';
          if (id.includes('@supabase') || /node_modules\/(isows|ws)\//.test(id)) return 'vendor-supabase';
          if (id.includes('lucide-react')) return 'vendor-icons';
          return undefined; // qrcode ونحوه يبقى في chunk المكوّن الذي يستورده عبر dynamic import فقط عند الحاجة
        },
      },
    },
  },
}));
