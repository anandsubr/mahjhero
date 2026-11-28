import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const single = vi.fn();
const eq = vi.fn(() => ({ single }));
const select = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ select }));
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: (...a: unknown[]) => (from as (...x: unknown[]) => unknown)(...a),
  },
}));

import { fetchClubTheme, setClubTheme } from './club-theme';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('fetchClubTheme', () => {
  it("reads the group's theme_id", async () => {
    single.mockResolvedValue({ data: { theme_id: 'dottie' }, error: null });
    expect(await fetchClubTheme('c1')).toBe('dottie');
    expect(from).toHaveBeenCalledWith('clubs');
    expect(select).toHaveBeenCalledWith('theme_id');
    expect(eq).toHaveBeenCalledWith('id', 'c1');
  });

  it('is null for no theme, an unknown one, or a failed read', async () => {
    single.mockResolvedValue({ data: { theme_id: null }, error: null });
    expect(await fetchClubTheme('c1')).toBeNull();
    single.mockResolvedValue({ data: { theme_id: 'not-a-theme' }, error: null });
    expect(await fetchClubTheme('c1')).toBeNull();
    single.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await fetchClubTheme('c1')).toBeNull();
    single.mockRejectedValue(new Error('offline'));
    expect(await fetchClubTheme('c1')).toBeNull();
  });
});

describe('setClubTheme', () => {
  it('calls set_club_theme, with an empty string to clear', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await setClubTheme('c1', 'jade')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('set_club_theme', { target_club: 'c1', theme: 'jade' });
    expect(await setClubTheme('c1', null)).toBe(true);
    expect(rpc).toHaveBeenLastCalledWith('set_club_theme', { target_club: 'c1', theme: '' });
  });

  it('is false when the RPC refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not an organizer' } });
    expect(await setClubTheme('c1', 'jade')).toBe(false);
  });
});
