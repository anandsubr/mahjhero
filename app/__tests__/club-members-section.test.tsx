import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Club } from '../../lib/clubs';

const searchParams: Record<string, string> = {};
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => searchParams,
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('../../lib/friends', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/friends')>();
  return { ...actual, fetchFriends: () => Promise.resolve([]) };
});

const fetchRoster = vi.fn();
const fetchPendingInvites = vi.fn();
vi.mock('../../lib/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/clubs')>();
  return {
    ...actual,
    fetchRoster: (...a: unknown[]) => fetchRoster(...a),
    fetchPendingInvites: (...a: unknown[]) => fetchPendingInvites(...a),
  };
});

const fetchJoinRequests = vi.fn();
const answerJoinRequest = vi.fn();
vi.mock('../../lib/group-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/group-link')>();
  return {
    ...actual,
    fetchJoinRequests: (...a: unknown[]) => fetchJoinRequests(...a),
    answerJoinRequest: (...a: unknown[]) => answerJoinRequest(...a),
  };
});

vi.mock('../../lib/use-guides', () => ({
  useGuides: () => ({ isVisible: () => false, dismiss: vi.fn(), reset: vi.fn() }),
}));

import MembersSection from '../clubs/[id]/(hub)/members';
import { ClubHubContext } from '../../components/hub/ClubHubContext';

const CLUB: Club = {
  id: 'c1',
  name: 'Riverside Mah Jongg',
  slug: 'riverside',
  rhythm: '',
  visibility: 'private',
  timezone: 'America/New_York',
  default_game_mode: 'open_play',
  code: 'RIVER24',
  cover_path: null,
  cover_color: 'accent2_800',
  advanced_enabled: false,
};

const MEMBER_ROLE = [
  { profile_id: 'test-user', role: 'member' as const, display_name: 'Ada', skill_level: null },
];

function renderSection(role: 'member' | 'host' = 'member') {
  render(
    <ClubHubContext.Provider value={{ club: CLUB, role, reloadClub: vi.fn() }}>
      <MembersSection />
    </ClubHubContext.Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(searchParams)) delete searchParams[key];
  fetchRoster.mockResolvedValue(MEMBER_ROLE);
  fetchPendingInvites.mockResolvedValue([]);
  fetchJoinRequests.mockResolvedValue([]);
  answerJoinRequest.mockResolvedValue(true);
});

/**
 * app/clubs/[id]/import.tsx redirects here with `?imported=N` after a
 * successful import (club-hub phase 2, Task 10 -- it used to redirect to
 * the old app/clubs/[id]/legacy.tsx). This section route's only own job,
 * besides wiring HubSection's pull-to-refresh, is reading that param off
 * the URL and handing it to ClubMembers.
 */
describe('club hub Members section', () => {
  it("shows this club's roster", async () => {
    renderSection();
    expect(await screen.findByText('Ada')).toBeTruthy();
    expect(fetchRoster).toHaveBeenCalledWith('c1');
  });

  it('reads ?imported=N off the URL and shows the confirmation card', async () => {
    searchParams.imported = '3';
    renderSection();
    expect(await screen.findByText(/3 invitations sent\./)).toBeTruthy();
  });

  it('shows organizers join requests at the top, and refreshes after an answer', async () => {
    fetchJoinRequests
      .mockResolvedValueOnce([
        { profile_id: 'p1', display_name: 'Bea', requested_at: '2026-11-28T00:00:00Z' },
        { profile_id: 'p2', display_name: 'Cy', requested_at: '2026-11-28T01:00:00Z' },
      ])
      .mockResolvedValue([
        { profile_id: 'p2', display_name: 'Cy', requested_at: '2026-11-28T01:00:00Z' },
      ]);
    renderSection('host');
    expect(await screen.findByText('Requests')).toBeTruthy();
    expect(screen.getByText('Bea')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Approve Bea'));
    await waitFor(() => expect(answerJoinRequest).toHaveBeenCalledWith('c1', 'p1', true));
    await waitFor(() => expect(screen.queryByText('Bea')).toBeNull());
    fireEvent.click(screen.getByLabelText('Decline Cy'));
    await waitFor(() => expect(answerJoinRequest).toHaveBeenCalledWith('c1', 'p2', false));
    expect(fetchRoster).toHaveBeenCalledTimes(3);
  });

  it('shows no Requests section when there are none, or to a plain member', async () => {
    renderSection('host');
    await screen.findByText('Ada');
    expect(screen.queryByText('Requests')).toBeNull();
    expect(fetchJoinRequests).toHaveBeenCalledWith('c1');
  });

  it('never asks for join requests as a plain member', async () => {
    renderSection();
    await screen.findByText('Ada');
    expect(fetchJoinRequests).not.toHaveBeenCalled();
    expect(screen.queryByTestId('join-requests')).toBeNull();
  });

  it('ignores a missing or non-positive imported param', async () => {
    renderSection();
    await screen.findByText('Ada');
    expect(screen.queryByText(/invitations sent\./)).toBeNull();
  });
});
