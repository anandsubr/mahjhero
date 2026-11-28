import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MyGamesList from '../home/MyGamesList';
import MyGamesCalendar from '../home/MyGamesCalendar';
import JoinClubCard from '../home/JoinClubCard';
import ClubCard from '../home/ClubCard';
import type { MyGame } from '../../lib/my-games';

const joinClubByCode = vi.fn();
vi.mock('../../lib/clubs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/clubs')>()),
  joinClubByCode: (...a: unknown[]) => joinClubByCode(...a),
}));

const base: MyGame = {
  eventId: 'e1', clubId: 'c1', clubName: 'Test Club', title: 'Tuesday game',
  gameMode: 'open_play', seatingMode: 'open_seating', startsAt: '2026-09-29T15:30:00Z',
  timezone: 'America/New_York', venueName: 'Sample Venue', seatsTaken: 4, capacity: 8,
  myStatus: 'going', waitlistPosition: null, tableLabel: null, updated: false,
};
const games: MyGame[] = [
  base,
  { ...base, eventId: 'e2', title: 'Next Monday', startsAt: '2026-10-05T15:30:00Z' },
  { ...base, eventId: 'e3', title: 'Much later', startsAt: '2026-10-20T15:30:00Z' },
];

describe('MyGamesList', () => {
  it('groups into This week / Next week / Later in DM Serif, with no counts', () => {
    render(<MyGamesList games={games} todayKey="2026-09-29" onOpen={() => {}} />);
    for (const title of ['This week', 'Next week', 'Later']) {
      const heading = screen.getByText(title);
      expect(heading.getAttribute('role')).toBe('heading');
      expect(getComputedStyle(heading).fontFamily).toBe('DMSerifDisplay_400Regular');
    }
    expect(screen.queryByText(/^\d+ games?$/)).toBeNull();
  });

  it('draws the action beside the first heading only', () => {
    render(
      <MyGamesList
        games={games}
        todayKey="2026-09-29"
        onOpen={() => {}}
        action={<button type="button">Calendar</button>}
      />,
    );
    const action = screen.getByRole('button', { name: 'Calendar' });
    expect(action.parentElement).toBe(screen.getByRole('heading', { name: 'This week' }).parentElement);
    expect(screen.getAllByRole('button', { name: 'Calendar' })).toHaveLength(1);
  });

  it('opens a game', () => {
    const onOpen = vi.fn();
    render(<MyGamesList games={games} todayKey="2026-09-29" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /^Open Next Monday/ }));
    expect(onOpen).toHaveBeenCalledWith(games[1]);
  });

  it('omits empty groups and past games', () => {
    render(
      <MyGamesList
        games={[{ ...base, startsAt: '2026-09-20T15:30:00Z' }, games[2]]}
        todayKey="2026-09-29"
        onOpen={() => {}}
      />,
    );
    expect(screen.queryByText('This week')).toBeNull();
    expect(screen.getByText('Later')).toBeTruthy();
  });
});

describe('MyGamesCalendar', () => {
  const props = {
    year: 2026, monthIndex: 8, todayKey: '2026-09-29', games,
    onPrev: vi.fn(), onNext: vi.fn(), onOpen: vi.fn(),
  };

  it("lists the selected day's games under its heading", () => {
    render(<MyGamesCalendar {...props} selectedKey="2026-09-29" onSelect={() => {}} />);
    expect(screen.getByText('September 2026')).toBeTruthy();
    expect(screen.getByText('Tuesday 29 Sept')).toBeTruthy();
    expect(screen.getByText('Tuesday game')).toBeTruthy();
  });

  it('shows the empty-day card', () => {
    render(<MyGamesCalendar {...props} selectedKey="2026-09-30" onSelect={() => {}} />);
    expect(screen.getByText('Nothing on Wednesday 30 Sept.')).toBeTruthy();
  });

  it('selects a day when tapped', () => {
    const onSelect = vi.fn();
    render(<MyGamesCalendar {...props} selectedKey="2026-09-29" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /^15 September/ }));
    expect(onSelect).toHaveBeenCalledWith('2026-09-15');
  });

  it('navigates months', () => {
    render(<MyGamesCalendar {...props} selectedKey="2026-09-29" onSelect={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(props.onPrev).toHaveBeenCalled();
    expect(props.onNext).toHaveBeenCalled();
  });
});

describe('JoinClubCard', () => {
  // Linen & Jade §4: the placeholder reads in normal case with no tracking;
  // the typed code keeps its letter-spacing (and is still uppercased).
  it('shows the placeholder without letter-spacing, spacing only the typed code', () => {
    render(<JoinClubCard onJoined={() => {}} />);
    const input = screen.getByLabelText('Group code') as HTMLInputElement;
    expect(input.placeholder).toBe('Group code');
    expect(getComputedStyle(input).letterSpacing).not.toBe('2px');
    expect(getComputedStyle(input).textTransform).not.toBe('uppercase');
    fireEvent.change(input, { target: { value: 'oak2' } });
    expect(getComputedStyle(screen.getByLabelText('Group code')).letterSpacing).toBe('2px');
  });

  it('disables Join until text is entered, uppercases input', () => {
    render(<JoinClubCard onJoined={() => {}} />);
    const join = screen.getByRole('button', { name: 'Join' });
    expect(join.getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'oak 2' } });
    expect((screen.getByLabelText('Group code') as HTMLInputElement).value).toBe('OAK2');
    expect(screen.getByRole('button', { name: 'Join' }).getAttribute('aria-disabled')).not.toBe('true');
  });

  it('calls onJoined with the club id', async () => {
    joinClubByCode.mockResolvedValueOnce({ clubId: 'c1', alreadyMember: false, error: null });
    const onJoined = vi.fn();
    render(<JoinClubCard onJoined={onJoined} />);
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'OAK2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await vi.waitFor(() => expect(onJoined).toHaveBeenCalledWith('c1'));
  });

  it('sends one join for a double tap', async () => {
    joinClubByCode.mockReset();
    joinClubByCode.mockResolvedValue({ clubId: 'c1', alreadyMember: false, error: null });
    const onJoined = vi.fn();
    render(<JoinClubCard onJoined={onJoined} />);
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'OAK2' } });
    const join = screen.getByRole('button', { name: 'Join' });
    // Both taps inside one act: no re-render between them, so the disabled
    // prop can't stop the second one; only the synchronous ref can.
    act(() => {
      fireEvent.click(join);
      fireEvent.click(join);
    });
    await vi.waitFor(() => expect(onJoined).toHaveBeenCalledTimes(1));
    expect(joinClubByCode).toHaveBeenCalledTimes(1);
    joinClubByCode.mockReset();
  });

  it('shows the error inline', async () => {
    joinClubByCode.mockResolvedValueOnce({ clubId: null, alreadyMember: false, error: 'No group with that code.' });
    render(<JoinClubCard onJoined={() => {}} />);
    fireEvent.change(screen.getByLabelText('Group code'), { target: { value: 'NOPE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByText('No group with that code.')).toBeTruthy();
  });
});

describe('ClubCard', () => {
  it('shows name, subline and unread', () => {
    render(
      <ClubCard
        club={{ id: 'c1', name: 'Test Club', slug: 't', rhythm: '', visibility: 'private',
          timezone: 'UTC', default_game_mode: 'open_play', code: 'TEST1',
          cover_path: null, cover_color: 'accent2_800', advanced_enabled: false }}
        role="member"
        nextStartsAt={null}
        unread={3}
        onPress={() => {}}
      />,
    );
    expect(screen.getByText('Test Club')).toBeTruthy();
    expect(screen.getByText('Member · No games scheduled')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });
});

describe('HomeGuides', () => {
  it("sends a host's Invite players step to the club's Members section", async () => {
    const { default: HomeGuides } = await import('../home/HomeGuides');
    const push = vi.fn();
    const club = {
      id: 'c1', name: 'Test Club', slug: 't', rhythm: '', visibility: 'private' as const,
      timezone: 'America/New_York', default_game_mode: 'open_play' as const, code: 'TEST1',
      cover_path: null, cover_color: 'accent2_800' as const, advanced_enabled: false,
    };
    render(
      <HomeGuides
        clubs={[club]}
        roles={[{ club_id: 'c1', role: 'host' }]}
        checklist={{ c1: { events: 1, members: 1, pendingInvites: 0, announcements: 0 } }}
        guides={{ isVisible: () => true, dismiss: vi.fn(), reset: vi.fn() } as never}
        router={{ push } as never}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Invite players' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/members');
  });
});
