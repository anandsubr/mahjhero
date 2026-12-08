import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
const canGoBack = vi.fn();

const searchParams: Record<string, string> = { id: 'club-1', eventId: 'event-1' };

const pathname = '/clubs/club-1/events/event-1';

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => (
    <div data-testid="redirect" data-href={href} />
  ),
  Link: ({ children }: { children: React.ReactNode }) => children,
  useRouter: () => ({ push, replace, back, canGoBack }),
  usePathname: () => pathname,
  useLocalSearchParams: () => searchParams,
  // Wrapped in a real `useEffect` keyed on the callback's identity, not
  // called inline on every render: `(cb) => cb()` fires on every render,
  // which the real hook never does.
  useFocusEffect: (cb: () => void | (() => void)) => {
    useEffect(cb, [cb]);
  },
}));

const useSessionMock = vi.fn(
  (): { session: { user: { id: string } } | null; loading: boolean } => ({
    session: { user: { id: 'test-user' } },
    loading: false,
  }),
);

vi.mock('../../lib/session', () => ({
  useSession: () => useSessionMock(),
}));

const fetchClub = vi.fn();
const fetchRoster = vi.fn();
// Task 11: the event-scoped guest invite's own two RPC calls -- create the
// invite, then send the email -- same pair app/__tests__/clubs.test.tsx
// mocks for the club-level form this one mirrors.
const createInvite = vi.fn();
const sendClubInviteEmail = vi.fn();

// `canInvite` stays real -- it is pure, and it is the exact host-or-
// co-organizer test this screen is supposed to reuse rather than
// reimplementing its own notion of "organizer".
vi.mock('../../lib/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/clubs')>();
  return {
    ...actual,
    fetchClub: (...args: unknown[]) => fetchClub(...args),
    fetchRoster: (...args: unknown[]) => fetchRoster(...args),
    createInvite: (...args: unknown[]) => createInvite(...args),
    sendClubInviteEmail: (...args: unknown[]) => sendClubInviteEmail(...args),
  };
});

const fetchEvent = vi.fn();
const fetchEventTables = vi.fn();
const fetchSeries = vi.fn();
const cancelEvent = vi.fn();
const addEventTable = vi.fn();
const removeEventTable = vi.fn();
const resetEventToSeries = vi.fn();
const markEventSeen = vi.fn();

// formatEventWhen and frequencyLabel stay real, same reasoning as
// clubs.test.tsx and events-new.test.tsx: the whole point of the timezone
// test below is to exercise the real Intl formatting.
vi.mock('../../lib/events', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/events')>();
  return {
    ...actual,
    fetchEvent: (...args: unknown[]) => fetchEvent(...args),
    fetchEventTables: (...args: unknown[]) => fetchEventTables(...args),
    fetchSeries: (...args: unknown[]) => fetchSeries(...args),
    cancelEvent: (...args: unknown[]) => cancelEvent(...args),
    addEventTable: (...args: unknown[]) => addEventTable(...args),
    removeEventTable: (...args: unknown[]) => removeEventTable(...args),
    resetEventToSeries: (...args: unknown[]) => resetEventToSeries(...args),
    markEventSeen: (...args: unknown[]) => markEventSeen(...args),
  };
});

// Added alongside `fetchOpenOffer` (this fix pass): this file previously left
// `lib/bookings` entirely unmocked, relying on `fetchEventSeating`'s real RPC
// call failing over the test environment's blocked network and resolving
// (via its own try/catch) to `null` fast enough to beat
// `findByText`'s default wait. `fetchOpenOffer` is a second such call, on a
// different code path (`.from().select()` rather than `.rpc()`) that was
// observed to take several seconds to fail closed in this sandbox — long
// enough to blow past that default and fail all 24 tests below with the
// loading spinner still on screen. Mocking both here removes the reliance on
// production network-failure timing entirely, which is what this file should
// have done from the start.
const fetchEventSeating = vi.fn();
const fetchOpenOffer = vi.fn();
const placeBooking = vi.fn();
const cancelBooking = vi.fn();
const callForAFourth = vi.fn();
// Task 15: `fetchEventAcceptedCount` is the third `lib/bookings` RPC call
// this screen's `load()` fires on every render, alongside the two above --
// left unmocked, it would hit the real (network-blocked) `supabase.rpc`
// call this sandbox has already been observed to take several seconds to
// fail closed on (see `fetchOpenOffer`'s own comment above), which would
// reintroduce exactly the flakiness that comment describes fixing.
const fetchEventAcceptedCount = vi.fn();
// The open-seating "Join" button's own RPC call -- previously left real
// here (nothing in this file exercised it, since `bookSeat`/`commitBooking`
// were only ever reached through BringSomeoneSheet, which no test in this
// file opens). Mocked now for the same reason every other `lib/bookings`
// call above is: a real call would hit the network-blocked `supabase.rpc`
// this sandbox fails closed on, slowly.
const commitBooking = vi.fn();
// Game invites (2026-09-24): the invitee's Accept/Decline and the
// sender's/organizer's Withdraw.
const acceptBookingInvite = vi.fn();
const declineBooking = vi.fn();
const withdrawBookingInvite = vi.fn();

vi.mock('../../lib/bookings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/bookings')>();
  return {
    ...actual,
    fetchEventSeating: (...args: unknown[]) => fetchEventSeating(...args),
    fetchOpenOffer: (...args: unknown[]) => fetchOpenOffer(...args),
    placeBooking: (...args: unknown[]) => placeBooking(...args),
    cancelBooking: (...args: unknown[]) => cancelBooking(...args),
    callForAFourth: (...args: unknown[]) => callForAFourth(...args),
    fetchEventAcceptedCount: (...args: unknown[]) =>
      fetchEventAcceptedCount(...args),
    commitBooking: (...args: unknown[]) => commitBooking(...args),
    acceptBookingInvite: (...args: unknown[]) => acceptBookingInvite(...args),
    declineBooking: (...args: unknown[]) => declineBooking(...args),
    withdrawBookingInvite: (...args: unknown[]) => withdrawBookingInvite(...args),
  };
});

// Task 12: the event screen's own two additions -- the organizer's door-list
// link and the member's own CheckInControl. `checkInOpen` and `AttendanceState`
// stay real (checkInOpen is pure, and is the exact window rule these tests
// exercise); only the network calls are doubled, same pattern as every other
// lib/* mock in this file.
const fetchMyCheckIn = vi.fn();
const recordAttendance = vi.fn();
const clearAttendance = vi.fn();

vi.mock('../../lib/attendance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/attendance')>();
  return {
    ...actual,
    fetchMyCheckIn: (...args: unknown[]) => fetchMyCheckIn(...args),
    recordAttendance: (...args: unknown[]) => recordAttendance(...args),
    clearAttendance: (...args: unknown[]) => clearAttendance(...args),
  };
});

const fetchTableRounds = vi.fn();
const recordRound = vi.fn();
const deleteRound = vi.fn();

vi.mock('../../lib/rounds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/rounds')>();
  return {
    ...actual,
    fetchTableRounds: (...args: unknown[]) => fetchTableRounds(...args),
    recordRound: (...args: unknown[]) => recordRound(...args),
    deleteRound: (...args: unknown[]) => deleteRound(...args),
  };
});

const fetchVenuePlace = vi.fn();
const shareGame = vi.fn();

vi.mock('../../lib/game-page', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/game-page')>();
  return {
    ...actual,
    fetchVenuePlace: (...args: unknown[]) => fetchVenuePlace(...args),
    shareGame: (...args: unknown[]) => shareGame(...args),
  };
});

vi.mock('../../lib/puzzles', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/puzzles')>();
  return { ...actual, fetchWarmUp: vi.fn(async () => null) };
});

// The game recap (batch 4c-1). The photo helpers pull in native pickers.
vi.mock('../../lib/attachments', () => ({ getSignedUrls: async () => ({}) }));
vi.mock('../../lib/club-media', () => ({ getMediaUrls: async () => ({}) }));
const fetchGameRecap = vi.fn();
vi.mock('../../lib/game-recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/game-recap')>()),
  fetchGameRecap: (...args: unknown[]) => fetchGameRecap(...args),
  recapPhotoUrl: async () => null,
}));
const fetchGameRecapKey = vi.fn();
vi.mock('../../lib/recap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/recap')>()),
  fetchGameRecapKey: (...args: unknown[]) => fetchGameRecapKey(...args),
}));

import EventScreen from '../clubs/[id]/events/[eventId]/index';

const CLUB = {
  id: 'club-1',
  name: 'Riverside Mah Jongg',
  slug: 'riverside',
  rhythm: 'Thursday evenings',
  visibility: 'private' as const,
  timezone: 'America/New_York',
};

// Deliberately NOT America/New_York, the value `TZ` is pinned to for the
// whole suite (package.json's `test` script). Same technique
// app/__tests__/clubs.test.tsx uses: if the screen ever stopped threading
// `club.timezone` through to `formatEventWhen` and fell back to the
// process/device zone, this event would render in the suite's own
// America/New_York zone instead of Tokyo's -- a different clock hour, and
// for this instant a different calendar day too.
const TOKYO_CLUB = { ...CLUB, timezone: 'Asia/Tokyo' };

const EVENT = {
  id: 'event-1',
  club_id: 'club-1',
  series_id: null as string | null,
  title: 'Thursday Mahjong',
  venue_id: 'venue-1',
  venue_name: 'The Annexe',
  notes: '',
  // Relative to Date.now(), not a fixed calendar timestamp -- an earlier,
  // hardcoded '2026-09-03T13:00:00.000Z' drifted from "upcoming" to "live"
  // to "ended" as real wall-clock time passed it, intermittently breaking
  // every test here that assumes this default event hasn't started yet
  // (see OUTSIDE_WINDOW_EVENT below for the same, already-established
  // pattern). 2 days out keeps `canBook` true and `gameLive` false no
  // matter when this suite actually runs.
  starts_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  ends_at: new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000).toISOString(),
  status: 'published' as const,
  occurrence_date: null as string | null,
  overrides: [] as string[],
  table_count: 1,
  check_in_required: false,
  // `open_play`, not the schema default -- Task 15 added a
  // `canSeeFullRoster` gate (`event.game_mode === 'open_play' ||
  // isOrganizer || myBooking?.event_table_id != null`) that hides the
  // tables/roster entirely for a not-yet-placed member on an
  // `invite_only` game. Every test in this file predates that gate and
  // exercises the ordinary member/organizer table view, none of them an
  // invite-only not-yet-placed scenario -- `open_play` keeps them all
  // rendering exactly as before. Matches bookings-detail.test.tsx's
  // identical fixture addition for the same reason, made when Task 14
  // added the first `game_mode`-gated control on this screen.
  game_mode: 'open_play' as const,
};

const TABLE_1 = {
  id: 'table-1',
  label: 'Table 1',
  skill_tier: 'mixed' as const,
  capacity: 4,
  position: 1,
};

const MEMBER_ROLE = [
  { profile_id: 'test-user', role: 'member' as const, display_name: 'Ada', skill_level: null },
];
const HOST_ROLE = [
  { profile_id: 'test-user', role: 'host' as const, display_name: 'Ada', skill_level: null },
];

const SEATED_ADA = {
  booking_id: 'b1',
  group_id: 'g1',
  profile_id: 'test-user',
  display_name: 'Ada',
  skill_level: null,
  event_table_id: 'table-1',
  status: 'confirmed' as const,
  booked_by: 'test-user',
  booked_by_name: 'Ada',
  group_status: 'confirmed' as const,
  waitlist_position: null,
  created_at: '2026-08-20T10:00:00Z',
};

const SEATED_RAVI = {
  ...SEATED_ADA,
  booking_id: 'b2',
  profile_id: 'p1',
  display_name: 'Ravi K.',
  booked_by: 'p1',
  booked_by_name: 'Ravi K.',
};

const ROSTER_WITH_RAVI = [
  ...MEMBER_ROLE,
  { profile_id: 'p1', role: 'member' as const, display_name: 'Ravi K.', skill_level: null },
];

const HOST_ROSTER_WITH_RAVI = [
  ...HOST_ROLE,
  { profile_id: 'p1', role: 'member' as const, display_name: 'Ravi K.', skill_level: null },
];

const ROUND_1 = {
  id: 'r1',
  event_table_id: 'table-1',
  winner_profile_id: 'p1',
  points: 8,
  recorded_by: 'p1',
  created_at: '2026-09-02T20:00:00Z',
};

/**
 * EVENT's own fixture starts in the future (2026-09-03), the "not yet
 * started" case `canBook` already exercises elsewhere in this file. Round
 * recording needs the opposite window -- started, not yet ended -- so this
 * computes it relative to the real clock at test-run time rather than a
 * second hardcoded date that would eventually go stale the same way a
 * fixed past date would.
 */
function liveEvent() {
  return {
    ...EVENT,
    starts_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  };
}

const fetchHostRotation = vi.fn();
const answerHostTurn = vi.fn();
const assignHostAsk = vi.fn();
const fetchHostAskTarget = vi.fn();

vi.mock('../../lib/host-rotation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/host-rotation')>();
  return {
    ...actual,
    fetchHostRotation: (...args: unknown[]) => fetchHostRotation(...args),
    answerHostTurn: (...args: unknown[]) => answerHostTurn(...args),
    assignHostAsk: (...args: unknown[]) => assignHostAsk(...args),
    fetchHostAskTarget: (...args: unknown[]) => fetchHostAskTarget(...args),
  };
});

const fetchStandingSeats = vi.fn();
const claimStandingSeat = vi.fn();
const releaseStandingSeat = vi.fn();

vi.mock('../../lib/standing-seats', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/standing-seats')>();
  return {
    ...actual,
    fetchStandingSeats: (...args: unknown[]) => fetchStandingSeats(...args),
    claimStandingSeat: (...args: unknown[]) => claimStandingSeat(...args),
    releaseStandingSeat: (...args: unknown[]) => releaseStandingSeat(...args),
  };
});

const fetchDatePoll = vi.fn();
const offerEventDates = vi.fn();
const voteEventDates = vi.fn();
const chooseEventDate = vi.fn();

vi.mock('../../lib/date-poll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/date-poll')>();
  return {
    ...actual,
    fetchDatePoll: (...args: unknown[]) => fetchDatePoll(...args),
    offerEventDates: (...args: unknown[]) => offerEventDates(...args),
    voteEventDates: (...args: unknown[]) => voteEventDates(...args),
    chooseEventDate: (...args: unknown[]) => chooseEventDate(...args),
  };
});

beforeEach(() => {
  fetchDatePoll.mockReset();
  fetchDatePoll.mockResolvedValue(null);
  fetchVenuePlace.mockResolvedValue({ address: '12 Elm St', locality: 'Newton' });
  shareGame.mockResolvedValue('copied');
  vi.clearAllMocks();
  canGoBack.mockReturnValue(true);
  for (const key of Object.keys(searchParams)) delete searchParams[key];
  searchParams.id = 'club-1';
  searchParams.eventId = 'event-1';
  useSessionMock.mockReturnValue({
    session: { user: { id: 'test-user' } },
    loading: false,
  });
  fetchClub.mockResolvedValue(CLUB);
  fetchGameRecap.mockResolvedValue(null);
  fetchGameRecapKey.mockResolvedValue(null);
  fetchHostRotation.mockResolvedValue([]);
  fetchHostAskTarget.mockResolvedValue(null);
  fetchStandingSeats.mockResolvedValue({ holders: [], limit: 4 });
  claimStandingSeat.mockResolvedValue({ error: null, booked: 2, waitlisted: 0 });
  releaseStandingSeat.mockResolvedValue({ error: null });
  answerHostTurn.mockResolvedValue({ error: null });
  assignHostAsk.mockResolvedValue({ error: null });
  fetchRoster.mockResolvedValue(MEMBER_ROLE);
  createInvite.mockResolvedValue({ id: 'new-invite', error: null });
  sendClubInviteEmail.mockResolvedValue({ error: null });
  fetchEvent.mockResolvedValue(EVENT);
  fetchEventTables.mockResolvedValue([TABLE_1]);
  fetchSeries.mockResolvedValue(null);
  cancelEvent.mockResolvedValue({ error: null });
  addEventTable.mockResolvedValue({ error: null });
  removeEventTable.mockResolvedValue({ error: null });
  resetEventToSeries.mockResolvedValue({ error: null });
  markEventSeen.mockReset();
  markEventSeen.mockResolvedValue(undefined);
  fetchEventSeating.mockReset();
  fetchEventSeating.mockResolvedValue([]);
  fetchOpenOffer.mockReset();
  fetchOpenOffer.mockResolvedValue(null);
  fetchEventAcceptedCount.mockReset();
  fetchEventAcceptedCount.mockResolvedValue(null);
  placeBooking.mockResolvedValue({ error: null });
  cancelBooking.mockResolvedValue({ error: null });
  callForAFourth.mockResolvedValue({ error: null });
  acceptBookingInvite.mockReset();
  acceptBookingInvite.mockResolvedValue({ error: null });
  declineBooking.mockReset();
  declineBooking.mockResolvedValue({ error: null });
  withdrawBookingInvite.mockReset();
  withdrawBookingInvite.mockResolvedValue({ error: null });
  commitBooking.mockReset();
  commitBooking.mockResolvedValue({
    result: {
      outcome: 'seated',
      split: false,
      group_id: 'group-new',
      waitlist_position: null,
      offer: null,
      placements: [],
    },
    error: null,
  });
  fetchMyCheckIn.mockReset();
  fetchMyCheckIn.mockResolvedValue(null);
  recordAttendance.mockResolvedValue({ error: null });
  clearAttendance.mockResolvedValue({ error: null });
  fetchTableRounds.mockReset();
  fetchTableRounds.mockResolvedValue([]);
  recordRound.mockResolvedValue({ round: null, error: null });
  deleteRound.mockResolvedValue({ error: null });
});

// A guard-ordering regression this repo has already hit on the club detail
// screen and the create-game screen -- and which this task's own brief
// reintroduced in its sample code, checking `!ready` before `!session`.
// `ready` is only ever set inside an effect gated on a signed-in session, so
// a signed-out visitor can never make it true and would spin forever instead
// of being redirected.
describe('guard ordering', () => {
  it('redirects to sign-in instead of spinning forever when signed out', async () => {
    useSessionMock.mockReturnValue({ session: null, loading: false });
    render(<EventScreen />);
    const redirect = await screen.findByTestId('redirect');
    expect(redirect.getAttribute('data-href')).toBe('/sign-in');
    expect(fetchClub).not.toHaveBeenCalled();
  });
});

describe('essential data missing', () => {
  it('shows an error rather than a blank screen when the event fails to load', async () => {
    fetchEvent.mockResolvedValue(null);
    render(<EventScreen />);
    expect(
      await screen.findByText('That game could not be loaded.'),
    ).toBeTruthy();
  });

  // A failed load is never a dead end: the header's back control is there
  // too, with the same cold-open fallback as the loaded screen.
  it('offers back from the error state', async () => {
    fetchEvent.mockResolvedValue(null);
    canGoBack.mockReturnValue(false);
    render(<EventScreen />);
    await screen.findByText('That game could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(replace).toHaveBeenCalledWith('/clubs/club-1/games');
  });

  it('offers back while the session is still loading', () => {
    useSessionMock.mockReturnValue({ session: null, loading: true });
    canGoBack.mockReturnValue(true);
    render(<EventScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalled();
  });

  it('shows an error rather than a blank screen when the club fails to load', async () => {
    fetchClub.mockResolvedValue(null);
    render(<EventScreen />);
    expect(
      await screen.findByText('That game could not be loaded.'),
    ).toBeTruthy();
  });
});

// Opening a game clears its "Updated" pill (phase 6): a successful load marks
// it seen, once; a failed load never does, and a failed mark is invisible.
describe('marking the game seen', () => {
  it('marks the game seen once after a successful load', async () => {
    render(<EventScreen />);
    await screen.findByText(CLUB.name);
    await waitFor(() => expect(markEventSeen).toHaveBeenCalledTimes(1));
    expect(markEventSeen).toHaveBeenCalledWith('event-1');
  });

  it('does not mark it again when the screen reloads', async () => {
    const { rerender } = render(<EventScreen />);
    await screen.findByText(CLUB.name);
    await waitFor(() => expect(markEventSeen).toHaveBeenCalledTimes(1));
    // A fresh session object (token refresh) re-runs the load effect.
    useSessionMock.mockReturnValue({
      session: { user: { id: 'test-user' } },
      loading: false,
    });
    rerender(<EventScreen />);
    await waitFor(() => expect(fetchEvent).toHaveBeenCalledTimes(2));
    await screen.findByText(CLUB.name);
    expect(markEventSeen).toHaveBeenCalledTimes(1);
  });

  it('does not mark it seen when the event fails to load', async () => {
    fetchEvent.mockResolvedValue(null);
    render(<EventScreen />);
    await screen.findByText('That game could not be loaded.');
    expect(markEventSeen).not.toHaveBeenCalled();
  });

  it('does not mark it seen when the club fails to load', async () => {
    fetchClub.mockResolvedValue(null);
    render(<EventScreen />);
    await screen.findByText('That game could not be loaded.');
    expect(markEventSeen).not.toHaveBeenCalled();
  });

  it('ignores a failed mark: the game still shows, with no error', async () => {
    markEventSeen.mockRejectedValue(new Error('offline'));
    render(<EventScreen />);
    await screen.findByText(CLUB.name);
    await waitFor(() => expect(markEventSeen).toHaveBeenCalled());
    expect(screen.getByText('Thursday Mahjong')).toBeTruthy();
    expect(screen.queryByText('That game could not be loaded.')).toBeNull();
  });
});

describe('screen chrome', () => {
  // Pushed from the hub's Games section (and from Home), so popping returns
  // to wherever the caller came from.
  it('draws a back link that pops when there is history', async () => {
    canGoBack.mockReturnValue(true);
    render(<EventScreen />);
    // The loading state has its own Back; wait for the loaded header.
    await screen.findByText(CLUB.name);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  // A cold open (deep link, web reload) has nothing to pop, so it falls
  // back to the hub's Games section rather than assuming Home.
  it('falls back to the hub Games section when there is nothing to pop', async () => {
    canGoBack.mockReturnValue(false);
    render(<EventScreen />);
    // The loading state has its own Back; wait for the loaded header.
    await screen.findByText(CLUB.name);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/clubs/club-1/games');
  });

  // The v3 header: the group as a mini tile and its name, and a share
  // button on the right.
  it('shows the group as a mini tile with its name, and a share button', async () => {
    render(<EventScreen />);
    await screen.findByText(CLUB.name);
    expect(screen.getByTestId('game-header-group-tile')).toBeTruthy();
    expect(screen.getByTestId('game-header-group').textContent).toBe(CLUB.name);
    expect(screen.queryByRole('button', { name: 'Add a game' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Share this game' }));
    await vi.waitFor(() =>
      expect(shareGame).toHaveBeenCalledWith(
        'Thursday Mahjong',
        expect.stringContaining('/clubs/club-1/events/event-1'),
      ),
    );
    // On web the link is copied, and the header says so for a moment.
    expect(await screen.findByText('Link copied.')).toBeTruthy();
  });
});

describe('a section that fails does not blank the rest of the screen', () => {
  it('shows a table-load error while the rest of the page still renders', async () => {
    fetchEventTables.mockResolvedValue(null);
    render(<EventScreen />);
    expect(
      await screen.findByText('Could not load the tables for this game.'),
    ).toBeTruthy();
    // The event itself, loaded independently, is unaffected.
    expect(screen.getByText('Thursday Mahjong')).toBeTruthy();
  });
});

describe('member view: what is shown, and what is not', () => {
  it('does not offer the guest-invite email field', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByLabelText("Guest's email address")).toBeNull();
  });

  it('shows the club name for context', async () => {
    render(<EventScreen />);
    expect(await screen.findByText(CLUB.name)).toBeTruthy();
  });

  it('renders the event time in the club timezone, not the device/process one', async () => {
    fetchClub.mockResolvedValue(TOKYO_CLUB);
    // The facts card puts the time on its own line, in lower case.
    const { formatEventTime } = await import('../../lib/events');
    const tokyoWhen = formatEventTime(EVENT.starts_at, 'Asia/Tokyo').toLowerCase();
    const newYorkWhen = formatEventTime(EVENT.starts_at, 'America/New_York').toLowerCase();
    // Guards the fixture itself: if these ever matched, the assertion below
    // would pass regardless of which timezone the screen actually used.
    expect(tokyoWhen).not.toBe(newYorkWhen);

    render(<EventScreen />);
    expect(await screen.findByText(tokyoWhen)).toBeTruthy();
    expect(screen.queryByText(newYorkWhen)).toBeNull();
  });

  it('shows no fee line when neither a fee nor a minimum spend is set', async () => {
    render(<EventScreen />);
    await screen.findByText('The Annexe');
    expect(screen.queryByText(/to play/)).toBeNull();
    expect(screen.queryByText(/min spend/)).toBeNull();
  });

  it('shows the fee line, joining cost-to-play and minimum-spend, when both are set', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, fee_cents: 1500, min_spend_cents: 2000 });
    render(<EventScreen />);
    expect(
      await screen.findByText('$15 to play · $20 min spend'),
    ).toBeTruthy();
  });

  // Task 10 replaced this read-only table row with `TableCard`, which
  // reports the seat count as "free", not raw capacity -- and `lib/bookings`
  // is mocked at the top of this file with `fetchEventSeating` resolving an
  // empty array, so nobody is booked and all 4 of this table's seats are
  // free. It resolves rather than rejects deliberately: this file's tests
  // are about the event's own rendering, not about seating, and a
  // `seatingFailed` state would put an unrelated error banner on every one
  // of them.
  it('renders each table with tier as text, no edit controls', async () => {
    fetchEventTables.mockResolvedValue([
      { id: 'table-1', label: 'Table 1', skill_tier: 'advanced' as const, capacity: 4, position: 1 },
    ]);
    render(<EventScreen />);
    // One table: the section is "The table" and the card names only its level.
    expect(await screen.findByText('The table')).toBeTruthy();
    expect(screen.getByTestId('table-table-1')).toBeTruthy();
    expect(screen.getByText('Advanced')).toBeTruthy();
    // No tier chip buttons -- a member cannot retier a table.
    expect(screen.queryByLabelText('Table 1: Any level')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
  });

  // The section heading over the table list, which no test reached before
  // Task 17 went looking -- it is also the string e2e/visual.spec.ts anchors
  // its event-detail capture on, so a silent change here would take the
  // baseline's own precondition with it. Two capacities that differ, on
  // purpose: every table in this app is created at the default capacity of 4,
  // so a fixture of 4 + 4 would pass just as happily against
  // `tables.length * 4` as against the real sum.
  it('adds up the seats across tables rather than assuming every table is the same size', async () => {
    fetchEventTables.mockResolvedValue([
      { ...TABLE_1, capacity: 4 },
      { id: 'table-2', label: 'Table 2', skill_tier: 'beginner' as const, capacity: 6, position: 2 },
    ]);
    render(<EventScreen />);
    expect(await screen.findByText('Tables')).toBeTruthy();
    expect(screen.getByText('0 of 10 seats')).toBeTruthy();
  });

  it('heads a one-table game "The table", with its seats', async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    render(<EventScreen />);
    expect(await screen.findByText('The table')).toBeTruthy();
    expect(screen.getByText('0 of 4 seats')).toBeTruthy();
    expect(screen.queryByText('Table 1')).toBeNull();
  });

  it('offers no organizer controls at all', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Add a table')).toBeNull();
    expect(screen.queryByText('Edit this game')).toBeNull();
    expect(screen.queryByText('Cancel this game')).toBeNull();
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });

  // The seat-tap redesign's other half: a plain member's occupied seat is
  // not a button at all (no accessibilityRole, no aria-expanded, no click
  // handler) -- not merely "disabled". A rendered `Pressable` a member's
  // tap silently no-ops would still be a lie about what the seat is; this
  // asserts the control itself doesn't exist for them.
  it('does not let a plain member manage anyone\'s seat', async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([
      {
        booking_id: 'booking-1',
        group_id: 'group-1',
        profile_id: 'p1',
        display_name: 'Ravi K.',
        skill_level: null,
        event_table_id: 'table-1',
        status: 'confirmed' as const,
        booked_by: 'p1',
        booked_by_name: 'Ravi K.',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
    ]);
    render(<EventScreen />);
    expect(await screen.findByText('Ravi')).toBeTruthy();
    expect(screen.queryByLabelText("Manage Ravi K.'s seat")).toBeNull();
    expect(screen.queryByText('Move to Table 2')).toBeNull();
    expect(screen.queryByLabelText('Remove Ravi K. from this game')).toBeNull();
    // Nor the member's OWN give-up panel — this seat isn't theirs.
    expect(screen.queryByLabelText('Leave this game')).toBeNull();
  });

  // The gap this fix closes: a member holding a CONFIRMED seat previously
  // had no way to give it up except a host removing them (only a
  // WAITLISTED booking could "Leave the waitlist"). Tapping their own seat
  // now opens the same panel shape a host's own seat gets, but with a
  // single action -- "Leave this game" -- which calls `cancelBooking` on
  // their own booking id via `place_booking`'s sibling, `cancel_booking`.
  it("lets a member give up their own confirmed seat", async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([
      {
        booking_id: 'booking-9',
        group_id: 'group-9',
        profile_id: 'test-user',
        display_name: 'Ada',
        skill_level: null,
        event_table_id: 'table-1',
        status: 'confirmed' as const,
        booked_by: 'test-user',
        booked_by_name: 'Ada',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
    ]);
    render(<EventScreen />);

    expect(
      (await screen.findByLabelText("Manage Ada's seat")).getAttribute(
        'aria-expanded',
      ),
    ).toBe('false');

    fireEvent.click(screen.getByLabelText("Manage Ada's seat"));
    expect(screen.getByLabelText('Leave this game')).toBeTruthy();
    // Not the host's controls -- a plain member's own panel offers no way
    // to move themselves or anyone else, only to leave.
    expect(screen.queryByText(/^Move to /)).toBeNull();
    expect(screen.queryByLabelText('Remove Ada from this game')).toBeNull();

    fireEvent.click(screen.getByLabelText('Leave this game'));
    await vi.waitFor(() =>
      expect(cancelBooking).toHaveBeenCalledWith('booking-9'),
    );
    // Closes the panel and reloads, same as every other booking action on
    // this screen -- a promoted waitlist entry (handled inside
    // `cancel_booking` itself) needs this reload to appear.
    await vi.waitFor(() => expect(fetchEventSeating).toHaveBeenCalledTimes(2));
  });

  // Written when this was the core requirement of the task that shipped
  // this screen: no booking affordance and no "coming soon" badge anywhere,
  // for anyone. Task 10 has since added real booking -- an empty seat's
  // accessibility label reads "Take a seat at …", and a full game offers
  // "Join the waitlist" -- but neither of those, nor anything else on this
  // screen's *initial* render, uses the word "book" (that only appears in
  // the tier-mismatch confirm's "Book anyway?", which needs a tap first).
  // Kept here as a live regression guard against the literal, noisier
  // wording ("Reserve a seat", "Sign up", "Claim a spot") this vocabulary
  // was always meant to keep off the screen. Checked against the screen's
  // full rendered text rather than one specific phrase, so a differently
  // worded control would still be caught.
  it('has no booking affordance and no coming-soon badge anywhere', async () => {
    const { container } = render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    // NOT `container.textContent`: react-native-web renders every <Text> as
    // a separate `<div dir="auto">` with no whitespace between adjacent
    // ones, so plain `.textContent` glues neighbouring labels together
    // ("Thursday Mahjong" + "Book a seat" reads as "...MahjongBook a
    // seat..."). A `\bbook\b` boundary check against that concatenation
    // silently never matches, because there is no non-word character
    // between "Mahjong" and "Book" to anchor the boundary on -- verified by
    // temporarily adding a "Book a seat" button to the screen and watching
    // this assertion still pass against raw textContent. Joining each leaf
    // element's own text with an explicit separator keeps every rendered
    // label distinct, the way a sighted reader (or a screen reader
    // announcing each element) actually encounters them.
    const leaves = Array.from(container.querySelectorAll('*')).filter(
      (el) => el.children.length === 0 && (el.textContent ?? '').trim().length > 0,
    );
    // The one exception: the footer's "Book my seat" (design drift fixes
    // §2.4.7 names it), the screen's primary action for a member not yet in.
    const text = leaves
      .map((el) => el.textContent)
      .filter((label) => label !== 'Book my seat')
      .join(' | ');
    expect(text).not.toMatch(/\bbook\b/i);
    expect(text).not.toMatch(/\breserve\b/i);
    expect(text).not.toMatch(/\bclaim\b/i);
    expect(text).not.toMatch(/\bsign up\b/i);
    expect(text).not.toMatch(/coming soon/i);
  });
});

// The invite-only privacy piece. The database layer already restricts what
// a locked viewer's own `seating` fetch returns -- their row and nobody
// else's -- so these tests prove `canSeeFullRoster` picks the right JSX
// branch given that already-narrowed data. Since game invites (P1,
// 2026-09-24) the roster unlocks on a CONFIRMED booking, table or not;
// waitlisted and pending invites stay locked.
describe('invite-only headcount view', () => {
  const INVITE_ONLY_EVENT = { ...EVENT, game_mode: 'invite_only' as const };

  const WAITLISTED_ME = {
    booking_id: 'booking-waiting',
    group_id: 'group-waiting',
    profile_id: 'test-user',
    display_name: 'Ada',
    skill_level: null,
    event_table_id: null as string | null,
    status: 'waitlisted' as const,
    booked_by: 'test-user',
    booked_by_name: 'Ada',
    group_status: 'waitlisted' as const,
    waitlist_position: 1,
    created_at: '2026-08-20T10:00:00Z',
  };

  const UNPLACED_ME = {
    ...WAITLISTED_ME,
    booking_id: 'booking-unplaced',
    group_id: 'group-unplaced',
    status: 'confirmed' as const,
    group_status: 'confirmed' as const,
    waitlist_position: null,
  };

  const INVITED_ME = {
    ...UNPLACED_ME,
    booking_id: 'booking-invited',
    group_id: 'group-owen',
    status: 'invited' as const,
    booked_by: 'p-owen',
    booked_by_name: 'Owen B.',
    invite_holds_seat: true,
  };

  it('shows only the headcount note, not the tables, to a waitlisted member of an invite-only game', async () => {
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventSeating.mockResolvedValue([WAITLISTED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(8);
    render(<EventScreen />);

    expect(
      await screen.findByText(
        "8 people have accepted. You won't see who else is playing until you have a seat.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('table-table-1')).toBeNull();
    expect(screen.queryByText('Nobody has booked yet.')).toBeNull();
  });

  it('says "1 person has accepted", not "1 people have accepted"', async () => {
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventSeating.mockResolvedValue([WAITLISTED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(1);
    render(<EventScreen />);

    expect(
      await screen.findByText(
        "1 person has accepted. You won't see who else is playing until you have a seat.",
      ),
    ).toBeTruthy();
  });

  it('falls back to a plain mode statement while the headcount is still null', async () => {
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventSeating.mockResolvedValue([WAITLISTED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(null);
    render(<EventScreen />);

    expect(
      await screen.findByText(
        "This is an invite-only game. You won't see who else is playing until you have a seat.",
      ),
    ).toBeTruthy();
  });

  it('tells a pending invitee the roster opens once they accept', async () => {
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventSeating.mockResolvedValue([INVITED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(3);
    render(<EventScreen />);

    expect(
      await screen.findByText(
        "3 people have accepted. You'll see who else is playing once you accept.",
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('table-table-1')).toBeNull();
  });

  it('reveals the full table view to a confirmed member, even before they are placed at a table', async () => {
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([UNPLACED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(8);
    render(<EventScreen />);

    expect(await screen.findByTestId('table-table-1')).toBeTruthy();
    expect(screen.queryByText(/people have accepted/)).toBeNull();
  });

  it('still shows the full table view to the organizer of an invite-only game', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue(INVITE_ONLY_EVENT);
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([WAITLISTED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(8);
    render(<EventScreen />);

    expect(await screen.findByTestId('table-table-1')).toBeTruthy();
    expect(screen.queryByText(/people have accepted/)).toBeNull();
  });

  it('keeps the full table view on an open_play game regardless of status', async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([WAITLISTED_ME]);
    fetchEventAcceptedCount.mockResolvedValue(8);
    render(<EventScreen />);

    expect(await screen.findByTestId('table-table-1')).toBeTruthy();
    expect(screen.queryByText(/people have accepted/)).toBeNull();
  });
});

describe('seat management during a live game', () => {
  // Relative to the real clock, matching this file's own convention for
  // any timestamp that needs to stay "in the past"/"in the future" as time
  // moves on (this file installs no fake timers).
  function liveEvent() {
    return {
      ...EVENT,
      starts_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      ends_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
  }

  // `{ ...TABLE_1, capacity: 1 }`, not plain `TABLE_1` -- deliberately, and
  // a deviation from this describe block's original brief. `TABLE_1`'s
  // capacity is 4, and neither booking below is placed AT this table
  // (`event_table_id: null`, or no booking at all), so a plain `TABLE_1`
  // renders FOUR empty seats sharing the identical accessibility label
  // "Take a seat at Table 1" -- SeatGrid renders one `Pressable` per empty
  // seat regardless of whether `onTakeSeat` is supplied, merely toggling
  // `disabled`/`aria-disabled` on it (components/SeatGrid.tsx's own empty-
  // seat block; see also SeatGrid.test.tsx's "offers no empty seat when the
  // table is full", which gets its zero matches from `empties === 0`, not
  // from `onTakeSeat` being absent). `findByLabelText`/`queryByLabelText`
  // throw on multiple matches rather than returning null/one element, so
  // both tests below would error out on that ambiguity regardless of this
  // fix's own correctness. Capacity 1 leaves exactly one empty seat, the
  // same fixture idiom this file already uses at the "hides Call for a 4th
  // now on a capacity-1 table" test above.
  it('lets a member move their own confirmed, unplaced booking once the game has started', async () => {
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventTables.mockResolvedValue([{ ...TABLE_1, capacity: 1 }]);
    fetchEventSeating.mockResolvedValue([
      {
        booking_id: 'booking-9',
        group_id: 'group-9',
        profile_id: 'test-user',
        display_name: 'Ada',
        skill_level: null,
        event_table_id: null,
        status: 'confirmed' as const,
        booked_by: 'test-user',
        booked_by_name: 'Ada',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
    ]);
    render(<EventScreen />);

    fireEvent.click(await screen.findByLabelText('Take a seat at Table 1'));
    await vi.waitFor(() =>
      expect(placeBooking).toHaveBeenCalledWith('booking-9', 'table-1'),
    );
  });

  // Also a deviation from the brief: `queryByLabelText(...).toBeNull()`
  // cannot pass here, for the same reason documented above -- the empty
  // seat's `Pressable` renders regardless of `onTakeSeat`, so a member with
  // no booking at all still gets a rendered (inert) "Take a seat" control,
  // not an absent one. What actually distinguishes "no seat offered" is the
  // control's own disabled state, the same attribute
  // components/__tests__/SeatGrid.test.tsx already asserts directly
  // ("renders aria-disabled=\"true\" on the empty seat while busy").
  it('still offers no seat at all, for a member with no booking, once the game has started', async () => {
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventTables.mockResolvedValue([{ ...TABLE_1, capacity: 1 }]);
    fetchEventSeating.mockResolvedValue([]);
    render(<EventScreen />);

    const seat = await screen.findByLabelText('Take a seat at Table 1');
    expect(seat.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('overrides are shown quietly, on the field that changed', () => {
  it('annotates only the fields actually overridden, not every field', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      overrides: ['venue_id'],
    });
    fetchSeries.mockResolvedValue({
      id: 'series-1',
      club_id: 'club-1',
      title: 'Thursday Mahjong',
      venue_id: 'venue-0',
      notes: '',
      frequency: 'weekly' as const,
      weekday: 4,
      nth_week: null,
      start_time: '19:00',
      duration_minutes: 180,
      table_count: 1,
      starts_on: '2026-01-01',
      ends_on: null,
      ended_at: null,
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.getByText('Moved from the usual venue')).toBeTruthy();
    expect(screen.queryByText('Moved from the usual time')).toBeNull();
    expect(screen.queryByText('Renamed for this week')).toBeNull();
    expect(screen.queryByText('Different notes for this week')).toBeNull();
  });

  it('says nothing on an occurrence with no overrides', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, series_id: 'series-1', overrides: [] });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Moved from the usual venue')).toBeNull();
    expect(screen.queryByText('Moved from the usual time')).toBeNull();
    expect(screen.queryByText('Renamed for this week')).toBeNull();
    expect(screen.queryByText('Different notes for this week')).toBeNull();
  });

  it('still explains a week whose notes were customised down to nothing', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      notes: '',
      overrides: ['notes'],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.getByText('Different notes for this week')).toBeTruthy();
  });
});

describe('organizer view', () => {
  beforeEach(() => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
  });

  // This button used to push to a compose screen that emailed the
  // confirmed bookings; it now opens an in-app thread with the "Also email
  // everyone" toggle off by default. "Message everyone booked" was left
  // over from the old behaviour, and an organizer's muscle memory would
  // read it as "this emails everyone booked" — which it no longer does.
  it('offers to open the game thread, not the old email-flavoured label', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(
      await screen.findByRole('button', { name: 'Open the game thread' }),
    ).toBeTruthy();
    expect(screen.queryByText('Message everyone booked')).toBeNull();
  });

  describe('date poll', () => {
    it('keeps the sheet open and shows the error inside it when offering fails', async () => {
      offerEventDates.mockResolvedValue({ error: 'Pick dates in the future that differ from each other and from the current date.' });
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      fireEvent.click(await screen.findByRole('button', { name: 'Offer other dates' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Start the poll' }));
      const sheet = await screen.findByTestId('offer-dates-sheet');
      await waitFor(() =>
        expect(within(sheet).getByText(/Pick dates in the future/)).toBeTruthy(),
      );
      expect(screen.getByTestId('offer-dates-sheet')).toBeTruthy();
    });

    it('reloads the poll after a vote fails because it closed', async () => {
      fetchRoster.mockResolvedValue(MEMBER_ROLE);
      const poll = {
        options: [
          { id: null, starts_at: '2030-01-01T00:00:00Z', count: 1, mine: false },
          { id: 'o1', starts_at: '2030-01-02T00:00:00Z', count: 0, mine: false },
        ],
      };
      fetchDatePoll.mockResolvedValue(poll);
      voteEventDates.mockImplementation(async () => {
        fetchDatePoll.mockResolvedValue(null);
        return { error: 'This poll has closed.' };
      });
      render(<EventScreen />);
      const boxes = await screen.findAllByRole('checkbox');
      fireEvent.click(boxes[1]);
      fireEvent.click(screen.getByRole('button', { name: 'Save my dates' }));
      await waitFor(() => expect(screen.queryByText('Which dates work for you?')).toBeNull());
      expect(await screen.findByText('This poll has closed.')).toBeTruthy();
    });
  });

  describe('seat-tap host controls: wired into the event screen', () => {
    const TABLE_2 = {
      id: 'table-2',
      label: 'Table 2',
      skill_tier: 'mixed' as const,
      capacity: 4,
      position: 2,
    };

    const SEATED = {
      booking_id: 'booking-1',
      group_id: 'group-1',
      profile_id: 'p1',
      display_name: 'Ravi K.',
      skill_level: null,
      event_table_id: 'table-1',
      status: 'confirmed' as const,
      booked_by: 'p1',
      booked_by_name: 'Ravi K.',
      group_status: 'confirmed' as const,
      waitlist_position: null,
      created_at: '2026-08-20T10:00:00Z',
    };

    const SEATED_AT_TABLE_2 = {
      ...SEATED,
      booking_id: 'booking-3',
      profile_id: 'p3',
      display_name: 'Priya Nair',
      event_table_id: 'table-2',
      booked_by: 'p3',
      booked_by_name: 'Priya Nair',
    };

    const UNSEATED = {
      ...SEATED,
      booking_id: 'booking-2',
      profile_id: 'p2',
      display_name: 'Mei L.',
      event_table_id: null as string | null,
      booked_by: 'p2',
      booked_by_name: 'Mei L.',
    };

    // Every control on this screen shares one `busy` flag, which a click
    // sets true for the duration of its own request-plus-reload and which
    // a disabled `<button>` genuinely blocks at the DOM level in jsdom
    // (unlike a bare `disabled` style). `fetchEventSeating`'s call count
    // only proves `load()` has STARTED, not that React has committed
    // `busy: false` back to the DOM — so each step below waits on the
    // next control's own `aria-disabled` attribute, the actual precondition
    // for its click to do anything, rather than racing that commit.
    async function waitEnabled(label: string) {
      await vi.waitFor(() =>
        expect(
          screen.getByLabelText(label).getAttribute('aria-disabled'),
        ).not.toBe('true'),
      );
      return screen.getByLabelText(label);
    }

    it('lets the host seat an unplaced booking, move a seated player, and remove them from the game', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([SEATED, UNSEATED]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      // "Seat Mei L. at Table 1" comes from WaitlistPanel's "Coming, not yet
      // seated" section, unaffected by the seat-tap redesign — Mei has no
      // seat to tap in the first place.
      fireEvent.click(await waitEnabled('Seat Mei L. at Table 1'));
      await vi.waitFor(() =>
        expect(placeBooking).toHaveBeenCalledWith('booking-2', 'table-1'),
      );

      // Ravi K. DOES have a seat, so moving or removing him now goes
      // through the seat grid's own tap panel: "Move to …" / "Remove from
      // game" are not on screen at all until his seat is tapped open. The
      // mocked `fetchEventSeating` never changes what it resolves to, so
      // Ravi still renders seated at Table 1 after each reload below —
      // `hostPlace`/`hostRemove` close whatever panel was open (see
      // index.tsx), so his seat has to be re-opened before each action.
      fireEvent.click(await waitEnabled("Manage Ravi K.'s seat"));
      fireEvent.click(await waitEnabled('Move Ravi K. to Table 2'));
      await vi.waitFor(() =>
        expect(placeBooking).toHaveBeenCalledWith('booking-1', 'table-2'),
      );

      fireEvent.click(await waitEnabled("Manage Ravi K.'s seat"));
      fireEvent.click(await waitEnabled('Remove Ravi K. from this game'));
      await vi.waitFor(() =>
        expect(cancelBooking).toHaveBeenCalledWith('booking-1'),
      );
    });

    it('reveals Move/Remove only after tapping the seat, and hides them again once tapped shut', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([SEATED]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      expect(screen.queryByText('Move to Table 2')).toBeNull();
      expect(screen.queryByLabelText('Remove Ravi K. from this game')).toBeNull();
      expect(
        screen.getByLabelText("Manage Ravi K.'s seat").getAttribute('aria-expanded'),
      ).toBe('false');

      fireEvent.click(screen.getByLabelText("Manage Ravi K.'s seat"));
      expect(screen.getByLabelText('Move Ravi K. to Table 2')).toBeTruthy();
      expect(screen.getByLabelText('Remove Ravi K. from this game')).toBeTruthy();
      expect(
        screen.getByLabelText("Manage Ravi K.'s seat").getAttribute('aria-expanded'),
      ).toBe('true');

      fireEvent.click(screen.getByLabelText("Manage Ravi K.'s seat"));
      expect(screen.queryByLabelText('Move Ravi K. to Table 2')).toBeNull();
      expect(screen.queryByLabelText('Remove Ravi K. from this game')).toBeNull();
    });

    // The whole-screen version of "only one panel open at a time": Ravi and
    // Priya sit at DIFFERENT tables, each its own SeatGrid instance, so this
    // is the one place that exercises `openBookingId` actually being shared
    // state rather than something each table tracked for itself.
    it('closes one table\'s open seat panel when another table\'s seat is tapped open', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([SEATED, SEATED_AT_TABLE_2]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.click(screen.getByLabelText("Manage Ravi K.'s seat"));
      expect(screen.getByLabelText('Move Ravi K. to Table 2')).toBeTruthy();

      fireEvent.click(screen.getByLabelText("Manage Priya Nair's seat"));
      expect(screen.queryByLabelText('Move Ravi K. to Table 2')).toBeNull();
      expect(
        screen.getByLabelText("Manage Ravi K.'s seat").getAttribute('aria-expanded'),
      ).toBe('false');
      expect(screen.getByLabelText('Move Priya Nair to Table 1')).toBeTruthy();
      expect(
        screen.getByLabelText("Manage Priya Nair's seat").getAttribute('aria-expanded'),
      ).toBe('true');
    });

    // An organizer is also a member — the empty-seat "book/move yourself"
    // behaviour already treats an organizer's own booking like anyone
    // else's, and this deliberately does the same rather than special-
    // casing "your own seat" as un-tappable. `youId`/`isYou` only ever
    // change the DISPLAYED name ("You" vs. the real one); `seat.name` (the
    // real display name) is what accessibility labels and `onMove`/
    // `onRemove` always use underneath, organizer or not.
    it("lets the host manage their own seat, the same as anybody else's", async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([
        { ...SEATED, booking_id: 'booking-5', profile_id: 'test-user', display_name: 'Ada' },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.click(await waitEnabled("Manage Ada's seat"));
      expect(screen.getByLabelText('Move Ada to Table 2')).toBeTruthy();

      fireEvent.click(await waitEnabled('Remove Ada from this game'));
      await vi.waitFor(() =>
        expect(cancelBooking).toHaveBeenCalledWith('booking-5'),
      );
    });

    // THE BUG this task fixed: an unplaced booking used to be handed to
    // EVERY table's own HostSeating, so "Mei L." (UNSEATED) appeared once
    // per table card with her own "Seat at {that table}" button each time —
    // reading as "unseated and still at the table" wherever a host could
    // place her. She must now appear exactly once, with one seat option per
    // table gathered into that single row.
    it('lists an unplaced booking once, not once per table, with every table offered from there', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([SEATED, UNSEATED]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      expect(await screen.findAllByText('Mei L.')).toHaveLength(1);
      expect(screen.getByLabelText('Seat Mei L. at Table 1')).toBeTruthy();
      expect(screen.getByLabelText('Seat Mei L. at Table 2')).toBeTruthy();
    });

    // "Unseat" is gone: a host who wants somebody off a table moves them or
    // removes them from the game, never parks them in limbo on purpose.
    it('offers no "Unseat" control anywhere', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1, TABLE_2]);
      fetchEventSeating.mockResolvedValue([SEATED, UNSEATED]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByText('Unseat')).toBeNull();
      expect(screen.queryByLabelText('Unseat Ravi K.')).toBeNull();
    });

    // canCallForAFourth is computed and rendered directly by the screen (no
    // separate component anymore — see index.tsx) — this is the one place
    // that computation is actually exercised.
    // Mirrors need_a_fourth_stage's own occupancy check
    // (20260825050000_need_a_fourth.sql), minus the 48-hour window.
    it('offers "Call for a 4th now" once a table is exactly one player short', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEventSeating.mockResolvedValue([
        SEATED,
        { ...SEATED, booking_id: 'booking-3', profile_id: 'p3', display_name: 'Sam T.' },
        { ...SEATED, booking_id: 'booking-4', profile_id: 'p4', display_name: 'Lee C.' },
      ]);
      render(<EventScreen />);
      fireEvent.click(
        await screen.findByLabelText('Call for a fourth at Table 1'),
      );
      await vi.waitFor(() =>
        expect(callForAFourth).toHaveBeenCalledWith('table-1'),
      );
    });

    it('hides "Call for a 4th now" when the table needs more than one more player', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEventSeating.mockResolvedValue([SEATED]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(
        screen.queryByLabelText('Call for a fourth at Table 1'),
      ).toBeNull();
    });

    // The occupancy count alone is not the whole gate: a table that is one
    // short of a game that has already started must not offer the early
    // call either, matching `canBook`/`need_a_fourth_stage`'s own
    // `e.starts_at <= now()` guard.
    it('hides "Call for a 4th now" on a table that is one short but whose game has already started', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEvent.mockResolvedValue({
        ...EVENT,
        starts_at: new Date(Date.now() - 60_000).toISOString(),
      });
      fetchEventSeating.mockResolvedValue([
        SEATED,
        { ...SEATED, booking_id: 'booking-3', profile_id: 'p3', display_name: 'Sam T.' },
        { ...SEATED, booking_id: 'booking-4', profile_id: 'p4', display_name: 'Lee C.' },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(
        screen.queryByLabelText('Call for a fourth at Table 1'),
      ).toBeNull();
    });

    // `needsAFourth` (lib/bookings.ts) and need_a_fourth_stage
    // (20260825050000_need_a_fourth.sql) both open with
    // `if (capacity < 2) return false` / `when t.capacity < 2 then null` --
    // a table that can only ever hold one player can never "need a fourth".
    // The screen's own canCallForAFourth expression must carry the same
    // guard: without it, a capacity-1 table with zero confirmed occupants
    // satisfies `0 === capacity - 1` and would offer a control that
    // call_for_a_fourth's own 23514 check ("table does not need a fourth")
    // can only refuse.
    it('hides "Call for a 4th now" on a capacity-1 table with nobody booked', async () => {
      fetchEventTables.mockResolvedValue([{ ...TABLE_1, capacity: 1 }]);
      fetchEventSeating.mockResolvedValue([]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(
        screen.queryByLabelText('Call for a fourth at Table 1'),
      ).toBeNull();
    });
  });

  it('adds a table', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    fireEvent.click(screen.getByRole('button', { name: 'Add a table' }));
    await vi.waitFor(() => expect(addEventTable).toHaveBeenCalledWith('event-1'));
  });

  it('surfaces the table-cap message verbatim rather than a generic error', async () => {
    addEventTable.mockResolvedValue({
      error: 'This game already has the maximum of 20 tables.',
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    fireEvent.click(screen.getByRole('button', { name: 'Add a table' }));
    expect(
      await screen.findByText('This game already has the maximum of 20 tables.'),
    ).toBeTruthy();
  });

  it('hides Remove on the last remaining table but offers it once there are two', async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByLabelText('Remove Table 1')).toBeNull();

    fetchEventTables.mockResolvedValue([
      TABLE_1,
      { id: 'table-2', label: 'Table 2', skill_tier: 'mixed' as const, capacity: 4, position: 2 },
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Add a table' }));

    const removeButton = await screen.findByLabelText('Remove Table 1');
    fireEvent.click(removeButton);
    await vi.waitFor(() => expect(removeEventTable).toHaveBeenCalledWith('table-1'));
  });

  // "Cancel this game" moved to the Edit screen (game form handoff).
  it('shows the edit pencil, and leaves cancelling to the Edit screen', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.getByRole('button', { name: 'Edit Thursday Mahjong' })).toBeTruthy();
    expect(screen.queryByText('Cancel this game')).toBeNull();
  });

  // Nothing asserted this before -- the old plain `Link`'s `href` was never
  // checked, only its visible text.
  it('opens the edit screen when the pencil is pressed', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Thursday Mahjong' }));
    expect(push).toHaveBeenCalledWith('/clubs/club-1/events/event-1/edit');
  });

  it('offers no organizer controls on a cancelled game', async () => {
    // Cancelled from the Edit screen; the game screen then loads it so.
    fetchEvent.mockResolvedValue({ ...EVENT, status: 'cancelled' as const });
    render(<EventScreen />);

    expect((await screen.findAllByText('Cancelled')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Add a table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Thursday Mahjong' })).toBeNull();
  });

  // Task 11: the "Invite a guest" button used to create a `/join/<token>`
  // link (copy-link flow, identical in shape to the old club-level invite
  // link Task 10 replaced). It is now an email form: filling it in and
  // pressing "Invite a guest" must create the invite via the RPC first,
  // then fire the actual email, in that order -- mirrors
  // app/__tests__/clubs.test.tsx's own tests for the club-level form this
  // one is scoped down from.
  describe('the guest-invite email form', () => {
    // One compact row, so it no longer hides behind its own tile.
    it('shows the email field straight away, with no tile to open it', async () => {
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.getByLabelText("Guest's email address")).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Invite a guest by email' })).toBeNull();
    });

    // The Invite sheet is a bottom sheet over a scrim (SeatSheet's shell),
    // not an inline card, so it can't read as part of the guest form.
    it('opens the Invite sheet as a bottom sheet', async () => {
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      // A host invites from the footer's primary action.
      fireEvent.click(screen.getByRole('button', { name: 'Invite players' }));
      const sheet = await screen.findByTestId('bring-someone-sheet');

      expect(sheet.textContent).toContain("Who's coming?");
      expect(screen.getByTestId('bring-someone-scrim')).toBeTruthy();
    });

    it('creates the invite scoped to this event, then sends the email', async () => {
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.change(screen.getByLabelText("Guest's email address"), {
        target: { value: 'guest@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Invite a guest' }));

      await waitFor(() => expect(sendClubInviteEmail).toHaveBeenCalled());
      const createOrder = createInvite.mock.invocationCallOrder[0];
      const sendOrder = sendClubInviteEmail.mock.invocationCallOrder[0];
      expect(createOrder).toBeLessThan(sendOrder);
      // The fourth argument -- `eventId` -- is what scopes this invite to
      // the game rather than the whole club; `undefined` in the third
      // (display name) slot matches createInvite's own optional parameter,
      // since this form collects no name.
      expect(createInvite).toHaveBeenCalledWith(
        'club-1',
        'guest@example.com',
        undefined,
        'event-1',
      );
      expect(sendClubInviteEmail).toHaveBeenCalledWith('new-invite');
      // The Home invite-card flow, not the old direct-landing one: this
      // invite no longer drops the guest straight onto the event via a
      // clicked link, so the confirmation says where they will actually
      // see it.
      expect(
        await screen.findByText(
          "Invited. They'll see it on their Home screen once they sign in, and it'll seat them at this game.",
        ),
      ).toBeTruthy();
    });

    it('shows the error and never sends an email when createInvite fails', async () => {
      createInvite.mockResolvedValue({
        id: null,
        error: 'That person is already in this club.',
      });
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.change(screen.getByLabelText("Guest's email address"), {
        target: { value: 'guest@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Invite a guest' }));

      expect(
        await screen.findByText('That person is already in this club.'),
      ).toBeTruthy();
      expect(sendClubInviteEmail).not.toHaveBeenCalled();
    });

    it('shows a partial-failure message when the invite is created but the email fails', async () => {
      sendClubInviteEmail.mockResolvedValue({ error: 'Something went wrong.' });
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.change(screen.getByLabelText("Guest's email address"), {
        target: { value: 'guest@example.com' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Invite a guest' }));

      expect(
        await screen.findByText('Invite created, but the email could not be sent.'),
      ).toBeTruthy();
    });

    it('rejects a malformed email address without calling createInvite', async () => {
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');

      fireEvent.change(screen.getByLabelText("Guest's email address"), {
        target: { value: 'not-an-email' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Invite a guest' }));

      expect(await screen.findByText('Please check that email address.')).toBeTruthy();
      expect(createInvite).not.toHaveBeenCalled();
    });
  });
});

// Task 12: wiring check-in into the event screen -- an organizer's link to
// the door screen, and a booked member's own CheckInControl. Both gate on
// `event.check_in_required`; the two roles' windows differ (the organizer's
// carries a 24-hour tail past `ends_at`, the member's does not -- see
// lib/attendance.ts's `checkInOpen` and app/clubs/[id]/events/[eventId]/
// check-in.tsx's own doc comment on the organizer tail), so each gets its
// own event fixture below rather than sharing one "inside the window" event.
describe('check-in', () => {
  const CONFIRMED_BOOKING = {
    booking_id: 'booking-1',
    group_id: 'group-1',
    profile_id: 'test-user',
    display_name: 'Ada',
    skill_level: null,
    event_table_id: 'table-1',
    status: 'confirmed' as const,
    booked_by: 'test-user',
    booked_by_name: 'Ada',
    group_status: 'confirmed' as const,
    waitlist_position: null,
    created_at: '2026-08-20T10:00:00Z',
  };

  // starts_at 30 minutes ago, ends_at an hour from now -- inside both the
  // organizer window (starts_at - 1h .. ends_at + 24h) and the member window
  // (starts_at - 1h .. ends_at, no tail) at the moment each test runs.
  const INSIDE_WINDOW_EVENT = {
    ...EVENT,
    check_in_required: true,
    starts_at: new Date(Date.now() - 30 * 60_000).toISOString(),
    ends_at: new Date(Date.now() + 60 * 60_000).toISOString(),
  };

  // starts_at two days out -- opensAt (starts_at - 1h) is still in the
  // future, so both windows read closed regardless of the tail each one
  // carries.
  const OUTSIDE_WINDOW_EVENT = {
    ...EVENT,
    check_in_required: true,
    starts_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    ends_at: new Date(Date.now() + 2 * 86_400_000 + 3 * 3_600_000).toISOString(),
  };

  describe('the organizer entry point', () => {
    beforeEach(() => {
      fetchRoster.mockResolvedValue(HOST_ROLE);
    });

    it('offers the door list to an organizer when check-in is required', async () => {
      fetchEvent.mockResolvedValue({ ...EVENT, check_in_required: true });
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.getByLabelText('Door list')).toBeTruthy();
    });

    it('offers no door list when the event did not ask for check-in', async () => {
      render(<EventScreen />); // base EVENT: check_in_required is false
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByLabelText('Door list')).toBeNull();
    });

    it('navigates to the door screen', async () => {
      fetchEvent.mockResolvedValue(INSIDE_WINDOW_EVENT);
      render(<EventScreen />);
      fireEvent.click(await screen.findByLabelText('Door list'));
      expect(push).toHaveBeenCalledWith(
        '/clubs/club-1/events/event-1/check-in',
      );
    });

    // Final-review fix (Important 3): event_attendance's reads are
    // deliberately NOT window-bound -- "an organizer can open the list
    // months later and still see the record" (event_attendance's own
    // comment; check-in.tsx:591-602 carries copy for exactly that case).
    // The Door list link is the only in-app route to that read, so it must
    // stay enabled outside the organizer window too, gated on
    // check_in_required alone. The door screen itself still disables its
    // own controls once the window closes -- that assertion lives in
    // check-in.test.tsx, not here.
    it('keeps the door list enabled outside the organizer window -- reads are not window-bound', async () => {
      fetchEvent.mockResolvedValue(OUTSIDE_WINDOW_EVENT);
      render(<EventScreen />);
      const link = await screen.findByLabelText('Door list');
      expect(link.getAttribute('aria-disabled')).not.toBe('true');
      fireEvent.click(link);
      expect(push).toHaveBeenCalledWith(
        '/clubs/club-1/events/event-1/check-in',
      );
    });
  });

  describe("the member's own control", () => {
    it('offers no door list to a plain member', async () => {
      fetchEvent.mockResolvedValue({ ...EVENT, check_in_required: true });
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByLabelText('Door list')).toBeNull();
    });

    it('lets a booked member check themselves in inside the window', async () => {
      fetchEvent.mockResolvedValue(INSIDE_WINDOW_EVENT);
      fetchEventSeating.mockResolvedValue([CONFIRMED_BOOKING]);
      render(<EventScreen />);

      const here = await screen.findByLabelText('Here: you');
      fireEvent.click(here);
      await vi.waitFor(() =>
        expect(recordAttendance).toHaveBeenCalledWith({
          eventId: 'event-1',
          profileId: 'test-user',
          state: 'arrived',
        }),
      );
    });

    it('hides the member control outside the window', async () => {
      fetchEvent.mockResolvedValue(OUTSIDE_WINDOW_EVENT);
      fetchEventSeating.mockResolvedValue([CONFIRMED_BOOKING]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByLabelText('Here: you')).toBeNull();
    });

    // A waitlisted member has no seat, and `record_attendance` refuses them
    // -- drawing a control guaranteed to fail is worse than drawing none
    // (see lib/attendance.ts's own comment on why this gate exists).
    it('hides the member control for a waitlisted booking', async () => {
      fetchEvent.mockResolvedValue(INSIDE_WINDOW_EVENT);
      fetchEventSeating.mockResolvedValue([
        { ...CONFIRMED_BOOKING, status: 'waitlisted' as const, event_table_id: null },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByLabelText('Here: you')).toBeNull();
    });
  });
});

describe('Reset to the series', () => {
  const SERIES = {
    id: 'series-1',
    club_id: 'club-1',
    title: 'Thursday Mahjong',
    venue_id: 'venue-0',
    notes: '',
    frequency: 'weekly' as const,
    weekday: 4,
    nth_week: null,
    start_time: '19:00',
    duration_minutes: 180,
    table_count: 1,
    starts_on: '2026-01-01',
    ends_on: null,
    ended_at: null,
  };

  beforeEach(() => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchSeries.mockResolvedValue(SERIES);
  });

  // A future instant, computed relative to the real clock rather than a
  // hardcoded date, so this test keeps working regardless of when it runs.
  const FUTURE = new Date(Date.now() + 30 * 86_400_000).toISOString();
  const PAST = new Date(Date.now() - 30 * 86_400_000).toISOString();

  it('is offered on a future, customised series occurrence', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: FUTURE,
      overrides: ['venue_id'],
    });
    render(<EventScreen />);
    const resetButton = await screen.findByText('Reset to the series');
    fireEvent.click(resetButton);
    await vi.waitFor(() => expect(resetEventToSeries).toHaveBeenCalledWith('event-1'));
  });

  it('is hidden on an untouched occurrence (no overrides)', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: FUTURE,
      overrides: [],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });

  it('is hidden on a one-off event even if overrides were somehow set', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: null,
      starts_at: FUTURE,
      overrides: ['venue_id'],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });

  it('is hidden on a past occurrence, which the database would refuse to reset', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: PAST,
      overrides: ['venue_id'],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });

  it('is hidden on a cancelled occurrence, which the database would also refuse', async () => {
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: FUTURE,
      status: 'cancelled' as const,
      overrides: ['venue_id'],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });

  it('is hidden from a plain member even on a customised future occurrence', async () => {
    fetchRoster.mockResolvedValue(MEMBER_ROLE);
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: FUTURE,
      overrides: ['venue_id'],
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Reset to the series')).toBeNull();
  });
});

describe('table rounds', () => {
  it("shows a table's recorded rounds", async () => {
    fetchRoster.mockResolvedValue(ROSTER_WITH_RAVI);
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventSeating.mockResolvedValue([SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([ROUND_1]);

    render(<EventScreen />);

    // RoundLog's 2a row: the winner, "Round 1", and the trophy with "+8",
    // announced as one "<name> won <points> points".
    expect(await screen.findByLabelText('Ravi K. won 8 points')).toBeTruthy();
    expect(screen.getByText('+8')).toBeTruthy();
  });

  it('lets an organizer record a round while the game is live', async () => {
    // Recording happens through the seat's own sheet (SeatGrid/SeatSheet),
    // not a picker inside RoundLog -- so this opens Ravi's seat sheet, picks
    // one of the seven fixed point chips, then confirms, matching how SeatGrid
    // itself is exercised elsewhere in this file (e.g. "Manage Ravi K.'s
    // seat" / "Move Ravi K. to Table 2" above).
    fetchRoster.mockResolvedValue(HOST_ROSTER_WITH_RAVI);
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([]);
    recordRound.mockResolvedValue({ round: ROUND_1, error: null });

    render(<EventScreen />);

    fireEvent.click(await screen.findByLabelText("Manage Ravi K.'s seat"));
    fireEvent.click(screen.getByLabelText('30 points'));
    fireEvent.click(
      screen.getByLabelText("Record Ravi K.'s win for 30 points"),
    );

    await waitFor(() =>
      expect(recordRound).toHaveBeenCalledWith({
        tableId: 'table-1',
        winnerProfileId: 'p1',
        points: 30,
      }),
    );
  });

  // Critical #1 from the whole-branch review: `canBook` (which gates
  // `onLeaveSeat`) and `gameLive` (which gates `canRecordRound`) are
  // mutually exclusive by construction -- before vs. after kickoff. Gating
  // SeatGrid's own panel open/close on `onLeaveSeat` alone meant a plain
  // seated member's own seat was unreachable for the ENTIRE window
  // recording a round is legal, since `onLeaveSeat` is never supplied then.
  // This is the primary audience the feature was built for -- a non-
  // organizer recording their own win -- and had no test anywhere in the
  // codebase before this one; every existing recording test used an
  // organizer roster.
  it('lets a plain seated member record their own win while the game is live', async () => {
    fetchRoster.mockResolvedValue(MEMBER_ROLE); // test-user is a plain member, not organizer.
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]); // test-user (Ada) is seated.
    fetchTableRounds.mockResolvedValue([]);
    recordRound.mockResolvedValue({ round: ROUND_1, error: null });

    render(<EventScreen />);

    fireEvent.click(await screen.findByLabelText("Manage Ada's seat"));
    // The organizer bundle never applies to a plain member, and during a
    // live game `onLeaveSeat` isn't supplied either (leaving is only
    // offered before kickoff) -- the panel that opened here must be the
    // recording one, not a Move/Remove or "Leave this game" one.
    expect(screen.queryByLabelText('Leave this game')).toBeNull();
    expect(screen.queryByText(/^Move to /)).toBeNull();
    expect(screen.queryByLabelText('Remove Ada from this game')).toBeNull();

    fireEvent.click(screen.getByLabelText('25 points'));
    fireEvent.click(screen.getByLabelText("Record Ada's win for 25 points"));

    await waitFor(() =>
      expect(recordRound).toHaveBeenCalledWith({
        tableId: 'table-1',
        winnerProfileId: 'test-user',
        points: 25,
      }),
    );
  });

  it('hides the win recorder before the game has started', async () => {
    // EVENT's default fixture starts in the future, so gameLive is false --
    // the same guard assert_round_writable enforces server-side ("this
    // game has not started yet").
    fetchRoster.mockResolvedValue(HOST_ROSTER_WITH_RAVI);
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([]);

    render(<EventScreen />);

    fireEvent.click(await screen.findByLabelText("Manage Ravi K.'s seat"));
    // The sheet opened (Move/Remove are there), but with no win recorder.
    expect(screen.getByLabelText('Remove Ravi K. from this game')).toBeTruthy();
    expect(screen.queryByText('Choose points')).toBeNull();
    expect(screen.queryByLabelText('30 points')).toBeNull();
  });

  // The 2a pinned round bar replaced the per-table timer rows: one bar,
  // above the tab bar, only while the game is live, naming the viewer's own
  // table's next round.
  it('pins the round bar while the game is live, naming the next round', async () => {
    fetchRoster.mockResolvedValue(MEMBER_ROLE);
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([ROUND_1]);

    render(<EventScreen />);

    expect(await screen.findByText('Start round 2 · 15 min')).toBeTruthy();
    expect(screen.getAllByTestId('round-bar')).toHaveLength(1);
  });

  it('has no round bar before the game has started', async () => {
    fetchRoster.mockResolvedValue(MEMBER_ROLE);
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([]);

    render(<EventScreen />);

    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByTestId('round-bar')).toBeNull();
  });

  it('lets only the organizer delete a round', async () => {
    fetchRoster.mockResolvedValue(ROSTER_WITH_RAVI); // 'member', not organizer
    fetchEvent.mockResolvedValue(liveEvent());
    fetchEventSeating.mockResolvedValue([SEATED_RAVI]);
    fetchTableRounds.mockResolvedValue([ROUND_1]);

    render(<EventScreen />);

    await screen.findByLabelText('Ravi K. won 8 points');
    expect(
      screen.queryByRole('button', {
        name: "Delete Ravi K.'s round for 8 points",
      }),
    ).toBeNull();
  });
});

// Task 10: the open-seating half of `seating_mode` -- a 60-70 player night
// with no tables to assign. `fetchEventTables` resolves `[]` throughout
// (there is nothing for this mode to fetch tables for), which also proves
// the header/roster below read entirely off `event.seating_mode` and
// `seating`, not off `tables`.
describe('open seating', () => {
  const OPEN_SEATING_EVENT = {
    ...EVENT,
    seating_mode: 'open_seating' as const,
    capacity: null as number | null,
  };

  const SIGNED_UP_PRIYA = {
    booking_id: 'b-open-1',
    group_id: 'group-open-1',
    profile_id: 'p1',
    display_name: 'Priya Nair',
    skill_level: null,
    event_table_id: null as string | null,
    status: 'confirmed' as const,
    booked_by: 'p1',
    booked_by_name: 'Priya Nair',
    group_status: 'confirmed' as const,
    waitlist_position: null,
    created_at: '2026-08-20T10:00:00Z',
  };

  // Same `group_id` as Priya -- the pair booked together, so the roster
  // should badge both with "Group of 2".
  const SIGNED_UP_SAM = {
    ...SIGNED_UP_PRIYA,
    booking_id: 'b-open-2',
    profile_id: 'p2',
    display_name: 'Sam T.',
    booked_by: 'p1',
    booked_by_name: 'Priya Nair',
  };

  beforeEach(() => {
    fetchEventTables.mockResolvedValue([]);
  });

  it('shows an uncapped headcount, not a table/seat count', async () => {
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA]);
    render(<EventScreen />);
    expect(await screen.findByText('1 signed up')).toBeTruthy();
    expect(screen.getByText("Who's going")).toBeTruthy();
    expect(screen.queryByText(/^\d+ (of \d+ )?seats?$/)).toBeNull();
    expect(screen.queryByText(/^Tables?$|^The table$/)).toBeNull();
  });

  it('appends the cap once the event is capped', async () => {
    fetchEvent.mockResolvedValue({ ...OPEN_SEATING_EVENT, capacity: 60 });
    fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA, SIGNED_UP_SAM]);
    render(<EventScreen />);
    expect(await screen.findByText('2 signed up · 60 spots')).toBeTruthy();
  });

  it('renders a plain roster with a group badge, and no seat grid', async () => {
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA, SIGNED_UP_SAM]);
    render(<EventScreen />);

    // First names under the circles; full names for a screen reader.
    expect(await screen.findByText('Priya')).toBeTruthy();
    expect(screen.getByText('Sam')).toBeTruthy();
    expect(screen.getByLabelText('Priya Nair, group of 2')).toBeTruthy();
    // One "Group of 2" badge per person in the party -- both Priya and Sam
    // share `group_id`, so both rows get the badge.
    expect(screen.getAllByText('Group of 2')).toHaveLength(2);

    // No seat grid at all: no table card, no seat-tap affordances.
    expect(screen.queryByTestId(/^table-/)).toBeNull();
    expect(screen.queryByLabelText(/Take a seat/)).toBeNull();
    expect(screen.queryByLabelText(/Manage .*'s seat/)).toBeNull();
  });

  it('shows no group badge for someone who booked alone', async () => {
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA]);
    render(<EventScreen />);
    expect(await screen.findByText('Priya')).toBeTruthy();
    expect(screen.queryByText(/^Group of/)).toBeNull();
  });

  it('says nobody has signed up yet rather than showing an empty card', async () => {
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventSeating.mockResolvedValue([]);
    render(<EventScreen />);
    expect(await screen.findByText('Nobody has signed up yet.')).toBeTruthy();
  });

  it('shows a load error for the roster rather than the table-load error copy', async () => {
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventSeating.mockResolvedValue(null);
    render(<EventScreen />);
    expect(
      await screen.findByText('Could not load who is coming to this game.'),
    ).toBeTruthy();
    expect(
      screen.queryByText('Could not load the tables for this game.'),
    ).toBeNull();
  });

  // Deliberately NOT the describe-level `fetchEventTables.mockResolvedValue([])`
  // -- that would make this test pass even with the `isOpenSeating` gate at
  // index.tsx deleted outright, since `tables.map(...)` over an empty array
  // renders nothing regardless of the gate. This overrides it back to a real
  // table (`TABLE_1`, capacity 4) with three CONFIRMED occupants seated at
  // it -- `confirmedHere === table.capacity - 1`, the exact occupancy
  // `needsAFourth` (lib/bookings.ts) and the organizer's own inlined
  // `canCallForAFourth` expression (index.tsx, by the "Call for a 4th now"
  // button below) both key off -- on a `canBook`-eligible (published,
  // not-yet-started), `open_play` event, with the signed-in user as host
  // (`fetchRoster` returns `HOST_ROLE`, so the organizer-only button branch
  // is reachable too). If `isOpenSeating` around the tables-vs-roster
  // ternary at index.tsx:924 were ever deleted, `tables.map` would run for
  // this fixture and genuinely render both "Needs a 4th" (on the
  // `TableCard`) and "Call for a 4th now" (the organizer button) --
  // verified by temporarily deleting that gate locally and watching this
  // test fail, then reverting. Only the *rendering* is being proven absent
  // here, not the occupancy math itself, which SeatGrid.test.tsx and this
  // file's own "offers/hides Call for a 4th now" tests already cover
  // directly.
  it('hides "Call for a 4th now" and the "Needs a 4th" tag entirely -- there is no table to fill', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([
      SIGNED_UP_PRIYA,
      {
        booking_id: 'b-t1-1',
        group_id: 'g-t1-1',
        profile_id: 'q1',
        display_name: 'Quinn A.',
        skill_level: null,
        event_table_id: 'table-1',
        status: 'confirmed' as const,
        booked_by: 'q1',
        booked_by_name: 'Quinn A.',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
      {
        booking_id: 'b-t1-2',
        group_id: 'g-t1-2',
        profile_id: 'q2',
        display_name: 'Robin B.',
        skill_level: null,
        event_table_id: 'table-1',
        status: 'confirmed' as const,
        booked_by: 'q2',
        booked_by_name: 'Robin B.',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
      {
        booking_id: 'b-t1-3',
        group_id: 'g-t1-3',
        profile_id: 'q3',
        display_name: 'Jordan P.',
        skill_level: null,
        event_table_id: 'table-1',
        status: 'confirmed' as const,
        booked_by: 'q3',
        booked_by_name: 'Jordan P.',
        group_status: 'confirmed' as const,
        waitlist_position: null,
        created_at: '2026-08-20T10:00:00Z',
      },
    ]);
    render(<EventScreen />);
    // Not `findByText('Priya Nair')` -- her booking's `event_table_id` is
    // `null` (she is an open-seating signup, not seated at any table), so
    // she renders only via the roster branch this test means to prove is
    // NOT bypassed. Waiting on her name would make the negative control
    // above fail for the wrong reason (nothing ever renders her) rather
    // than for the reason this test actually cares about (the tag/button
    // rendering). `Thursday Mahjong` loads either way.
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Call for a 4th now')).toBeNull();
    expect(screen.queryByText('Needs a 4th')).toBeNull();
  });

  // Finding #3 of the final review: `${confirmedRoster.length} signed up`
  // rendered unconditionally, even when `canSeeFullRoster` is false. On an
  // `invite_only` open-seating night nothing is EVER placed at a table
  // (there are no tables), so a non-organizer's own booking's
  // `event_table_id` is null forever and `event_seating` hands them back
  // exactly their own row -- `confirmedRoster.length` was always 1,
  // contradicting the honest `acceptedCount` shown a few lines below in the
  // privacy card. This headcount must use `acceptedCount` instead whenever
  // the full roster is hidden.
  describe('invite-only open seating headcount (privacy)', () => {
    const INVITE_ONLY_OPEN_EVENT = {
      ...OPEN_SEATING_EVENT,
      game_mode: 'invite_only' as const,
    };

    // Exactly what a locked non-organizer's own `event_seating` fetch
    // returns on an invite-only night: their own row, and nobody else's.
    // Waitlisted, since game invites (P1, 2026-09-24) -- a confirmed
    // booking now unlocks the roster, table or not.
    const ONLY_MY_ROW = {
      ...SIGNED_UP_PRIYA,
      profile_id: 'test-user',
      status: 'waitlisted' as const,
      group_status: 'waitlisted' as const,
      waitlist_position: 1,
    };

    it('uses acceptedCount, not the roster length, for a non-organizer', async () => {
      fetchEvent.mockResolvedValue(INVITE_ONLY_OPEN_EVENT);
      fetchEventSeating.mockResolvedValue([ONLY_MY_ROW]);
      fetchEventAcceptedCount.mockResolvedValue(8);
      render(<EventScreen />);

      expect(await screen.findByText('8 signed up')).toBeTruthy();
      expect(screen.queryByText('1 signed up')).toBeNull();
    });

    it('still appends the cap when the event is also capped', async () => {
      fetchEvent.mockResolvedValue({ ...INVITE_ONLY_OPEN_EVENT, capacity: 60 });
      fetchEventSeating.mockResolvedValue([ONLY_MY_ROW]);
      fetchEventAcceptedCount.mockResolvedValue(8);
      render(<EventScreen />);

      expect(await screen.findByText('8 signed up · 60 spots')).toBeTruthy();
    });

    it('falls back to naming just the cap while acceptedCount is still null', async () => {
      fetchEvent.mockResolvedValue({ ...INVITE_ONLY_OPEN_EVENT, capacity: 60 });
      fetchEventSeating.mockResolvedValue([ONLY_MY_ROW]);
      fetchEventAcceptedCount.mockResolvedValue(null);
      render(<EventScreen />);

      expect(await screen.findByText('60 spots')).toBeTruthy();
      expect(screen.queryByText(/signed up/)).toBeNull();
    });

    it('keeps the real roster length for the organizer of the same event', async () => {
      fetchRoster.mockResolvedValue(HOST_ROLE);
      fetchEvent.mockResolvedValue(INVITE_ONLY_OPEN_EVENT);
      fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA, SIGNED_UP_SAM]);
      fetchEventAcceptedCount.mockResolvedValue(8);
      render(<EventScreen />);

      expect(await screen.findByText('2 signed up')).toBeTruthy();
    });
  });

  // The gap this task closes: before this, an open-seating night's only
  // booking-shaped control was "Invite", which books the OPENER as a side
  // effect of bringing someone else -- there was no discoverable "I'm
  // coming" for yourself. Routed entirely through this screen's existing
  // `bookSeat(null)` -- the same tableless path "Join the waitlist" below
  // already calls -- so these tests are really about the button's gating,
  // not a new booking code path.
  describe('the footer\'s "Book my seat" (self-serve)', () => {
    it('books just the viewer via the tableless commitBooking path when tapped', async () => {
      fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
      fetchEventSeating.mockResolvedValue([]);
      render(<EventScreen />);

      fireEvent.click(await screen.findByRole('button', { name: 'Book my seat' }));
      await vi.waitFor(() =>
        expect(commitBooking).toHaveBeenCalledWith({
          eventId: 'event-1',
          players: ['test-user'],
          preferredTableId: null,
          allowSplit: true,
        }),
      );
      // Reuses `bookSeat`'s own reload, same as every other booking action
      // on this screen.
      await vi.waitFor(() => expect(fetchEventSeating).toHaveBeenCalledTimes(2));
    });

    it('does not show Book my seat for a member who already holds a booking', async () => {
      fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
      fetchEventSeating.mockResolvedValue([
        { ...SIGNED_UP_PRIYA, booking_id: 'b-me', profile_id: 'test-user' },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Book my seat' })).toBeNull();
    });

    // Assigned tables too (v3): it takes a seat at the first table with room,
    // the same as tapping one of its Open seats.
    it('books a seat at the first open table on an assigned-tables event', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEventSeating.mockResolvedValue([]);
      render(<EventScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Book my seat' }));
      await vi.waitFor(() =>
        expect(commitBooking).toHaveBeenCalledWith({
          eventId: 'event-1',
          players: ['test-user'],
          preferredTableId: 'table-1',
          allowSplit: true,
        }),
      );
    });

    it('offers no primary action to a member who already has a seat', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEventSeating.mockResolvedValue([
        { ...SIGNED_UP_PRIYA, booking_id: 'b-me', profile_id: 'test-user', event_table_id: 'table-1' },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Book my seat' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Join the waitlist' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Invite players' })).toBeNull();
    });

    it('does not show Book my seat once the game has already started', async () => {
      fetchEvent.mockResolvedValue({
        ...OPEN_SEATING_EVENT,
        starts_at: new Date(Date.now() - 60_000).toISOString(),
      });
      fetchEventSeating.mockResolvedValue([]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Book my seat' })).toBeNull();
    });

    it('does not show Book my seat on a cancelled (not published) game', async () => {
      fetchEvent.mockResolvedValue({
        ...OPEN_SEATING_EVENT,
        status: 'cancelled' as const,
      });
      fetchEventSeating.mockResolvedValue([]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Book my seat' })).toBeNull();
    });
  });

  // The other half of the same gap: a CONFIRMED open-seating booking had no
  // way to give it up at all -- assigned tables gets this for free by
  // tapping your own occupied seat (SeatGrid's panel), but open seating has
  // no seat grid to tap. Routed through the same `leaveSeat`/`cancelBooking`
  // path that seat grid's own panel already calls.
  // v3: the facts card's quiet "Can't make it?", which asks once before
  // giving up the seat.
  describe('"Can\'t make it?" (giving up your own seat)', () => {
    it('shows for a viewer with a confirmed open-seating booking, and cancels it once confirmed', async () => {
      fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
      fetchEventSeating.mockResolvedValue([
        { ...SIGNED_UP_PRIYA, booking_id: 'b-me', profile_id: 'test-user' },
      ]);
      render(<EventScreen />);

      fireEvent.click(await screen.findByRole('button', { name: "Can't make it?" }));
      expect(cancelBooking).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Keep my seat' }));
      expect(screen.queryByRole('button', { name: 'Leave this game' })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: "Can't make it?" }));
      fireEvent.click(screen.getByRole('button', { name: 'Leave this game' }));
      await vi.waitFor(() => expect(cancelBooking).toHaveBeenCalledWith('b-me'));
    });

    it('does not show for a viewer who is only waitlisted (Leave the waitlist covers that)', async () => {
      fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
      fetchEventSeating.mockResolvedValue([
        {
          ...SIGNED_UP_PRIYA,
          booking_id: 'b-me',
          profile_id: 'test-user',
          status: 'waitlisted' as const,
        },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Leave this game' })).toBeNull();
    });

    it('does not show for a viewer with no booking at all', async () => {
      fetchEvent.mockResolvedValue(OPEN_SEATING_EVENT);
      fetchEventSeating.mockResolvedValue([SIGNED_UP_PRIYA]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Leave this game' })).toBeNull();
    });

    // Assigned tables get it too, alongside the tap-your-seat sheet.
    it('shows on an assigned-tables event as well', async () => {
      fetchEventTables.mockResolvedValue([TABLE_1]);
      fetchEventSeating.mockResolvedValue([
        { ...SIGNED_UP_PRIYA, booking_id: 'b-me', profile_id: 'test-user', event_table_id: 'table-1' },
      ]);
      render(<EventScreen />);
      fireEvent.click(await screen.findByRole('button', { name: "Can't make it?" }));
      fireEvent.click(screen.getByRole('button', { name: 'Leave this game' }));
      await vi.waitFor(() => expect(cancelBooking).toHaveBeenCalledWith('b-me'));
    });

    it('does not show once the game has already started', async () => {
      fetchEvent.mockResolvedValue({
        ...OPEN_SEATING_EVENT,
        starts_at: new Date(Date.now() - 60_000).toISOString(),
      });
      fetchEventSeating.mockResolvedValue([
        { ...SIGNED_UP_PRIYA, booking_id: 'b-me', profile_id: 'test-user' },
      ]);
      render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      expect(screen.queryByRole('button', { name: 'Leave this game' })).toBeNull();
    });
  });
});

describe('game invites', () => {
  const OWEN = {
    profile_id: 'p-owen',
    role: 'member' as const,
    display_name: 'Owen B.',
    skill_level: null,
  };

  // Ada (the viewer) invited by Owen, her seat at Table 1 held.
  const INVITED_ADA = {
    ...SEATED_ADA,
    booking_id: 'b-inv',
    group_id: 'g-owen',
    status: 'invited' as const,
    booked_by: 'p-owen',
    booked_by_name: 'Owen B.',
    invite_holds_seat: true,
  };

  // Ravi invited by Owen, his seat at Table 1 held.
  const INVITED_RAVI = {
    ...SEATED_RAVI,
    booking_id: 'b-ravi-inv',
    group_id: 'g-owen',
    status: 'invited' as const,
    booked_by: 'p-owen',
    booked_by_name: 'Owen B.',
    invite_holds_seat: true,
  };

  it('shows the invitee a banner naming the sender and the held table', async () => {
    fetchRoster.mockResolvedValue([...MEMBER_ROLE, OWEN]);
    fetchEventSeating.mockResolvedValue([INVITED_ADA]);
    render(<EventScreen />);
    expect(
      await screen.findByText('Owen B. invited you to this game — Table 1'),
    ).toBeTruthy();
  });

  it("says an invite into a full game would join the waitlist", async () => {
    fetchEventSeating.mockResolvedValue([
      { ...INVITED_ADA, event_table_id: null, invite_holds_seat: false },
    ]);
    render(<EventScreen />);
    expect(
      await screen.findByText("Owen B. invited you to this game — you'd join the waitlist"),
    ).toBeTruthy();
  });

  it('accepts the invite', async () => {
    fetchEventSeating.mockResolvedValue([INVITED_ADA]);
    render(<EventScreen />);
    fireEvent.click(await screen.findByLabelText('Accept the invite'));
    await waitFor(() => expect(acceptBookingInvite).toHaveBeenCalledWith('b-inv'));
  });

  it('declines an open-play invite and stays on the game', async () => {
    fetchEventSeating.mockResolvedValue([INVITED_ADA]);
    render(<EventScreen />);
    fireEvent.click(await screen.findByLabelText('Decline the invite'));
    await waitFor(() => expect(declineBooking).toHaveBeenCalledWith('b-inv'));
    expect(replace).not.toHaveBeenCalledWith('/clubs/club-1/games');
  });

  it('declines an invite-only invite and goes back to the hub Games section', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, game_mode: 'invite_only' as const });
    fetchEventSeating.mockResolvedValue([INVITED_ADA]);
    render(<EventScreen />);
    fireEvent.click(await screen.findByLabelText('Decline the invite'));
    await waitFor(() => expect(declineBooking).toHaveBeenCalledWith('b-inv'));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('/clubs/club-1/games'),
    );
  });

  it('offers an invitee no seat tap and no waitlist -- the invite is their way in', async () => {
    // Table 1 full: three confirmed plus Ada's held seat.
    fetchEventSeating.mockResolvedValue([
      { ...SEATED_RAVI, booking_id: 'c1', profile_id: 'c1', display_name: 'C One' },
      { ...SEATED_RAVI, booking_id: 'c2', profile_id: 'c2', display_name: 'C Two' },
      { ...SEATED_RAVI, booking_id: 'c3', profile_id: 'c3', display_name: 'C Three' },
      INVITED_ADA,
    ]);
    render(<EventScreen />);
    await screen.findByText('Owen B. invited you to this game — Table 1');
    expect(screen.queryByLabelText('Join the waitlist')).toBeNull();
    expect(screen.queryByLabelText('Take a seat at Table 1')).toBeNull();
  });

  it('draws an empty seat as not tappable for an invitee', async () => {
    fetchEventSeating.mockResolvedValue([INVITED_ADA]);
    render(<EventScreen />);
    await screen.findByText('Owen B. invited you to this game — Table 1');
    const seats = screen.getAllByLabelText('Take a seat at Table 1');
    expect(seats[0].getAttribute('aria-disabled')).toBe('true');
  });

  it('shows an organizer who is invited and lets them withdraw it', async () => {
    fetchRoster.mockResolvedValue(HOST_ROSTER_WITH_RAVI);
    fetchEventSeating.mockResolvedValue([INVITED_RAVI]);
    render(<EventScreen />);
    expect(await screen.findByText('Ravi')).toBeTruthy();
    expect(screen.getByText('Invited')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Manage the invite for Ravi K.'));
    fireEvent.click(screen.getByLabelText('Withdraw the invite to Ravi K.'));
    await waitFor(() =>
      expect(withdrawBookingInvite).toHaveBeenCalledWith('b-ravi-inv'),
    );
  });

  it('shows another member an anonymous held seat they cannot manage', async () => {
    fetchRoster.mockResolvedValue(ROSTER_WITH_RAVI);
    fetchEventSeating.mockResolvedValue([
      { ...INVITED_RAVI, profile_id: null, display_name: null },
    ]);
    render(<EventScreen />);
    expect(await screen.findByText('Invited')).toBeTruthy();
    expect(screen.queryByLabelText(/Manage the invite/)).toBeNull();
  });

  it('reads "N playing · M invited" when invites are pending', async () => {
    fetchRoster.mockResolvedValue(ROSTER_WITH_RAVI);
    fetchEventSeating.mockResolvedValue([SEATED_ADA, INVITED_RAVI]);
    render(<EventScreen />);
    expect(await screen.findByText('1 playing · 1 invited')).toBeTruthy();
  });

  it('has no playing/invited line when nobody is invited', async () => {
    fetchRoster.mockResolvedValue(ROSTER_WITH_RAVI);
    fetchEventSeating.mockResolvedValue([SEATED_ADA, SEATED_RAVI]);
    render(<EventScreen />);
    await screen.findByText('Ravi');
    expect(screen.queryByText(/invited$/)).toBeNull();
  });

  it("does not show an invitee the sender's group offer", async () => {
    fetchEventSeating.mockResolvedValue([
      { ...INVITED_ADA, event_table_id: null, invite_holds_seat: false },
    ]);
    fetchOpenOffer.mockResolvedValue({
      id: 'offer-1',
      group_id: 'g-owen',
      offered_seat_count: 2,
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    });
    render(<EventScreen />);
    await screen.findByText("Owen B. invited you to this game — you'd join the waitlist");
    expect(screen.queryByLabelText('Take the 2 seats')).toBeNull();
  });
});

// The name is optional (20261021100000): an unnamed game is headed by the
// same fallback GameRow uses -- lib/home.ts gameHeadline.
describe('an unnamed game', () => {
  it('is headed "Open play" when open', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, title: null });
    render(<EventScreen />);
    expect(await screen.findByText('Open play')).toBeTruthy();
  });

  it('is headed "Private game" when invite-only', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, title: '  ', game_mode: 'invite_only' as const });
    render(<EventScreen />);
    expect(await screen.findByText('Private game')).toBeTruthy();
  });

  it('names the pencil after the fallback for an organizer', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue({ ...EVENT, title: null });
    render(<EventScreen />);
    expect(await screen.findByRole('button', { name: 'Edit Open play' })).toBeTruthy();
  });
});

// The v3 layout (design drift fixes §2.4): the hosting label, the facts
// card's links, the footer's primary action and a host's tap on an Open seat.
describe('game screen v3', () => {
  const seated = (id: string, profile: string, name: string, tableId = 'table-1') => ({
    ...SEATED_ADA,
    booking_id: id,
    group_id: `g-${id}`,
    profile_id: profile,
    display_name: name,
    booked_by: profile,
    booked_by_name: name,
    event_table_id: tableId,
  });

  it('says "You\'re hosting" to a host, and nothing to a member', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    const { unmount } = render(<EventScreen />);
    expect(await screen.findByText("You're hosting")).toBeTruthy();
    unmount();

    fetchRoster.mockResolvedValue(MEMBER_ROLE);
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText("You're hosting")).toBeNull();
  });

  it('puts when and where in the facts card, with Directions to the address', async () => {
    const { Linking } = await import('react-native');
    const openURL = vi.spyOn(Linking, 'openURL').mockResolvedValue(true);
    render(<EventScreen />);
    const facts = await screen.findByTestId('game-facts');
    expect(facts.textContent).toContain('The Annexe');
    expect(await screen.findByText('Newton')).toBeTruthy();
    expect(fetchVenuePlace).toHaveBeenCalledWith('venue-1');

    fireEvent.click(screen.getByRole('link', { name: 'Directions to The Annexe' }));
    expect(openURL).toHaveBeenCalledWith(
      'https://www.google.com/maps/search/?api=1&query=12%20Elm%20St%2C%20Newton',
    );
  });

  it('opens the calendar choices from the facts card', async () => {
    render(<EventScreen />);
    await screen.findByTestId('game-facts');
    expect(screen.queryByTestId('calendar-options')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
    expect(screen.getByTestId('calendar-options')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Google Calendar' })).toBeTruthy();
  });

  it('offers no Add to calendar or Directions on a cancelled game', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, status: 'cancelled' as const });
    render(<EventScreen />);
    await screen.findByTestId('game-facts');
    expect(screen.queryByRole('button', { name: 'Add to calendar' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Directions/ })).toBeNull();
  });

  it('offers "Join the waitlist" in the footer once every seat is taken', async () => {
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([
      seated('b1', 'p1', 'Ravi K.'),
      seated('b2', 'p2', 'Mei L.'),
      seated('b3', 'p3', 'Jo T.'),
      seated('b4', 'p4', 'Sam P.'),
    ]);
    render(<EventScreen />);
    expect(await screen.findByRole('button', { name: 'Join the waitlist' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Book my seat' })).toBeNull();
    expect(screen.getByText('4 of 4 seats')).toBeTruthy();
  });

  it('lets a seated host invite someone to a table by tapping its Open seat', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEventTables.mockResolvedValue([TABLE_1]);
    fetchEventSeating.mockResolvedValue([seated('b1', 'test-user', 'Ada')]);
    render(<EventScreen />);
    const openSeats = await screen.findAllByRole('button', { name: 'Invite someone to Table 1' });
    expect(openSeats).toHaveLength(3);
    fireEvent.click(openSeats[0]);
    expect(await screen.findByTestId('bring-someone-sheet')).toBeTruthy();
  });

  it('keeps the warm-up and the cue cards row off a cancelled game', async () => {
    fetchEvent.mockResolvedValue({ ...EVENT, status: 'cancelled' as const });
    render(<EventScreen />);
    await screen.findByTestId('game-facts');
    expect(screen.queryByRole('button', { name: 'Open cue cards' })).toBeNull();
  });

  it('shows the cue cards row on its own when there is no warm-up', async () => {
    render(<EventScreen />);
    await screen.findByTestId('game-facts');
    expect(screen.getByRole('button', { name: 'Open cue cards' }).textContent).toBe(
      'Cue cards for the table',
    );
  });
});

describe('game screen v3: a host without a seat', () => {
  it('can still join a full game\'s waitlist', async () => {
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEventTables.mockResolvedValue([{ ...TABLE_1, capacity: 1 }]);
    fetchEventSeating.mockResolvedValue([
      { ...SEATED_ADA, booking_id: 'b9', profile_id: 'p9', display_name: 'Kim', booked_by: 'p9' },
    ]);
    render(<EventScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join the waitlist' }));
    await vi.waitFor(() =>
      expect(commitBooking).toHaveBeenCalledWith(
        expect.objectContaining({ players: ['test-user'], preferredTableId: null }),
      ),
    );
    // The footer still invites.
    expect(screen.getByRole('button', { name: 'Invite players' })).toBeTruthy();
  });
});

describe('host turn (batch 4b-1)', () => {
  const ROTATION = [
    { profileId: 'test-user', name: 'Ada Lee', position: 1, venueId: 'v0', placeName: "Ada's place", locality: null },
    { profileId: 'p1', name: 'Carol Smith', position: 2, venueId: 'v1', placeName: "Carol's place", locality: 'Suwanee' },
  ];

  it('asks me to host when I am the asked member', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: 'test-user', host_id: null });
    render(<EventScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Host at my place' }));
    await waitFor(() => expect(answerHostTurn).toHaveBeenCalledWith('event-1', true));
  });

  it('lets me pass', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: 'test-user', host_id: null });
    render(<EventScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pass this time' }));
    await waitFor(() => expect(answerHostTurn).toHaveBeenCalledWith('event-1', false));
  });

  it('shows an organizer "Nobody\'s hosting yet" only on the game the group asks on', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: null, host_id: null });
    fetchHostAskTarget.mockResolvedValue('event-1');
    render(<EventScreen />);
    expect(await screen.findByText("Nobody's hosting yet")).toBeTruthy();
    expect(fetchHostAskTarget).toHaveBeenCalledWith('club-1');
  });

  it('shows no card on a later unhosted game', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: null, host_id: null });
    fetchHostAskTarget.mockResolvedValue('event-0');
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    await waitFor(() => expect(fetchHostAskTarget).toHaveBeenCalled());
    expect(screen.queryByText("Nobody's hosting yet")).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask someone' })).toBeNull();
  });

  it('lets an organizer ask someone else while someone is asked', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: 'p1', host_id: null });
    render(<EventScreen />);
    expect(await screen.findByText("Whose house is next? Carol's turn.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask someone else' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ada Lee' }));
    await waitFor(() => expect(assignHostAsk).toHaveBeenCalledWith('event-1', 'test-user'));
  });

  it('shows no card on a cancelled game', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchRoster.mockResolvedValue(HOST_ROLE);
    fetchEvent.mockResolvedValue({ ...EVENT, status: 'cancelled', host_asked_id: 'p1', host_id: null });
    fetchHostAskTarget.mockResolvedValue('event-1');
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText(/Whose house is next/)).toBeNull();
    expect(screen.queryByText("Nobody's hosting yet")).toBeNull();
  });

  it('shows no card once the game has started', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchEvent.mockResolvedValue({
      ...EVENT,
      starts_at: new Date(Date.now() - 30 * 60_000).toISOString(),
      ends_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      host_asked_id: 'test-user',
      host_id: null,
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByText('Your turn to host. Have it at your place?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pass this time' })).toBeNull();
  });

  it('shows the host in the facts card, and no card, once someone accepted', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, hosts_rotate: true });
    fetchHostRotation.mockResolvedValue(ROTATION);
    fetchEvent.mockResolvedValue({ ...EVENT, host_asked_id: null, host_id: 'p1' });
    render(<EventScreen />);
    expect(await screen.findByText("Carol's hosting \u00b7 Newton")).toBeTruthy();
    expect(screen.queryByText('Host at my place')).toBeNull();
    expect(screen.queryByText("Nobody's hosting yet")).toBeNull();
  });
});

describe('Standing seats', () => {
  const SERIES = {
    id: 'series-1',
    club_id: 'club-1',
    title: 'Thursday Mahjong',
    venue_id: 'venue-0',
    notes: '',
    frequency: 'weekly' as const,
    weekday: 4,
    nth_week: null,
    start_time: '19:00',
    duration_minutes: 180,
    table_count: 1,
    starts_on: '2026-01-01',
    ends_on: null,
    ended_at: null,
  };
  const FUTURE = new Date(Date.now() + 30 * 86_400_000).toISOString();

  it('offers "Hold my seat every week" on a series game, and claims on press', async () => {
    fetchSeries.mockResolvedValue(SERIES);
    fetchEvent.mockResolvedValue({ ...EVENT, series_id: 'series-1', starts_at: FUTURE });
    render(<EventScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hold my seat every week' }));
    await vi.waitFor(() => expect(claimStandingSeat).toHaveBeenCalledWith('series-1'));
    expect(fetchStandingSeats).toHaveBeenCalledWith('series-1', 'club-1');
  });

  it('shows no row on a game that is not part of a series', async () => {
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByRole('button', { name: /Hold my seat/ })).toBeNull();
    expect(fetchStandingSeats).not.toHaveBeenCalled();
  });

  it('shows no row on an invite-only series game', async () => {
    fetchSeries.mockResolvedValue(SERIES);
    fetchEvent.mockResolvedValue({
      ...EVENT,
      series_id: 'series-1',
      starts_at: FUTURE,
      game_mode: 'invite_only',
    });
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    expect(screen.queryByRole('button', { name: /Hold my seat/ })).toBeNull();
  });
});

describe('game recap (batch 4c-1)', () => {
  const PAST = {
    ...EVENT,
    starts_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    ends_at: new Date(Date.now() - 2 * 86_400_000 + 3 * 3_600_000).toISOString(),
  };
  const RECAP = {
    eventId: 'event-1',
    clubId: 'club-1',
    timezone: 'America/New_York',
    milestones: ["The group's 10th game!"],
    winners: [{ name: 'Priya', wins: 2 }],
    photo: null,
    nextGame: null,
  };

  it('shows the recap card after the facts on a finished group game', async () => {
    fetchEvent.mockResolvedValue(PAST);
    fetchGameRecap.mockResolvedValue(RECAP);
    render(<EventScreen />);
    expect(await screen.findByText('Game recap')).toBeTruthy();
    expect(screen.getByText('Priya · 2 wins')).toBeTruthy();
    expect(fetchGameRecap).toHaveBeenCalledWith('event-1');
  });

  it('shows nothing when there is no recap or it fails to load', async () => {
    fetchEvent.mockResolvedValue(PAST);
    fetchGameRecap.mockResolvedValue('error');
    render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    await waitFor(() => expect(fetchGameRecap).toHaveBeenCalled());
    expect(screen.queryByText('Game recap')).toBeNull();
  });

  it('keeps the recap showing when a reload fails to read it', async () => {
    fetchEvent.mockResolvedValue(PAST);
    fetchGameRecap.mockResolvedValueOnce(RECAP).mockResolvedValue('error');
    const { rerender } = render(<EventScreen />);
    expect(await screen.findByText('Game recap')).toBeTruthy();
    // A fresh session object (token refresh) re-runs the load effect.
    useSessionMock.mockReturnValue({
      session: { user: { id: 'test-user' } },
      loading: false,
    });
    rerender(<EventScreen />);
    await waitFor(() => expect(fetchGameRecap).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.getByText('Game recap')).toBeTruthy();
    expect(screen.getByText('Priya · 2 wins')).toBeTruthy();
  });

  it('drops the recap when a reload says there is none', async () => {
    fetchEvent.mockResolvedValue(PAST);
    fetchGameRecap.mockResolvedValueOnce(RECAP).mockResolvedValue(null);
    const { rerender } = render(<EventScreen />);
    expect(await screen.findByText('Game recap')).toBeTruthy();
    useSessionMock.mockReturnValue({
      session: { user: { id: 'test-user' } },
      loading: false,
    });
    rerender(<EventScreen />);
    await waitFor(() => expect(fetchGameRecap).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('Game recap')).toBeNull());
  });

  it("never shows game A's recap on game B when A's read lands late", async () => {
    let resolveA: (recap: typeof RECAP) => void = () => {};
    fetchEvent.mockImplementation(async (id: string) =>
      id === 'event-1' ? PAST : { ...PAST, id: 'event-2', title: 'Game B' },
    );
    fetchGameRecap.mockImplementation((id: string) =>
      id === 'event-1'
        ? new Promise((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve(null),
    );
    const { rerender } = render(<EventScreen />);
    await screen.findByText('Thursday Mahjong');
    await waitFor(() => expect(fetchGameRecap).toHaveBeenCalledWith('event-1'));

    searchParams.eventId = 'event-2';
    rerender(<EventScreen />);
    await screen.findByText('Game B');
    await waitFor(() => expect(fetchGameRecap).toHaveBeenCalledWith('event-2'));

    await act(async () => {
      resolveA(RECAP);
    });
    expect(screen.getByText('Game B')).toBeTruthy();
    expect(screen.queryByText('Game recap')).toBeNull();
    expect(screen.queryByText('Priya · 2 wins')).toBeNull();
  });

  it('does not ask for a recap before the game ends, on a Mahj Night, or when cancelled', async () => {
    for (const event of [
      EVENT,
      { ...PAST, event_type: 'mahj_night' as const },
      { ...PAST, status: 'cancelled' as const },
    ]) {
      fetchEvent.mockResolvedValue(event);
      const { unmount } = render(<EventScreen />);
      await screen.findByText('Thursday Mahjong');
      unmount();
    }
    expect(fetchGameRecap).not.toHaveBeenCalled();
  });
});
