import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' }, Share: { share: vi.fn() } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn() },
}));
const rpc = vi.fn();
const invoke = vi.fn();
const from = vi.fn();
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (...a: unknown[]) => from(...a),
  },
}));

import {
  askForRegularGame,
  convertNightToGroup,
  inKeepPlayingWindow,
  nightMorningAfter,
  wantsMoreLine,
  createMahjNight,
  fetchEventPage,
  fetchMyMahjNights,
  nightAsGame,
  googleCalendarUrl,
  icsFile,
  moneyLine,
  oneMoreLine,
  rsvpErrorMessage,
  setsWarning,
  tableLine,
  submitRsvp,
  voteDatesAsGuest,
} from './mahj-nights';

beforeEach(() => vi.clearAllMocks());

const FACTS = {
  title: 'Friday Mahj',
  startsAt: '2026-12-05T00:00:00Z',
  endsAt: '2026-12-05T03:00:00Z',
  address: '12 Oak Lane, Suwanee',
  details: 'Bring snacks',
  url: 'https://app.mahjhero.com/e/tok',
};

describe('calendar links', () => {
  it('builds a Google Calendar template link in UTC', () => {
    const url = new URL(googleCalendarUrl(FACTS));
    expect(url.searchParams.get('dates')).toBe('20261205T000000Z/20261205T030000Z');
    expect(url.searchParams.get('text')).toBe('Friday Mahj');
    expect(url.searchParams.get('location')).toBe('12 Oak Lane, Suwanee');
  });

  it('builds a one-event .ics with escaped text', () => {
    const ics = icsFile(FACTS, 'e1');
    expect(ics).toContain('DTSTART:20261205T000000Z');
    expect(ics).toContain('LOCATION:12 Oak Lane\\, Suwanee');
    expect(ics).toContain('UID:e1@mahjhero.com');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });
});

describe('createMahjNight', () => {
  it('sends the form to create_mahj_night with the device timezone', async () => {
    rpc.mockResolvedValue({ data: { club_id: 'c1', event_id: 'e1', link_token: 't' }, error: null });
    const result = await createMahjNight({
      name: 'Friday', date: '2026-12-04', startTime: '19:00', durationMinutes: 180,
      address: '12 Oak Lane', area: 'Suwanee', tables: 2, themeId: 'jade',
      beginnersWelcome: true, note: '', sets: 2, money: 'quarters', moneyNote: 'ignored',
    });
    expect(result).toEqual({ data: { clubId: 'c1', eventId: 'e1', linkToken: 't' }, error: null });
    expect(rpc).toHaveBeenCalledWith('create_mahj_night', expect.objectContaining({
      night_name: 'Friday', table_count: 2, theme: 'jade', sets: 2, money: 'quarters', money_text: '',
      night_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }));
  });

  it('passes source through, null when absent', async () => {
    rpc.mockResolvedValue({ data: { club_id: 'c1', event_id: 'e1', link_token: 't' }, error: null });
    const base = {
      name: '', date: '2026-12-04', startTime: '19:00', durationMinutes: 180,
      address: 'x', area: '', tables: 2, themeId: 'jade',
      beginnersWelcome: true, note: '', sets: 2, money: 'none' as const, moneyNote: '',
    };
    await createMahjNight({ ...base, source: 'home_hero' });
    expect(rpc.mock.calls.at(-1)![1]).toMatchObject({ source: 'home_hero' });
    await createMahjNight(base);
    expect(rpc.mock.calls.at(-1)![1]).toMatchObject({ source: null });
  });

  it('turns a past start into a sentence', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'that start time has already passed' } });
    const result = await createMahjNight({
      name: '', date: '2020-01-01', startTime: '19:00', durationMinutes: 180,
      address: 'x', area: '', tables: 1, themeId: 'jade', beginnersWelcome: false, note: '',
      sets: 1, money: 'none', moneyNote: '',
    });
    expect(result.error).toBe('That start time has already passed.');
  });
});

describe('the edge function calls', () => {
  it('fetches the page by token and secret', async () => {
    invoke.mockResolvedValue({ data: { page: { title: 'x' } }, error: null });
    await fetchEventPage('tok', 'sec');
    expect(invoke).toHaveBeenCalledWith('mahj-night?token=tok&r=sec', { method: 'GET' });
  });

  it('adds the vote secret as v only when one is given', async () => {
    invoke.mockResolvedValue({ data: { page: { title: 'x' } }, error: null });
    await fetchEventPage('tok', 'sec', 'vsec');
    expect(invoke).toHaveBeenLastCalledWith('mahj-night?token=tok&r=sec&v=vsec', { method: 'GET' });
    await fetchEventPage('tok', null, null);
    expect(invoke).toHaveBeenLastCalledWith('mahj-night?token=tok', { method: 'GET' });
  });

  it('reads a 404 as not found', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
    expect(await fetchEventPage('tok', null)).toEqual({ page: null, error: 'not_found' });
  });

  it('maps an RSVP refusal to a sentence', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: { json: async () => ({ error: 'full' }) } },
    });
    const result = await submitRsvp({
      token: 'tok', name: 'A', email: 'a@b.co', status: 'going', isBeginner: false,
      isTeacher: false, bringsSet: false, hasCard: false, secret: null,
    });
    expect(result).toEqual({ outcome: 'error', message: rsvpErrorMessage('full') });
  });
});

describe('fetchMyMahjNights', () => {
  const row = {
    club_id: 'c1', event_id: 'e1', title: 'Friday Mahj', starts_at: '2026-12-05T00:00:00Z',
    ends_at: '2026-12-05T03:00:00Z', timezone: 'America/New_York', area: 'Suwanee',
    link_token: 't1', theme_id: 'jade', cancelled: false, is_host: false,
    rsvp_status: 'maybe', going_count: 5, seats: 8,
  };

  it('reads my nights, with my part in each, from my_mahj_nights', async () => {
    rpc.mockResolvedValue({ data: [row], error: null });
    const nights = await fetchMyMahjNights();
    expect(rpc).toHaveBeenCalledWith('my_mahj_nights');
    expect(nights?.[0]).toMatchObject({ title: 'Friday Mahj', linkToken: 't1', isHost: false, rsvpStatus: 'maybe', goingCount: 5, seats: 8 });
  });

  it('turns a night into a Games row tagged with my part, opening its page', async () => {
    rpc.mockResolvedValue({ data: [row, { ...row, event_id: 'e2', is_host: true, rsvp_status: null }, { ...row, event_id: 'e3', rsvp_status: 'waitlist' }], error: null });
    const nights = (await fetchMyMahjNights()) ?? [];
    const rows = nights.map(nightAsGame);
    expect(rows.map((g) => g.myStatus)).toEqual(['maybe', 'hosting', 'waitlisted']);
    expect(rows[0]).toMatchObject({ clubName: 'Mahj Night', seatsTaken: 5, capacity: 8, linkToken: 't1', venueName: 'Suwanee' });
  });
});

describe("the planner's wording", () => {
  it('reads tables of four, filled in order', () => {
    expect(tableLine([4, 3, 0], [4, 4, 4])).toBe('Table 1 full · Table 2: 3 of 4 · Table 3: open');
  });

  it('says how many more make a full table', () => {
    expect(oneMoreLine([4, 3, 0], [4, 4, 4])).toBe('1 more makes a full table');
    expect(oneMoreLine([2, 0], [4, 4])).toBe('2 more make a full table');
    expect(oneMoreLine([4, 4], [4, 4])).toBeNull();
    expect(oneMoreLine([4, 0], [4, 4])).toBeNull();
  });

  it('shows the money choice', () => {
    expect(moneyLine('none', '')).toBe('No money');
    expect(moneyLine('quarters', '')).toBe('Quarters');
    expect(moneyLine('host_choice', ' A dollar a game ')).toBe('A dollar a game');
  });

  it('warns when the yeses outgrow the sets', () => {
    expect(setsWarning(10, 3, 2)).toBe('You have 10 going and 2 sets. Ask someone to bring a set, or cap at 8.');
    expect(setsWarning(8, 3, 2)).toBeNull();
    expect(setsWarning(5, 2, 0)).toBe('You have 5 going and no sets. Ask someone to bring a set.');
    // Never more tables than planned, however many sets.
    expect(setsWarning(9, 2, 5)).toBe('You have 9 going and 5 sets. Ask someone to bring a set, or cap at 8.');
  });
});

describe('askForRegularGame', () => {
  it('posts the wants_more action with the secret', async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    expect(await askForRegularGame('tok', 's'.repeat(32))).toEqual({ error: null });
    expect(invoke).toHaveBeenCalledWith('mahj-night', {
      method: 'POST',
      body: { action: 'wants_more', token: 'tok', secret: 's'.repeat(32) },
    });
  });

  it('sends no secret when there is none, and says so on failure', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 404 } } });
    expect((await askForRegularGame('tok', null)).error).toBe('Could not send that. Try again.');
    expect(invoke).toHaveBeenCalledWith('mahj-night', { method: 'POST', body: { action: 'wants_more', token: 'tok' } });
  });
});

describe('convertNightToGroup', () => {
  it('converts, then sends each invite email', async () => {
    rpc.mockResolvedValue({ data: { club_id: 'c1', invite_ids: ['i1', 'i2'] }, error: null });
    invoke.mockResolvedValueOnce({ data: {}, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'x' } });
    const result = await convertNightToGroup('c1', ' Friday Tiles ', ' Fridays ');
    expect(rpc).toHaveBeenCalledWith('convert_night_to_group', {
      target_club: 'c1',
      group_name: 'Friday Tiles',
      group_rhythm: 'Fridays',
    });
    expect(invoke).toHaveBeenCalledWith('send-club-invite', { body: { inviteId: 'i1' } });
    expect(invoke).toHaveBeenCalledWith('send-club-invite', { body: { inviteId: 'i2' } });
    expect(result).toEqual({ clubId: 'c1', unsent: 1, error: null });
  });

  it('maps the refusals to plain words and sends nothing', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'already a group' } });
    expect((await convertNightToGroup('c1', 'x', '')).error).toBe('This night is already a group.');
    rpc.mockResolvedValue({ data: null, error: { message: 'the night has not ended yet' } });
    expect((await convertNightToGroup('c1', 'x', '')).error).toBe('You can do this once the night is over.');
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('the Keep playing? window', () => {
  it('opens at 8am the morning after, in the night\'s timezone', () => {
    // Ends 10pm Friday Dec 4 in New York (03:00Z Saturday).
    expect(nightMorningAfter('2026-12-05T03:00:00Z', 'America/New_York').toISOString()).toBe(
      '2026-12-05T13:00:00.000Z',
    );
    // Ends 12:30am Saturday: the morning after is Sunday.
    expect(nightMorningAfter('2026-12-05T05:30:00Z', 'America/New_York').toISOString()).toBe(
      '2026-12-06T13:00:00.000Z',
    );
    expect(nightMorningAfter('2026-12-05T03:00:00Z', 'America/Los_Angeles').toISOString()).toBe(
      '2026-12-05T16:00:00.000Z',
    );
  });

  it('follows a daylight-saving change overnight', () => {
    // Ends 10pm Saturday Nov 7 2026 EDT; Sunday 8am is EST.
    expect(nightMorningAfter('2026-11-08T02:00:00Z', 'America/New_York').toISOString()).toBe(
      '2026-11-08T13:00:00.000Z',
    );
  });

  it('lasts 14 days', () => {
    const ends = '2026-12-05T03:00:00Z';
    expect(inKeepPlayingWindow(ends, 'America/New_York', new Date('2026-12-05T12:59:00Z'))).toBe(false);
    expect(inKeepPlayingWindow(ends, 'America/New_York', new Date('2026-12-05T13:00:00Z'))).toBe(true);
    expect(inKeepPlayingWindow(ends, 'America/New_York', new Date('2026-12-19T12:59:00Z'))).toBe(true);
    expect(inKeepPlayingWindow(ends, 'America/New_York', new Date('2026-12-19T13:00:00Z'))).toBe(false);
  });
});

describe('wantsMoreLine', () => {
  it('names who asked', () => {
    expect(wantsMoreLine([])).toBeNull();
    expect(wantsMoreLine(['Gus'])).toBe('Gus wants a regular game');
    expect(wantsMoreLine(['Gus', 'Yara'])).toBe('Gus and Yara want a regular game');
    expect(wantsMoreLine(['Gus', 'Yara', 'Ana'])).toBe('Gus, Yara and Ana want a regular game');
  });
});

describe('voteDatesAsGuest', () => {
  const input = { token: 'tok', currentWorks: true, optionIds: ['o1'], name: 'Ada', secret: null };

  it('posts the vote_dates body and returns the secret, storing nothing', async () => {
    invoke.mockResolvedValue({ data: { secret: 'v'.repeat(32) }, error: null });
    expect(await voteDatesAsGuest(input)).toEqual({ secret: 'v'.repeat(32) });
    expect(invoke).toHaveBeenCalledWith('mahj-night', {
      method: 'POST',
      body: { action: 'vote_dates', token: 'tok', currentWorks: true, optionIds: ['o1'], name: 'Ada' },
    });
  });

  it('sends the saved secret, and passes a null secret through', async () => {
    invoke.mockResolvedValue({ data: { secret: null }, error: null });
    expect(await voteDatesAsGuest({ ...input, secret: 'abc' })).toEqual({ secret: null });
    expect(invoke).toHaveBeenCalledWith('mahj-night', {
      method: 'POST',
      body: expect.objectContaining({ secret: 'abc' }),
    });
  });

  it('maps poll_closed and rate_limited to sentences', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'poll_closed' }) } } });
    expect(await voteDatesAsGuest(input)).toEqual({ error: 'This poll has closed.' });
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'rate_limited' }) } } });
    expect(await voteDatesAsGuest(input)).toEqual({ error: 'Too many tries. Wait a few minutes and try again.' });
  });

  it('maps poll_changed to the latest-poll sentence, not the name prompt', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'poll_changed' }) } } });
    expect(await voteDatesAsGuest(input)).toEqual({ error: "The dates changed. Here's the latest poll." });
  });

  it('falls back to a generic sentence when the call throws', async () => {
    invoke.mockRejectedValue(new Error('offline'));
    expect('error' in (await voteDatesAsGuest(input))).toBeTruthy();
  });
});
