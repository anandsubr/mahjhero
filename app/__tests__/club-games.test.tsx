import { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGame } from '../../lib/my-games';
import type { Club, ClubRole } from '../../lib/clubs';

const push = vi.fn();
const useFocusEffectSpy = vi.fn();

vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }),
  useLocalSearchParams: () => ({ id: 'c1' }),
  // Identity-keyed, like app/__tests__/club-board.test.tsx: fires on mount
  // and whenever the callback changes, never on every render.
  useFocusEffect: (cb: () => void) => {
    useFocusEffectSpy(cb);
    useEffect(cb, [cb]);
  },
}));

const fetchClubGames = vi.fn();
vi.mock('../../lib/my-games', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/my-games')>();
  return { ...actual, fetchClubGames: (...a: unknown[]) => fetchClubGames(...a) };
});

const fetchSeasonRecap = vi.fn();
vi.mock('../../lib/season-recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/season-recap')>()),
  fetchSeasonRecap: (...a: unknown[]) => fetchSeasonRecap(...a),
}));
vi.mock('../../components/hub/SeasonRecapCard', () => ({
  default: ({ recap }: { recap: { label: string } }) => <div data-testid="season-card">{recap.label}</div>,
}));

import GamesSection from '../clubs/[id]/(hub)/games';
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

const DAY = 86_400_000;

function game(overrides: Partial<MyGame>): MyGame {
  return {
    eventId: 'e1',
    clubId: 'c1',
    clubName: 'Riverside Mah Jongg',
    title: 'Strategy night',
    gameMode: 'open_play',
    seatingMode: 'open_seating',
    startsAt: new Date(Date.now() + 2 * DAY).toISOString(),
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

/** Whether a fetchClubGames call is the upcoming window (it ends in the future). */
function isUpcomingCall(call: unknown[]): boolean {
  return (call[2] as Date).getTime() > Date.now() + DAY;
}

/**
 * Answers the section's two parallel reads: `upcoming` for the window that
 * ends in the future, `past` for the one that ends now. Call it again to
 * change the answer for later loads.
 */
function serve(upcoming: MyGame[] | null, past: MyGame[] | null = []) {
  fetchClubGames.mockImplementation((...args: unknown[]) =>
    Promise.resolve(isUpcomingCall(args) ? upcoming : past),
  );
}

function windowOf(call: unknown[]): { from: number; to: number } {
  return { from: (call[1] as Date).getTime(), to: (call[2] as Date).getTime() };
}

function renderSection(role: ClubRole | null = 'member') {
  render(
    <ClubHubContext.Provider value={{ club: CLUB, role, reloadClub: vi.fn() }}>
      <GamesSection />
    </ClubHubContext.Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  serve([], []);
  fetchSeasonRecap.mockResolvedValue(null);
});

describe('club Games section', () => {
  it('fetches the next 120 days and the last 180 days in parallel', async () => {
    renderSection();
    await waitFor(() => expect(fetchClubGames).toHaveBeenCalledTimes(2));
    const calls = fetchClubGames.mock.calls;
    expect(calls.every((c) => c[0] === 'c1')).toBe(true);
    const upcoming = windowOf(calls.find(isUpcomingCall)!);
    expect(Math.abs(upcoming.from - Date.now())).toBeLessThan(5_000);
    expect(Math.round((upcoming.to - upcoming.from) / DAY)).toBe(120);
    const past = windowOf(calls.find((c) => !isUpcomingCall(c))!);
    expect(Math.abs(past.to - Date.now())).toBeLessThan(5_000);
    expect(Math.round((past.to - past.from) / DAY)).toBe(180);
  });

  it('has no All / Upcoming / Past segmented control', async () => {
    serve([game({})]);
    renderSection();
    await screen.findByText('Strategy night');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('lists upcoming games under an Upcoming heading, soonest first, without group line or notes', async () => {
    serve([
      game({ eventId: 'later', title: 'Later game', startsAt: new Date(Date.now() + 9 * DAY).toISOString() }),
      game({ eventId: 'soon', title: 'Soon game', notes: 'Bring a card', startsAt: new Date(Date.now() + DAY * 1.5).toISOString() }),
    ]);
    renderSection();
    await screen.findByText('Soon game');
    expect(screen.getByRole('heading', { name: 'Upcoming' })).toBeTruthy();
    const rows = screen.getAllByLabelText(/^Open /).map((el) => el.getAttribute('aria-label'));
    expect(rows[0]).toMatch(/Soon game/);
    expect(rows[1]).toMatch(/Later game/);
    // Inside the group, the card drops the group line and the description.
    expect(screen.queryByText('Riverside Mah Jongg')).toBeNull();
    expect(screen.queryByText('Bring a card')).toBeNull();
    expect(screen.queryByText('Add to calendar')).toBeNull();
  });

  it('opens the game a row names, in this group', async () => {
    serve([game({ eventId: 'e9', title: 'Beginner table' })]);
    renderSection();
    fireEvent.click(await screen.findByLabelText(/Open Beginner table/));
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/e9');
  });

  it('shows the Invited tag', async () => {
    serve([game({ myStatus: 'invited' })]);
    renderSection();
    expect(await screen.findByText('Invited')).toBeTruthy();
  });

  describe('Past games link', () => {
    it('shows under the list when past games exist and opens the past list', async () => {
      serve([game({})], [game({ eventId: 'p1', startsAt: new Date(Date.now() - 3 * DAY).toISOString() })]);
      renderSection();
      fireEvent.click(await screen.findByLabelText('Past games'));
      expect(push).toHaveBeenCalledWith('/clubs/c1/past');
      // Past games are not listed inline.
      expect(screen.getAllByLabelText(/^Open /)).toHaveLength(1);
    });

    it('is hidden when there are no past games', async () => {
      serve([game({})], []);
      renderSection();
      await screen.findByText('Strategy night');
      expect(screen.queryByLabelText('Past games')).toBeNull();
    });

    it('shows under the empty state when only past games exist', async () => {
      serve([], [game({ startsAt: new Date(Date.now() - 3 * DAY).toISOString() })]);
      renderSection();
      const empty = await screen.findByTestId('club-games-empty');
      await waitFor(() => expect(screen.getByLabelText('Past games')).toBeTruthy());
      expect(empty.contains(screen.getByLabelText('Past games'))).toBe(true);
    });
  });

  it('refetches on refocus', async () => {
    renderSection();
    await waitFor(() => expect(fetchClubGames).toHaveBeenCalledTimes(2));
    const callbacks = Array.from(
      new Set(useFocusEffectSpy.mock.calls.map((c) => c[0] as () => void)),
    );
    await act(async () => {
      callbacks.forEach((cb) => cb());
      await Promise.resolve();
    });
    expect(fetchClubGames).toHaveBeenCalledTimes(4);
  });

  it('keeps only the newest load when a refocus overlaps the first', async () => {
    let resolveFirst: (v: MyGame[]) => void = () => {};
    fetchClubGames.mockImplementationOnce(
      () => new Promise<MyGame[]>((r) => { resolveFirst = r; }),
    );
    fetchClubGames.mockImplementationOnce(() => Promise.resolve([]));
    renderSection();
    const callbacks = Array.from(
      new Set(useFocusEffectSpy.mock.calls.map((c) => c[0] as () => void)),
    );
    serve([game({ title: 'Fresh game' })]);
    await act(async () => {
      callbacks.forEach((cb) => cb());
    });
    expect(await screen.findByText('Fresh game')).toBeTruthy();
    await act(async () => {
      resolveFirst([game({ title: 'Stale game' })]);
      await Promise.resolve();
    });
    expect(screen.queryByText('Stale game')).toBeNull();
    expect(screen.getByText('Fresh game')).toBeTruthy();
  });

  it('reports a failed load with Retry, not as an empty list', async () => {
    serve(null);
    renderSection();
    expect(await screen.findByText('Could not load games.')).toBeTruthy();
    expect(screen.queryByTestId('club-games-empty')).toBeNull();
    serve([game({ title: 'Back again' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Back again')).toBeTruthy();
    expect(screen.queryByText('Could not load games.')).toBeNull();
  });

  describe('empty state and Host a game', () => {
    it('members see the empty copy and no footer button', async () => {
      renderSection('member');
      const empty = await screen.findByTestId('club-games-empty');
      expect(empty.textContent).toContain('No games yet');
      expect(empty.textContent).toContain('Pick a night and invite your table.');
      expect(screen.queryByRole('button', { name: 'Host a game' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add to calendar' })).toBeNull();
    });

    it('co-organizers do not get Host a game either (creation is host-only)', async () => {
      renderSection('co_organizer');
      await screen.findByTestId('club-games-empty');
      expect(screen.queryByRole('button', { name: 'Host a game' })).toBeNull();
    });

    it('hosts get one "+ Host a game" footer button, opening the new-game screen', async () => {
      serve([game({})]);
      renderSection('host');
      await screen.findByText('Strategy night');
      const buttons = screen.getAllByRole('button', { name: 'Host a game' });
      expect(buttons).toHaveLength(1);
      expect(buttons[0].textContent).toContain('+ Host a game');
      fireEvent.click(buttons[0]);
      expect(push).toHaveBeenCalledWith('/clubs/c1/events/new');
    });

    it('hosts get only the footer button under the empty state', async () => {
      renderSection('host');
      await screen.findByTestId('club-games-empty');
      const buttons = screen.getAllByRole('button', { name: 'Host a game' });
      expect(buttons).toHaveLength(1);
      fireEvent.click(buttons[0]);
      expect(push).toHaveBeenCalledWith('/clubs/c1/events/new');
    });
  });

  describe('season recap card', () => {
    const RECAP = { id: 's1', clubId: 'c1', kind: 'season', label: 'Fall 2026', stats: {} };

    it('games tab shows the season card above games', async () => {
      fetchSeasonRecap.mockResolvedValue(RECAP);
      serve([game({})]);
      renderSection();
      const card = await screen.findByTestId('season-card');
      const row = await screen.findByText('Strategy night');
      expect(fetchSeasonRecap).toHaveBeenCalledWith('c1');
      expect(card.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('no card when rpc returns null', async () => {
      serve([game({})]);
      renderSection();
      await screen.findByText('Strategy night');
      await waitFor(() => expect(fetchSeasonRecap).toHaveBeenCalled());
      expect(screen.queryByTestId('season-card')).toBeNull();
    });

    it('no card on error, and games still load', async () => {
      fetchSeasonRecap.mockResolvedValue('error');
      serve([game({})]);
      renderSection();
      await screen.findByText('Strategy night');
      expect(screen.queryByTestId('season-card')).toBeNull();
    });

    it('a reload error keeps a card already showing', async () => {
      fetchSeasonRecap.mockResolvedValue(RECAP);
      renderSection();
      await screen.findByTestId('season-card');
      fetchSeasonRecap.mockResolvedValue('error');
      const callbacks = Array.from(new Set(useFocusEffectSpy.mock.calls.map((c) => c[0] as () => void)));
      await act(async () => {
        callbacks.forEach((cb) => cb());
      });
      await waitFor(() => expect(fetchSeasonRecap).toHaveBeenCalledTimes(2));
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByTestId('season-card')).toBeTruthy();
    });
  });
});
