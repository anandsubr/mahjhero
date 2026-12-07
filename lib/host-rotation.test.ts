import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import { GENERIC_ERROR } from './constants';
import {
  defaultPlaceName,
  fetchHostAskTarget,
  joinHostRotation,
  leaveHostRotation,
  moveInHostRotation,
  removeFromHostRotation,
  setHostsRotate,
  updateMyHomePlace,
} from './host-rotation';

const place = { name: 'Carol’s place', address: '1 Main St', locality: 'Suwanee' };

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('host rotation wrappers', () => {
  it('call each RPC with the exact argument names', async () => {
    expect(await setHostsRotate('c1', true)).toEqual({ error: null });
    expect(rpc).toHaveBeenLastCalledWith('set_hosts_rotate', { target_club: 'c1', enabled: true });

    await joinHostRotation('c1', place);
    expect(rpc).toHaveBeenLastCalledWith('join_host_rotation', {
      target_club: 'c1',
      place_name: place.name,
      address_line: '1 Main St',
      locality: 'Suwanee',
    });

    await updateMyHomePlace('c1', place);
    expect(rpc).toHaveBeenLastCalledWith('update_my_home_place', {
      target_club: 'c1',
      place_name: place.name,
      address_line: '1 Main St',
      locality: 'Suwanee',
    });

    await leaveHostRotation('c1');
    expect(rpc).toHaveBeenLastCalledWith('leave_host_rotation', { target_club: 'c1' });

    await removeFromHostRotation('c1', 'p2');
    expect(rpc).toHaveBeenLastCalledWith('remove_from_host_rotation', {
      target_club: 'c1',
      target_profile: 'p2',
    });

    await moveInHostRotation('c1', 'p2', 1);
    expect(rpc).toHaveBeenLastCalledWith('move_in_host_rotation', {
      target_club: 'c1',
      target_profile: 'p2',
      new_position: 1,
    });
  });

  it('maps RPC error codes to readable messages', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'already' } });
    expect((await joinHostRotation('c1', place)).error).toMatch(/already in the rotation/);
    rpc.mockResolvedValue({ data: null, error: { code: 'P0002', message: 'x' } });
    expect((await removeFromHostRotation('c1', 'p2')).error).toMatch(/isn't in the rotation/);
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'x' } });
    expect((await setHostsRotate('c1', true)).error).toMatch(/can't change/);
    rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'x' } });
    expect((await moveInHostRotation('c1', 'p2', 9)).error).toMatch(/Check your place details/);
  });

  it('falls back to the generic error, and never throws', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } });
    expect((await leaveHostRotation('c1')).error).toBe(GENERIC_ERROR);
    rpc.mockRejectedValue(new Error('offline'));
    expect((await leaveHostRotation('c1')).error).toBe(GENERIC_ERROR);
  });
});

describe('fetchHostAskTarget', () => {
  it('returns the game id the group may ask on', async () => {
    rpc.mockResolvedValue({ data: 'event-1', error: null });
    expect(await fetchHostAskTarget('c1')).toBe('event-1');
    expect(rpc).toHaveBeenLastCalledWith('host_ask_target', { target_club: 'c1' });
  });

  it('is null when there is none, on error, and never throws', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchHostAskTarget('c1')).toBeNull();
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } });
    expect(await fetchHostAskTarget('c1')).toBeNull();
    rpc.mockRejectedValue(new Error('offline'));
    expect(await fetchHostAskTarget('c1')).toBeNull();
  });
});

describe('defaultPlaceName', () => {
  it('uses the first name, or a neutral fallback', () => {
    expect(defaultPlaceName('Carol Smith')).toBe("Carol's place");
    expect(defaultPlaceName(null)).toBe('My place');
    expect(defaultPlaceName('  ')).toBe('My place');
  });
});
