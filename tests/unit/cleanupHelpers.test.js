import { describe, it, expect, vi } from 'vitest';

const sb = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../../src/lib/supabase', () => ({ supabase: { from: sb.from } }));

import { unsaveRoom } from '../../src/lib/savedRooms.js';
import { isMissingFunctionError } from '../../src/lib/supabaseErrors.js';
import { clearLabItemFeedback } from '../../src/lib/labFeedback.js';

describe('isMissingFunctionError', () => {
  it('matches missing RPCs, missing relations and stale schema cache messages', () => {
    expect(isMissingFunctionError('Could not find the function public.rate_room in the schema cache')).toBe(true);
    expect(isMissingFunctionError('relation "saved_rooms" does not exist')).toBe(true);
    expect(isMissingFunctionError('schema cache updated')).toBe(true);
  });

  it('does not match regular errors or empty values', () => {
    expect(isMissingFunctionError('permission denied')).toBe(false);
    expect(isMissingFunctionError('')).toBe(false);
    expect(isMissingFunctionError(null)).toBe(false);
    expect(isMissingFunctionError(undefined)).toBe(false);
  });
});

describe('unsaveRoom', () => {
  it('removes the room optimistically and deletes the saved_rooms row', async () => {
    const eq = vi.fn(() => Promise.resolve({ error: null }));
    const del = vi.fn(() => ({ eq }));
    sb.from.mockReturnValue({ delete: del });
    const setSaved = vi.fn();

    await unsaveRoom('room-1', setSaved);

    expect(setSaved).toHaveBeenCalledTimes(1);
    const update = setSaved.mock.calls[0][0];
    expect(update([{ room_id: 'room-1' }, { room_id: 'room-2' }])).toEqual([{ room_id: 'room-2' }]);
    expect(update(null)).toEqual([]);
    expect(sb.from).toHaveBeenCalledWith('saved_rooms');
    expect(del).toHaveBeenCalledTimes(1);
    expect(eq).toHaveBeenCalledWith('room_id', 'room-1');
  });
});

describe('clearLabItemFeedback', () => {
  it('removes one or many item entries for a stage and clears that stage message', () => {
    let itemFb = { devices: { slot1: { ok: true }, slot2: { ok: false }, dev1: { ok: true } }, ip: { q1: { ok: true } } };
    let stageMsg = { devices: { ok: true, text: 'done' }, ip: { ok: true, text: 'done' } };
    const setItemFb = (fn) => { itemFb = fn(itemFb); };
    const setStageMsg = (fn) => { stageMsg = fn(stageMsg); };

    clearLabItemFeedback('devices', ['slot1', 'slot2'], setItemFb, setStageMsg);

    expect(Object.keys(itemFb.devices)).toEqual(['dev1']);
    expect(itemFb.ip).toEqual({ q1: { ok: true } });
    expect(stageMsg.devices).toBeNull();
    expect(stageMsg.ip).toEqual({ ok: true, text: 'done' });
  });

  it('keeps the same item state reference when nothing changes and handles a single id', () => {
    const original = { inspect: { p1: { ok: false } } };
    let itemFb = original;
    let stageMsg = { inspect: null };
    const setItemFb = (fn) => { itemFb = fn(itemFb); };
    const setStageMsg = (fn) => { stageMsg = fn(stageMsg); };

    clearLabItemFeedback('inspect', 'missing', setItemFb, setStageMsg);
    expect(itemFb).toBe(original);

    clearLabItemFeedback('inspect', 'p1', setItemFb, setStageMsg);
    expect(itemFb.inspect).toEqual({});
    expect(stageMsg.inspect).toBeNull();
  });
});
