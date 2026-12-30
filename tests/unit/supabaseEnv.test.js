// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('Supabase Vite build variables', () => {
  it('throws a clear error naming missing variables without logging values', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    await expect(import('../../src/lib/supabase.js')).rejects.toThrow(/VITE_SUPABASE_URL/);
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    await expect(import('../../src/lib/supabase.js')).rejects.toThrow(/VITE_SUPABASE_ANON_KEY/);
  });

  it('trims and returns both variables when present', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', ' https://example.supabase.co ');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', ' anon-key ');
    const { validateSupabaseEnv } = await import('../../src/lib/supabase.js');
    expect(validateSupabaseEnv(' https://example.supabase.co ', ' anon-key ')).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'anon-key',
    });
    expect(() => validateSupabaseEnv('  ', 'key')).toThrow(/VITE_SUPABASE_URL/);
  });
});
