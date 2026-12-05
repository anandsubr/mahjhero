import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const fetchRoster = vi.fn();
const rows = vi.fn();
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    from: () => ({
      select: () => ({ eq: () => ({ order: () => rows() }) }),
    }),
  },
}));
vi.mock('./clubs', () => ({ fetchRoster: (...args: unknown[]) => fetchRoster(...args) }));

import { GENERIC_ERROR } from './constants';
import {
  claimStandingSeat,
  fetchStandingSeats,
  releaseStandingSeat,
  standingSeatLabel,
} from './standing-seats';

beforeEach(() => {
  rpc.mockReset();
  fetchRoster.mockReset();
  rows.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('claimStandingSeat', () => {
  it('calls claim_standing_seat with target_series and returns the counts', async () => {
    rpc.mockResolvedValue({ data: { booked: 3, waitlisted: 1 }, error: null });
    expect(await claimStandingSeat('s1')).toEqual({ error: null, booked: 3, waitlisted: 1 });
    expect(rpc).toHaveBeenCalledWith('claim_standing_seat', { target_series: 's1' });
  });

  it.each([
    ['standing seats full', 'Standing seats are full.'],
    ['invite_only', "This game is invite-only, so seats can't be held."],
    ['this series has ended', 'This series has ended.'],
  ])('maps %s', async (message, expected) => {
    rpc.mockResolvedValue({ data: null, error: { code: '23514', message } });
    expect(await claimStandingSeat('s1')).toEqual({ error: expected, booked: 0, waitlisted: 0 });
  });

  it('falls back to the generic error', async () => {
    rpc.mockRejectedValue(new Error('boom'));
    expect((await claimStandingSeat('s1')).error).toBe(GENERIC_ERROR);
  });
});

describe('releaseStandingSeat', () => {
  it('passes a null target_profile for my own seat', async () => {
    rpc.mockResolvedValue({ data: { cancelled: 2 }, error: null });
    expect(await releaseStandingSeat('s1')).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('release_standing_seat', { target_series: 's1', target_profile: null });
  });

  it('passes the target_profile when an organizer releases someone', async () => {
    rpc.mockResolvedValue({ data: { cancelled: 0 }, error: null });
    await releaseStandingSeat('s1', 'p2');
    expect(rpc).toHaveBeenCalledWith('release_standing_seat', { target_series: 's1', target_profile: 'p2' });
  });

  it('returns a readable error', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'not a member of this club' } });
    expect((await releaseStandingSeat('s1')).error).toBe("You can't change standing seats here.");
  });
});

describe('fetchStandingSeats', () => {
  it('names holders from the roster and reads the limit', async () => {
    rows.mockResolvedValue({ data: [{ profile_id: 'p1' }, { profile_id: 'p9' }], error: null });
    fetchRoster.mockResolvedValue([{ profile_id: 'p1', display_name: 'Carol Smith' }]);
    rpc.mockResolvedValue({ data: 4, error: null });
    expect(await fetchStandingSeats('s1', 'c1')).toEqual({
      holders: [
        { profileId: 'p1', name: 'Carol Smith' },
        { profileId: 'p9', name: 'Member' },
      ],
      limit: 4,
    });
    expect(rpc).toHaveBeenCalledWith('standing_seat_limit', { target_series: 's1' });
  });

  it('treats a null limit as unlimited and a failed read as null', async () => {
    rows.mockResolvedValue({ data: [], error: null });
    fetchRoster.mockResolvedValue([]);
    rpc.mockResolvedValue({ data: null, error: null });
    expect((await fetchStandingSeats('s1', 'c1'))?.limit).toBeNull();
    rows.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await fetchStandingSeats('s1', 'c1')).toBeNull();
  });
});

describe('standingSeatLabel', () => {
  it('follows the series frequency', () => {
    expect(standingSeatLabel('weekly')).toBe('Hold my seat every week');
    expect(standingSeatLabel('biweekly')).toBe('Hold my seat every other week');
    expect(standingSeatLabel('monthly_nth_weekday')).toBe('Hold my seat every month');
  });
});
