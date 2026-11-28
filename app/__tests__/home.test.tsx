import { useEffect } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real Screen renders react-native-web's inert RefreshControl, which
// never calls `onRefresh` on its own in jsdom (no pull gesture in a
// browser). Swapping in a button that exposes Home's `onRefresh` prop is
// the only way here to prove Home wires the right reload into it -- Screen
// itself (components/__tests__/Screen.test.tsx) already covers that the
// prop reaches the real RefreshControl and drives `refreshing`.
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

let personalUnread = 0;
vi.mock('../../lib/use-unread', () => ({
  useUnreadCounts: () => ({ total: personalUnread, byClub: {}, personal: personalUnread }),
}));
vi.mock('../../lib/use-notifications-unread', () => ({ useNotificationsUnread: () => 2 }));

const NEEDS = {
  clubInvites: [], gameInvites: [], offers: [], alerts: [], busy: false, error: null,
  notice: null, dismissNotice: vi.fn(), acceptClubInvite: vi.fn(), declineClubInvite: vi.fn(),
  acceptGameInvite: vi.fn(), declineGameInvite: vi.fn(), acceptOffer: vi.fn(),
  declineOffer: vi.fn(), takeSeat: vi.fn(), reload: vi.fn(),
};
vi.mock('../../lib/use-needs-you', () => ({ useNeedsYou: () => NEEDS }));

const fetchMyGames = vi.fn();
const fetchClubsNextGame = vi.fn();
vi.mock('../../lib/my-games', () => ({
  fetchMyGames: (...a: unknown[]) => fetchMyGames(...a),
  fetchClubsNextGame: () => fetchClubsNextGame(),
}));

const CLUB = {
  id: 'c1', name: 'Test Club', slug: 't', rhythm: '', visibility: 'private',
  timezone: 'America/New_York', default_game_mode: 'open_play', code: 'TEST1',
};
let myClubs: unknown[] = [CLUB];
let myNights: unknown[] = [];
const fetchMyClubs = vi.fn(async () => myClubs);
const fetchMyMahjNights = vi.fn(async () => myNights);
const fetchMyRoles = vi.fn(async () => [{ club_id: 'c1', role: 'member' }]);
vi.mock('../../lib/clubs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/clubs')>()),
  fetchMyClubs: () => fetchMyClubs(),
  fetchMyRoles: () => fetchMyRoles(),
}));
vi.mock('../../lib/mahj-nights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mahj-nights')>()),
  fetchMyMahjNights: () => fetchMyMahjNights(),
}));
vi.mock('../../lib/profile', () => ({
  fetchProfile: async () => ({ display_name: 'Anand' }),
}));

import HomeScreen from '../home';

const GAME = {
  eventId: 'e1', clubId: 'c1', clubName: 'Test Club', title: 'Tuesday game',
  gameMode: 'open_play', seatingMode: 'open_seating',
  startsAt: new Date(Date.now() + 86_400_000).toISOString(), timezone: 'America/New_York',
  venueName: 'Sample Venue', seatsTaken: 2, capacity: 8, myStatus: 'going',
  waitlistPosition: null, tableLabel: null, updated: false,
};

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  myClubs = [CLUB];
  myNights = [];
  fetchMyGames.mockReset();
  fetchMyClubs.mockClear();
  fetchMyMahjNights.mockClear();
  fetchMyRoles.mockClear();
  fetchClubsNextGame.mockReset();
  fetchClubsNextGame.mockResolvedValue({});
});

const NIGHT = {
  clubId: 'n1', eventId: 'e2', title: 'Friday Mahj', linkToken: 'tok_night',
  themeId: 'jade', startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000).toISOString(),
  timezone: 'America/New_York', area: 'Suwanee', cancelled: false,
  isHost: false, rsvpStatus: 'maybe', goingCount: 5, seats: 8,
};

describe('HomeScreen (the Games tab)', () => {
  it('lists upcoming games with no switch, filter or List/Calendar toggle', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    expect(await screen.findByText('Tuesday game')).toBeTruthy();
    expect(screen.getByText('2 of 8 seats')).toBeTruthy();
    expect(screen.getByText('Going')).toBeTruthy();
    expect(screen.queryByTestId('games-filter')).toBeNull();
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Groups/ })).toBeNull();
    expect(screen.queryByText(/^Hosting \(/)).toBeNull();
    // One section heading per week bucket in use; none carries a count.
    const headings = screen
      .getAllByRole('heading')
      .map((h) => h.textContent)
      .filter((t) => t === 'This week' || t === 'Next week' || t === 'Later');
    expect(headings).toHaveLength(1);
  });

  it('loads games, Mahj Nights and groups, and not the Groups-tab data', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    await screen.findByText('Tuesday game');
    expect(fetchMyGames).toHaveBeenCalled();
    expect(fetchMyMahjNights).toHaveBeenCalled();
    expect(fetchMyClubs).toHaveBeenCalled();
    expect(fetchMyRoles).not.toHaveBeenCalled();
    expect(fetchClubsNextGame).not.toHaveBeenCalled();
    expect(screen.queryByText('Join a group')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Test Club\./ })).toBeNull();
  });

  it('opens the calendar from the Calendar button beside the first heading', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    await screen.findByText('Tuesday game');
    const calendar = screen.getByRole('button', { name: 'Calendar' });
    const firstHeading = calendar.parentElement!.querySelector('[role="heading"]');
    expect(firstHeading?.textContent).toMatch(/^(This week|Next week|Later)$/);
    fireEvent.click(calendar);
    expect(push).toHaveBeenCalledWith('/calendar');
  });

  it('lists a Mahj Night in Games, tagged with my answer, and opens its page', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    myNights = [NIGHT];
    render(<HomeScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.queryByText('Your Mahj Nights')).toBeNull();
    expect(screen.getByText('Mahj Night')).toBeTruthy();
    expect(screen.getByText('Maybe')).toBeTruthy();
    expect(screen.getByText('5 of 8 seats')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Friday Mahj/ }));
    expect(push).toHaveBeenCalledWith('/e/tok_night');
  });

  it('tags a Mahj Night I host as Hosting', async () => {
    fetchMyGames.mockResolvedValue([]);
    myNights = [{ ...NIGHT, isHost: true, rsvpStatus: null }];
    render(<HomeScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.getByText('Hosting')).toBeTruthy();
  });

  it('prompts Keep playing? for a night I hosted, the morning after, and not as a game', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    // Ended at 10pm New York time two days ago: past 8am the morning after.
    const ended = new Date(Date.now() - 2 * 86_400_000);
    myNights = [
      {
        ...NIGHT,
        isHost: true,
        rsvpStatus: null,
        startsAt: new Date(ended.getTime() - 3 * 3_600_000).toISOString(),
        endsAt: ended.toISOString(),
      },
    ];
    render(<HomeScreen />);
    expect(await screen.findByText('Keep playing?')).toBeTruthy();
    expect(screen.getByText(/Turn Friday Mahj into a group/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Friday Mahj/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Keep playing: Friday Mahj' }));
    expect(push).toHaveBeenCalledWith('/e/tok_night');
  });

  it('does not prompt Keep playing? for an upcoming night, or one I only went to', async () => {
    fetchMyGames.mockResolvedValue([]);
    const ended = new Date(Date.now() - 2 * 86_400_000).toISOString();
    myNights = [{ ...NIGHT, isHost: true, rsvpStatus: null }, { ...NIGHT, clubId: 'n2', endsAt: ended }];
    render(<HomeScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.queryByText('Keep playing?')).toBeNull();
  });

  it('shows "No games yet" to a member of a group with nothing upcoming', async () => {
    fetchMyGames.mockResolvedValue([]);
    render(<HomeScreen />);
    const empty = await screen.findByTestId('games-empty');
    expect(empty.textContent).toContain('No games yet');
    expect(screen.queryByText('What brings you here?')).toBeNull();
  });

  it('asks someone with no games and no groups what brings them here', async () => {
    myClubs = [];
    fetchMyGames.mockResolvedValue([]);
    render(<HomeScreen />);
    expect(await screen.findByText('What brings you here?')).toBeTruthy();
    expect(screen.queryByTestId('games-empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Host a Mahj Night' }));
    expect(push).toHaveBeenCalledWith('/nights/new');
    fireEvent.click(screen.getByRole('button', { name: 'Start a group' }));
    expect(push).toHaveBeenCalledWith('/clubs/new');
  });

  it('shows the feed error with Retry', async () => {
    fetchMyGames.mockResolvedValueOnce(null).mockResolvedValue([GAME]);
    render(<HomeScreen />);
    expect(await screen.findByText('Could not load your games.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Tuesday game')).toBeTruthy();
  });

  it('opens a game, alerts and profile', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /^Open Tuesday game/ }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/e1');
    fireEvent.click(screen.getByRole('button', { name: /Alerts/ }));
    expect(push).toHaveBeenCalledWith('/alerts');
    fireEvent.click(screen.getByRole('button', { name: 'Profile' }));
    expect(push).toHaveBeenCalledWith('/profile');
  });

  it('has a Messages button before Alerts that opens the inbox', async () => {
    fetchMyGames.mockResolvedValue([]);
    render(<HomeScreen />);
    const messages = await screen.findByRole('button', { name: 'Messages' });
    const alerts = screen.getByRole('button', { name: /Alerts/ });
    expect(
      messages.compareDocumentPosition(alerts) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(messages);
    expect(push).toHaveBeenCalledWith('/messages');
  });

  it('labels the Messages button unread only when personal chats are unread', async () => {
    fetchMyGames.mockResolvedValue([]);
    personalUnread = 3;
    try {
      render(<HomeScreen />);
      expect(await screen.findByRole('button', { name: 'Messages, unread' })).toBeTruthy();
    } finally {
      personalUnread = 0;
    }
  });

  it('draws the bottom bar with Games selected, Host a game and Groups', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    await screen.findByText('Tuesday game');
    const games = screen.getByRole('tab', { name: 'Games' });
    const groups = screen.getByRole('tab', { name: 'Groups' });
    expect(games.getAttribute('aria-selected')).toBe('true');
    expect(groups.getAttribute('aria-selected')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Host a game' }));
    expect(push).toHaveBeenCalledWith('/nights/new');
    fireEvent.click(groups);
    expect(replace).toHaveBeenCalledWith('/groups');
  });

  it('reloads the feed, groups and needs-you data on pull to refresh', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<HomeScreen />);
    await screen.findByText('Tuesday game');

    fetchMyGames.mockClear();
    fetchMyClubs.mockClear();
    fetchMyMahjNights.mockClear();
    NEEDS.reload.mockClear();

    fireEvent.click(screen.getByLabelText('refresh-control'));

    await waitFor(() => expect(fetchMyGames).toHaveBeenCalled());
    expect(fetchMyClubs).toHaveBeenCalled();
    expect(fetchMyMahjNights).toHaveBeenCalled();
    expect(NEEDS.reload).toHaveBeenCalled();
  });
});
