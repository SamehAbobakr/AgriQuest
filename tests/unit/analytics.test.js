import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.hoisted(() => vi.fn(() => Promise.resolve({ error: null })));
vi.mock('../../src/lib/supabase', () => ({ supabase: { rpc } }));

import { captureAttribution, detectDevice, trackEvent, analyticsStatus } from '../../src/lib/analytics';

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('analytics', () => {
  it('captures UTM parameters and preserves them across navigation', () => {
    const first = captureAttribution('?utm_source=instagram&utm_medium=story&utm_campaign=winter_27', 'https://l.instagram.com/');
    expect(first.utm_source).toBe('instagram');
    expect(first.utm_medium).toBe('story');
    expect(first.utm_campaign).toBe('winter_27');

    // Subsequent page with no query string keeps the session attribution
    const next = captureAttribution('', '');
    expect(next.utm_source).toBe('instagram');
    expect(next.utm_campaign).toBe('winter_27');
  });

  it('classifies devices accurately', () => {
    expect(detectDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 390)).toBe('mobile');
    expect(detectDevice('Mozilla/5.0 (iPad; CPU OS 17_0)', 768)).toBe('tablet');
    expect(detectDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 1440)).toBe('desktop');
  });

  it('sends first-party track_event RPC cleanly and reports status', () => {
    expect(analyticsStatus().firstParty).toBe(true);
    trackEvent('sign_up', { method: 'email' }, '/login');
    expect(rpc).toHaveBeenCalledWith(
      'track_event',
      expect.objectContaining({
        p_event_name: 'sign_up',
        p_path: '/login',
        p_meta: { method: 'email' },
      })
    );
  });
});
