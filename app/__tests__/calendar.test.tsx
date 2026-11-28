import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  useRouter: () => ({ push, replace, back, canGoBack: () => false }),
}));

const SESSION = { session: { user: { id: 'me', email: 'me@example.com' } }, loading: false };
vi.mock('../../lib/session', () => ({ useSession: () => SESSION }));

const fetchMyGames = vi.fn();
vi.mock('../../lib/my-games', () => ({
  fetchMyGames: (...a: unknown[]) => fetchMyGames(...a),
}));

let myNights: unknown[] = [];
vi.mock('../../lib/mahj-nights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mahj-nights')>()),
  fetchMyMahjNights: async () => myNights,
}));

import CalendarScreen from '../calendar';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const now = new Date();
const thisMonth = `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
const nextDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
const nextMonth = `${MONTHS[nextDate.getMonth()]} ${nextDate.getFullYear()}`;

const GAME = {
  eventId: 'e1', clubId: 'c1', clubName: 'Test Club', title: 'Tuesday game',
  gameMode: 'open_play', seatingMode: 'open_seating',
  startsAt: now.toISOString(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  venueName: 'Sample Venue', seatsTaken: 2, capacity: 8, myStatus: 'going',
  waitlistPosition: null, tableLabel: null, updated: false,
};

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  myNights = [];
  fetchMyGames.mockReset();
});

describe('CalendarScreen', () => {
  it('shows the current month, fetched from its first day to the next', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<CalendarScreen />);
    expect(await screen.findByText(thisMonth)).toBeTruthy();
    await waitFor(() => expect(fetchMyGames).toHaveBeenCalled());
    const [from, to] = fetchMyGames.mock.calls[0] as [Date, Date];
    expect(from.getTime()).toBe(new Date(now.getFullYear(), now.getMonth(), 1).getTime());
    expect(to.getTime()).toBe(nextDate.getTime());
    // Today is selected, so today's game is listed under it.
    expect(await screen.findByText('Tuesday game')).toBeTruthy();
  });

  it('fetches the next month when navigating forward', async () => {
    fetchMyGames.mockResolvedValue([]);
    render(<CalendarScreen />);
    await screen.findByText(thisMonth);
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByText(nextMonth)).toBeTruthy();
    await waitFor(() =>
      expect(
        fetchMyGames.mock.calls.some(([from]) => (from as Date).getTime() === nextDate.getTime()),
      ).toBe(true),
    );
  });

  it('shows Retry when the month fails, and refetches it', async () => {
    fetchMyGames.mockResolvedValueOnce(null).mockResolvedValue([GAME]);
    render(<CalendarScreen />);
    expect(await screen.findByText('Could not load this month.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Tuesday game')).toBeTruthy();
    expect(screen.queryByText('Could not load this month.')).toBeNull();
    expect(fetchMyGames).toHaveBeenCalledTimes(2);
  });

  it('opens a game', async () => {
    fetchMyGames.mockResolvedValue([GAME]);
    render(<CalendarScreen />);
    fireEvent.click(await screen.findByRole('button', { name: /^Open Tuesday game/ }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/e1');
  });

  it('goes back to Games', async () => {
    fetchMyGames.mockResolvedValue([]);
    render(<CalendarScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to Games' }));
    expect(replace).toHaveBeenCalledWith('/home');
  });
});
