import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' }, Share: { share: vi.fn() } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const rpc = vi.fn();
const invoke = vi.fn();
const single = vi.fn();
const from = vi.fn(() => ({ select: () => ({ eq: () => ({ single }) }) }));
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (...a: unknown[]) => (from as (...x: unknown[]) => unknown)(...a),
  },
}));

import {
  approveJoinRequest,
  declineJoinRequest,
  fetchGroupLinkPreview,
  fetchGroupLinkSettings,
  fetchJoinRequests,
  groupJoinUrl,
  joinGroupByLink,
  setClubArea,
  setLinkRequiresApproval,
  shareGroupLink,
} from './group-link';

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const PREVIEW = {
  name: 'Tuesday Tiles', host_first_name: 'Priya', rhythm: 'Tuesdays', area: 'Suwanee',
  member_count: 7, requires_approval: false,
};

beforeEach(() => vi.clearAllMocks());

describe('fetchGroupLinkPreview', () => {
  it('GETs the group-link function with the token', async () => {
    invoke.mockResolvedValue({ data: { group: PREVIEW }, error: null });
    expect(await fetchGroupLinkPreview(TOKEN)).toEqual({ group: PREVIEW, error: null });
    expect(invoke).toHaveBeenCalledWith(`group-link?token=${TOKEN}`, { method: 'GET' });
  });

  it('maps a 404 to not_found and anything else to failed', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
    expect((await fetchGroupLinkPreview(TOKEN)).error).toBe('not_found');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    invoke.mockResolvedValue({ data: null, error: { context: { status: 500 } } });
    expect((await fetchGroupLinkPreview(TOKEN)).error).toBe('failed');
  });
});

describe('joinGroupByLink', () => {
  it('returns the club and status', async () => {
    rpc.mockResolvedValue({ data: { club_id: 'c1', status: 'pending', already: false }, error: null });
    expect(await joinGroupByLink(TOKEN)).toEqual({ status: 'pending', clubId: 'c1', already: false });
    expect(rpc).toHaveBeenCalledWith('join_group_by_link', { token: TOKEN });
  });

  it('maps the SQL raises', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'removed_member' } });
    expect(await joinGroupByLink(TOKEN)).toEqual({ status: 'error', error: 'removed_member' });
    rpc.mockResolvedValue({ data: null, error: { message: 'not_found' } });
    expect(await joinGroupByLink(TOKEN)).toEqual({ status: 'error', error: 'not_found' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect(await joinGroupByLink(TOKEN)).toEqual({ status: 'error', error: 'failed' });
  });
});

describe('links', () => {
  it('builds /j/<token> on this site', () => {
    expect(groupJoinUrl(TOKEN)).toBe(`${window.location.origin}/j/${TOKEN}`);
  });

  it('copies the invite when there is no Web Share API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect(await shareGroupLink('Tuesday Tiles', TOKEN)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(
      `Join Tuesday Tiles on MahjHero: ${window.location.origin}/j/${TOKEN}`,
    );
  });
});

describe('organizer settings', () => {
  it('reads the link columns', async () => {
    single.mockResolvedValue({
      data: { link_token: TOKEN, link_enabled: true, link_requires_approval: true, area: null },
      error: null,
    });
    expect(await fetchGroupLinkSettings('c1')).toEqual({
      link_token: TOKEN, link_enabled: true, link_requires_approval: true, area: '',
    });
    expect(from).toHaveBeenCalledWith('clubs');
  });

  it('saves the area trimmed and capped at 40', async () => {
    rpc.mockResolvedValue({ error: null });
    expect(await setClubArea('c1', `  ${'x'.repeat(50)} `)).toBe(true);
    expect(rpc).toHaveBeenCalledWith('set_club_area', { target_club: 'c1', area_label: 'x'.repeat(40) });
  });

  it('sets the approval switch', async () => {
    rpc.mockResolvedValue({ error: null });
    expect(await setLinkRequiresApproval('c1', true)).toBe(true);
    expect(rpc).toHaveBeenCalledWith('set_club_link_requires_approval', { target_club: 'c1', required: true });
  });
});

describe('join requests', () => {
  it('lists, approves and declines', async () => {
    const rows = [{ profile_id: 'p1', display_name: 'Ana', requested_at: '2026-11-28T00:00:00Z' }];
    rpc.mockResolvedValueOnce({ data: rows, error: null });
    expect(await fetchJoinRequests('c1')).toEqual(rows);
    expect(rpc).toHaveBeenLastCalledWith('pending_join_requests', { target_club: 'c1' });

    rpc.mockResolvedValue({ error: null });
    await approveJoinRequest('c1', 'p1');
    expect(rpc).toHaveBeenLastCalledWith('answer_join_request', { target_club: 'c1', member: 'p1', approve: true });
    await declineJoinRequest('c1', 'p1');
    expect(rpc).toHaveBeenLastCalledWith('answer_join_request', { target_club: 'c1', member: 'p1', approve: false });
  });
});
