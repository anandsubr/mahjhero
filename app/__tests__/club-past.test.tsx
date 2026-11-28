import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGame } from '../../lib/my-games';

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
const canGoBack = vi.fn(() => false);

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  useRouter: () => ({ push, replace, back, canGoBack }),
  useLocalSearchParams: () => ({ id: 'c1' }),
}));

const useSessionMock = vi.fn(
  (): { session: { user: { id: string } } | null; loading: boolean } => ({
    session: { user: { id: 'me' } },
    loading: false,
  }),
);
vi.mock('../../lib/session', () => ({ useSession: () => useSessionMock() }));

const fetchClub = vi.fn();
vi.mock('../../lib/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/clubs')>();
  return { ...actual, fetchClub: (...a: unknown[]) => fetchClub(...a) };
});

const fetchClubGames = vi.fn();
vi.mock('../../lib/my-games', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/my-games')>();
  return { ...actual, fetchClubGames: (...a: unknown[]) => fetchClubGames(...a) };
});

import PastGamesScreen from '../clubs/[id]/past';

const DAY = 86_400_000;

const CLUB = {
  id: 'c1',
  name: 'Riverside Mah Jongg',
  slug: 'riverside',
  rhythm: '',
  visibility: 'private' as const,
  timezone: 'America/New_York',
  default_game_mode: 'open_play' as const,
  code: 'RIVER24',
  cover_path: null,
  cover_color: 'accent2_800' as const,
  advanced_enabled: false,
};

function game(overrides: Partial<MyGame>): MyGame {
  return {
    eventId: 'e1',
    clubId: 'c1',
    clubName: 'Riverside Mah Jongg',
    title: 'Strategy night',
    gameMode: 'open_play',
    seatingMode: 'open_seating',
    startsAt: new Date(Date.now() - 2 * DAY).toISOString(),
    timezone: 'America/New_York',
    venueName: 'Sample Venue',
    seatsTaken: 5,
    capacity: 8,
    myStatus: 'not',
    waitlistPosition: null,
    tableLabel: null,
    updated: false,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  canGoBack.mockReturnValue(false);
  useSessionMock.mockReturnValue({ session: { user: { id: 'me' } }, loading: false });
  fetchClub.mockResolvedValue(CLUB);
  fetchClubGames.mockResolvedValue([]);
});

describe('Past games', () => {
  it('titles the screen "Past games" with the group name under it', async () => {
    render(<PastGamesScreen />);
    expect(screen.getByText('Past games')).toBeTruthy();
    expect(await screen.findByText('Riverside Mah Jongg')).toBeTruthy();
  });

  it('fetches games up to now and lists them newest first, opening one', async () => {
    fetchClubGames.mockResolvedValue([
      game({ eventId: 'old', title: 'Older game', startsAt: new Date(Date.now() - 20 * DAY).toISOString() }),
      game({ eventId: 'new', title: 'Newer game', startsAt: new Date(Date.now() - 2 * DAY).toISOString() }),
    ]);
    render(<PastGamesScreen />);
    await screen.findByText('Newer game');
    const [call] = fetchClubGames.mock.calls;
    expect(call[0]).toBe('c1');
    expect(Math.abs((call[2] as Date).getTime() - Date.now())).toBeLessThan(5_000);
    const rows = screen.getAllByLabelText(/^Open /);
    expect(rows.map((el) => el.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/Newer game/),
      expect.stringMatching(/Older game/),
    ]);
    fireEvent.click(rows[0]);
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/new');
  });

  it('says so when there are no past games', async () => {
    render(<PastGamesScreen />);
    expect(await screen.findByText('No past games.')).toBeTruthy();
  });

  it('offers Retry when the games fail to load', async () => {
    fetchClubGames.mockResolvedValueOnce(null);
    render(<PastGamesScreen />);
    expect(await screen.findByText('Could not load past games.')).toBeTruthy();
    fetchClubGames.mockResolvedValueOnce([game({ title: 'Back again' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Back again')).toBeTruthy();
    expect(screen.queryByText('Could not load past games.')).toBeNull();
    expect(fetchClubGames).toHaveBeenCalledTimes(2);
  });

  it("goes back to the group's games, popping when there is history", async () => {
    render(<PastGamesScreen />);
    await screen.findByText('No past games.');
    fireEvent.click(screen.getByLabelText('Back to the group'));
    expect(replace).toHaveBeenCalledWith('/clubs/c1/games');
    canGoBack.mockReturnValue(true);
    fireEvent.click(screen.getByLabelText('Back to the group'));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('redirects signed-out visitors to sign-in', async () => {
    useSessionMock.mockReturnValue({ session: null, loading: false });
    render(<PastGamesScreen />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/sign-in');
    await waitFor(() => expect(fetchClubGames).not.toHaveBeenCalled());
  });
});
