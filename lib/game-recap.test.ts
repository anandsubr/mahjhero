import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
const getSignedUrls = vi.fn();
vi.mock('./attachments', () => ({ getSignedUrls: (...args: unknown[]) => getSignedUrls(...args) }));
const getMediaUrls = vi.fn();
vi.mock('./club-media', () => ({ getMediaUrls: (...args: unknown[]) => getMediaUrls(...args) }));

import { optionDateLabel } from './date-poll';
import { fetchGameRecap, nextGameLine, recapPhotoUrl, winLine } from './game-recap';

beforeEach(() => {
  rpc.mockReset();
  getSignedUrls.mockReset();
  getMediaUrls.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('fetchGameRecap', () => {
  it('maps rpc json to GameRecap', async () => {
    rpc.mockResolvedValue({
      data: {
        event_id: 'e1',
        club_id: 'c1',
        timezone: 'America/New_York',
        milestones: ["The group's 10th game!"],
        winners: [{ name: 'Priya', wins: 2 }],
        photo: { bucket: 'club-media', path: 'c1/p.jpg' },
        next_game: { id: 'e2', starts_at: '2026-12-13T00:00:00Z', host_name: 'Bea' },
      },
      error: null,
    });
    await expect(fetchGameRecap('e1')).resolves.toEqual({
      eventId: 'e1',
      clubId: 'c1',
      timezone: 'America/New_York',
      milestones: ["The group's 10th game!"],
      winners: [{ name: 'Priya', wins: 2 }],
      photo: { bucket: 'club-media', path: 'c1/p.jpg' },
      nextGame: { id: 'e2', startsAt: '2026-12-13T00:00:00Z', hostName: 'Bea' },
    });
    expect(rpc).toHaveBeenCalledWith('game_recap', { target_event: 'e1' });
  });

  it('maps missing lists and a null next game and photo', async () => {
    rpc.mockResolvedValue({
      data: { event_id: 'e1', club_id: 'c1', timezone: 'UTC', milestones: null, winners: null, photo: null, next_game: null },
      error: null,
    });
    const recap = await fetchGameRecap('e1');
    expect(recap).toMatchObject({ milestones: [], winners: [], photo: null, nextGame: null });
  });

  it('returns null for null rpc', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(fetchGameRecap('e1')).resolves.toBeNull();
  });

  it("returns 'error' on rpc error", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(fetchGameRecap('e1')).resolves.toBe('error');
    rpc.mockRejectedValue(new Error('network'));
    await expect(fetchGameRecap('e1')).resolves.toBe('error');
  });
});

describe('winLine', () => {
  it('winLine singular and plural', () => {
    expect(winLine('Priya', 1)).toBe('Priya · 1 win');
    expect(winLine('Priya', 3)).toBe('Priya · 3 wins');
  });
});

describe('nextGameLine', () => {
  it('nextGameLine with and without host', () => {
    const at = '2026-12-13T00:00:00Z';
    const date = optionDateLabel(at, 'America/New_York');
    expect(nextGameLine(at, 'America/New_York', 'Bea')).toBe(`${date} · Bea's hosting`);
    expect(nextGameLine(at, 'America/New_York', null)).toBe(`${date} · No host yet`);
  });
});

describe('recapPhotoUrl', () => {
  it('signs through the helper for each bucket, and a failed sign is null', async () => {
    getSignedUrls.mockResolvedValue({ 'm/a.jpg': 'https://signed/a' });
    await expect(recapPhotoUrl({ bucket: 'message-images', path: 'm/a.jpg' })).resolves.toBe('https://signed/a');
    getMediaUrls.mockResolvedValue({ 'c/b.jpg': 'https://signed/b' });
    await expect(recapPhotoUrl({ bucket: 'club-media', path: 'c/b.jpg' })).resolves.toBe('https://signed/b');
    getMediaUrls.mockResolvedValue({});
    await expect(recapPhotoUrl({ bucket: 'club-media', path: 'c/b.jpg' })).resolves.toBeNull();
    getSignedUrls.mockRejectedValue(new Error('boom'));
    await expect(recapPhotoUrl({ bucket: 'message-images', path: 'm/a.jpg' })).resolves.toBeNull();
  });
});
