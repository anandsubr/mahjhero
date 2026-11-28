import { useEffect } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GENERIC_ERROR } from '../../lib/constants';

// Same RefreshControl stand-in as home.test.tsx: react-native-web's
// RefreshControl never fires `onRefresh` in jsdom, so expose the prop as a
// button to prove the Groups tab wires its reload into it.
vi.mock('../../components/Screen', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components/Screen')>();
  return {
    ...actual,
    default: (props: Parameters<typeof actual.default>[0]) => {
      const { onRefresh, ...rest } = props as typeof props & { onRefresh?: () => Promise<void> };
      return (
        <>
          {onRefresh ? (
            <button
              type="button"
              aria-label="refresh-control"
              onClick={() => void onRefresh()}
            />
          ) : null}
          <actual.default {...rest} />
        </>
      );
    },
  };
});

const push = vi.fn();
const replace = vi.fn();
vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  useRouter: () => ({ push, replace }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    useEffect(cb, [cb]);
  },
}));

const SESSION = { session: { user: { id: 'me', email: 'me@example.com' } }, loading: false };
vi.mock('../../lib/session', () => ({ useSession: () => SESSION }));

const GUIDES = { isVisible: (_k: string) => false, dismiss: vi.fn(), reset: vi.fn() };
vi.mock('../../lib/use-guides', () => ({ useGuides: () => GUIDES }));
vi.mock('../../lib/use-unread', () => ({
  useUnreadCounts: () => ({ total: 0, byClub: {}, personal: 0 }),
}));
vi.mock('../../lib/use-notifications-unread', () => ({ useNotificationsUnread: () => 0 }));

const fetchClubsNextGame = vi.fn();
vi.mock('../../lib/my-games', () => ({
  fetchMyGames: async () => [],
  fetchClubsNextGame: () => fetchClubsNextGame(),
}));

const fetchHostChecklistCounts = vi.fn();
vi.mock('../../lib/guides', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/guides')>()),
  fetchHostChecklistCounts: (id: string) => fetchHostChecklistCounts(id),
}));

const CLUB = {
  id: 'c1', name: 'Test Club', slug: 't', rhythm: '', visibility: 'private',
  timezone: 'America/New_York', default_game_mode: 'open_play', code: 'TEST1',
  cover_path: null, cover_color: 'accent2_800', advanced_enabled: false,
};
let myClubs: unknown[] | null = [CLUB];
let myRoles: unknown[] = [{ club_id: 'c1', role: 'member' }];
const fetchMyClubs = vi.fn(async () => myClubs);
vi.mock('../../lib/clubs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/clubs')>()),
  fetchMyClubs: () => fetchMyClubs(),
  fetchMyRoles: async () => myRoles,
}));
vi.mock('../../lib/profile', () => ({
  fetchProfile: async () => ({ display_name: 'Anand' }),
}));

import GroupsScreen from '../groups';

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  myClubs = [CLUB];
  myRoles = [{ club_id: 'c1', role: 'member' }];
  GUIDES.isVisible = () => false;
  fetchMyClubs.mockClear();
  fetchClubsNextGame.mockReset();
  fetchClubsNextGame.mockResolvedValue({});
  fetchHostChecklistCounts.mockReset();
});

describe('GroupsScreen (the Groups tab)', () => {
  it("lists my groups and opens a group card on the group's Games section", async () => {
    render(<GroupsScreen />);
    expect(await screen.findByText('Your groups')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /^Test Club\./ }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/games');
  });

  it('offers Join a group and Start a group below the groups', async () => {
    render(<GroupsScreen />);
    expect(await screen.findByText('Join a group')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start a group' }));
    expect(push).toHaveBeenCalledWith('/clubs/new');
  });

  it('asks a member with no groups what brings them here', async () => {
    myClubs = [];
    render(<GroupsScreen />);
    expect(await screen.findByText('What brings you here?')).toBeTruthy();
    expect(screen.queryByText('Your groups')).toBeNull();
  });

  it('shows an error banner when the groups fail to load', async () => {
    myClubs = null;
    render(<GroupsScreen />);
    expect(await screen.findByText(GENERIC_ERROR)).toBeTruthy();
    expect(screen.queryByText('What brings you here?')).toBeNull();
  });

  it("shows a host's getting-started checklist", async () => {
    myRoles = [{ club_id: 'c1', role: 'host' }];
    GUIDES.isVisible = () => true;
    fetchHostChecklistCounts.mockResolvedValue({
      events: 1, members: 1, pendingInvites: 0, announcements: 0,
    });
    render(<GroupsScreen />);
    expect(await screen.findByTestId('host-checklist-c1')).toBeTruthy();
    expect(fetchHostChecklistCounts).toHaveBeenCalledWith('c1');
    fireEvent.click(screen.getByRole('button', { name: 'Invite players' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/members');
  });

  it('draws the bottom bar with Groups selected; Games goes back to Home', async () => {
    render(<GroupsScreen />);
    await screen.findByText('Your groups');
    const games = screen.getByRole('tab', { name: 'Games' });
    const groups = screen.getByRole('tab', { name: 'Groups' });
    expect(groups.getAttribute('aria-selected')).toBe('true');
    expect(games.getAttribute('aria-selected')).toBe('false');
    fireEvent.click(games);
    expect(replace).toHaveBeenCalledWith('/home');
    fireEvent.click(screen.getByRole('button', { name: 'Host a game' }));
    expect(push).toHaveBeenCalledWith('/nights/new');
  });

  it('reloads the groups on pull to refresh', async () => {
    render(<GroupsScreen />);
    await screen.findByText('Your groups');
    fetchMyClubs.mockClear();
    fetchClubsNextGame.mockClear();
    fireEvent.click(screen.getByLabelText('refresh-control'));
    await waitFor(() => expect(fetchMyClubs).toHaveBeenCalled());
    expect(fetchClubsNextGame).toHaveBeenCalled();
  });
});
