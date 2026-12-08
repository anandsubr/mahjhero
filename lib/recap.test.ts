import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'web' }));
const share = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({
  Platform: platform,
  Linking: { openURL: (...a: unknown[]) => share(...a) },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const invoke = vi.fn();
vi.mock('./supabase', () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
}));

import {
  canShareImage,
  fetchGameRecapKey,
  fetchRecapKey,
  fetchSeasonRecapKey,
  GAME_RECAP_FILE_NAME,
  gameRecapImageUrl,
  recapImageUrl,
  SEASON_RECAP_FILE_NAME,
  seasonRecapImageUrl,
  shareRecap,
} from './recap';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const ORIGIN = window.location.origin;

beforeEach(() => {
  vi.clearAllMocks();
  platform.OS = 'web';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('recapImageUrl', () => {
  it('carries a guest secret as r', () => {
    expect(recapImageUrl(TOKEN, { secret: 's'.repeat(32) })).toBe(
      `${ORIGIN}/api/recap/${TOKEN}?r=${'s'.repeat(32)}`,
    );
  });
  it('carries a recap key as k', () => {
    expect(recapImageUrl(TOKEN, { key: 'k'.repeat(32) })).toBe(`${ORIGIN}/api/recap/${TOKEN}?k=${'k'.repeat(32)}`);
  });
  it('prefers the secret and encodes the token', () => {
    expect(recapImageUrl('a b', { secret: 'x', key: 'y' })).toBe(`${ORIGIN}/api/recap/a%20b?r=x`);
  });
});

describe('gameRecapImageUrl', () => {
  it('builds /api/recap/game/<id>?k=', () => {
    const id = '9e000000-0000-0000-0000-0000000004a1';
    expect(gameRecapImageUrl(id, 'k'.repeat(32))).toBe(`${ORIGIN}/api/recap/game/${id}?k=${'k'.repeat(32)}`);
  });
  it('encodes the id and key', () => {
    expect(gameRecapImageUrl('a b', 'x+y')).toBe(`${ORIGIN}/api/recap/game/a%20b?k=x%2By`);
  });
});

describe('seasonRecapImageUrl', () => {
  it('builds /api/recap/season/<id>?k=', () => {
    const id = '5ea50000-0000-0000-0000-0000000006a1';
    expect(seasonRecapImageUrl(id, 'k'.repeat(32))).toBe(`${ORIGIN}/api/recap/season/${id}?k=${'k'.repeat(32)}`);
  });
  it('encodes the id and key', () => {
    expect(seasonRecapImageUrl('a b', 'x+y')).toBe(`${ORIGIN}/api/recap/season/a%20b?k=x%2By`);
  });
  it('names the shared file', () => {
    expect(SEASON_RECAP_FILE_NAME).toBe('season-recap.png');
  });
});

describe('fetchSeasonRecapKey', () => {
  const id = '5ea50000-0000-0000-0000-0000000006a1';
  it('posts the season_key action with the session and returns the key', async () => {
    invoke.mockResolvedValue({ data: { key: 'k'.repeat(32) }, error: null });
    expect(await fetchSeasonRecapKey(id)).toBe('k'.repeat(32));
    expect(invoke).toHaveBeenCalledWith('night-recap', { method: 'POST', body: { action: 'season_key', season: id } });
  });
  it('is null on a 403, quietly', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: { context: { status: 403 } } });
    expect(await fetchSeasonRecapKey(id)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
  it('is null when the call throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockRejectedValue(new Error('offline'));
    expect(await fetchSeasonRecapKey(id)).toBeNull();
  });
});

describe('fetchGameRecapKey', () => {
  const id = '9e000000-0000-0000-0000-0000000004a1';
  it('posts the game_key action with the session and returns the key', async () => {
    invoke.mockResolvedValue({ data: { key: 'k'.repeat(32) }, error: null });
    expect(await fetchGameRecapKey(id)).toBe('k'.repeat(32));
    expect(invoke).toHaveBeenCalledWith('night-recap', { method: 'POST', body: { action: 'game_key', event: id } });
  });
  it('is null on a 403, quietly', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: { context: { status: 403 } } });
    expect(await fetchGameRecapKey(id)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
  it('is null when the call throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockRejectedValue(new Error('offline'));
    expect(await fetchGameRecapKey(id)).toBeNull();
  });
});

describe('fetchRecapKey', () => {
  it('posts the key action with the session and returns the key', async () => {
    invoke.mockResolvedValue({ data: { key: 'k'.repeat(32) }, error: null });
    expect(await fetchRecapKey(TOKEN)).toBe('k'.repeat(32));
    expect(invoke).toHaveBeenCalledWith('night-recap', { method: 'POST', body: { action: 'key', token: TOKEN } });
  });
  it('is null on a 403, quietly', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: { context: { status: 403 } } });
    expect(await fetchRecapKey(TOKEN)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
  it('is null when the call throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockRejectedValue(new Error('offline'));
    expect(await fetchRecapKey(TOKEN)).toBeNull();
  });
});

describe('shareRecap on web', () => {
  const png = new Blob(['png'], { type: 'image/png' });

  it('shares the image file where the browser takes files', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => png }));
    const webShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: webShare, canShare: () => true });
    expect(canShareImage()).toBe(true);
    expect(await shareRecap('https://app/x.png', 'Friday Mahj')).toBe('shared');
    const arg = webShare.mock.calls[0][0] as { files: File[]; title: string };
    expect(arg.files[0].name).toBe('mahj-night-recap.png');
    expect(arg.title).toBe('Friday Mahj');
  });

  it('names the file it shares', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => png }));
    const webShare = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: webShare, canShare: () => true });
    expect(await shareRecap('https://app/x.png', 'Game recap', GAME_RECAP_FILE_NAME)).toBe('shared');
    expect((webShare.mock.calls[0][0] as { files: File[] }).files[0].name).toBe('game-recap.png');
  });

  it('treats closing the share sheet as cancelled', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => png }));
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(abort), canShare: () => true });
    expect(await shareRecap('https://app/x.png')).toBe('cancelled');
  });

  it('downloads the image where it cannot share files', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => png }));
    vi.stubGlobal('navigator', {});
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(canShareImage()).toBe(false);
    expect(await shareRecap('https://app/x.png')).toBe('saved');
    expect(click).toHaveBeenCalled();
  });

  it('fails when the image is not there', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    expect(await shareRecap('https://app/x.png')).toBe('failed');
  });
});

describe('shareRecap on native', () => {
  it('opens the image to save, and never shares its credentialed link', async () => {
    platform.OS = 'ios';
    share.mockResolvedValue(undefined);
    expect(canShareImage()).toBe(false);
    expect(await shareRecap('https://app/x.png?r=secret', 'T')).toBe('saved');
    expect(share).toHaveBeenCalledWith('https://app/x.png?r=secret');
  });
});
