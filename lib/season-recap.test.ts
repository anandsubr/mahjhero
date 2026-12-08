import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

import { fetchSeasonRecap, recapHeading, statLines } from './season-recap';
import type { SeasonRecap } from './season-recap';

beforeEach(() => {
  rpc.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const base: SeasonRecap = {
  id: 's1',
  clubId: 'c1',
  kind: 'season',
  label: 'Fall 2026',
  stats: { games: 12, winners: 4, newMembers: 3, mostHosted: { names: ['Ana'], count: 5 }, photos: [] },
};

describe('statLines', () => {
  it('singulars, plurals, omissions', () => {
    expect(statLines(base.stats)).toEqual([
      '12 games played',
      '4 different winners',
      '3 new members',
      'Most hosted: Ana (5)',
    ]);
    expect(
      statLines({ ...base.stats, games: 1, winners: 1, newMembers: 1, mostHosted: { names: ['Ana', 'Bea'], count: 2 } }),
    ).toEqual(['1 game played', '1 winner', '1 new member', 'Most hosted: Ana and Bea (2 each)']);
    expect(statLines({ ...base.stats, games: 0, winners: 0, newMembers: 0, mostHosted: null })).toEqual([
      '0 games played',
    ]);
  });
});

describe('recapHeading', () => {
  it('season and year', () => {
    expect(recapHeading(base)).toEqual({ title: 'Fall 2026 recap', subline: null });
    expect(recapHeading({ ...base, kind: 'year', label: 'Your year of mahj' })).toEqual({
      title: 'Your year of mahj',
      subline: 'Before the new card comes out',
    });
  });
});

describe('fetchSeasonRecap', () => {
  it('maps json / null / error', async () => {
    rpc.mockResolvedValue({
      data: {
        id: 's1',
        club_id: 'c1',
        kind: 'season',
        label: 'Fall 2026',
        stats: {
          games: 12,
          winners: 4,
          new_members: 3,
          most_hosted: { names: ['Ana'], count: 5 },
          photos: [{ bucket: 'club-media', path: 'c1/p.jpg' }],
        },
      },
      error: null,
    });
    await expect(fetchSeasonRecap('c1')).resolves.toEqual({
      id: 's1',
      clubId: 'c1',
      kind: 'season',
      label: 'Fall 2026',
      stats: {
        games: 12,
        winners: 4,
        newMembers: 3,
        mostHosted: { names: ['Ana'], count: 5 },
        photos: [{ bucket: 'club-media', path: 'c1/p.jpg' }],
      },
    });
    expect(rpc).toHaveBeenCalledWith('season_recap_latest', { target_club: 'c1' });

    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchSeasonRecap('c1')).resolves.toBeNull();

    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(fetchSeasonRecap('c1')).resolves.toBe('error');
    rpc.mockRejectedValue(new Error('net'));
    await expect(fetchSeasonRecap('c1')).resolves.toBe('error');
  });

  it('defaults missing stats', async () => {
    rpc.mockResolvedValue({ data: { id: 's1', club_id: 'c1', kind: 'year', label: 'x', stats: {} }, error: null });
    await expect(fetchSeasonRecap('c1')).resolves.toMatchObject({
      stats: { games: 0, winners: 0, newMembers: 0, mostHosted: null, photos: [] },
    });
  });
});
