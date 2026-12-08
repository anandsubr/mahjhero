import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import EventPageScreen from '../e/[token]';
import type { EventPage } from '../../lib/mahj-nights';

const push = vi.fn();
const setParams = vi.fn();
const replace = vi.fn();
const params: { token: string; r?: string; created?: string } = { token: 'tok_abcdefghijklmnopqrstuvwx' };

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => params,
  useRouter: () => ({ push, setParams, replace }),
}));
vi.mock('expo-router/head', () => ({ default: () => null }));

const SESSION: { session: unknown; loading: boolean } = { session: null, loading: false };
vi.mock('../../lib/session', () => ({ useSession: () => SESSION }));

const fetchEventPage = vi.fn();
const submitRsvp = vi.fn();
const claimMyRsvps = vi.fn();
const saveRsvpSecret = vi.fn();
const loadRsvpSecret = vi.fn();
const setRsvpTable = vi.fn(async () => true);
const askForRegularGame = vi.fn();
const convertNightToGroup = vi.fn();
const voteDatesAsGuest = vi.fn();
const loadVoteSecret = vi.fn();
const saveVoteSecret = vi.fn();
vi.mock('../../lib/date-poll', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/date-poll')>()),
  loadVoteSecret: (...a: unknown[]) => loadVoteSecret(...a),
  saveVoteSecret: (...a: unknown[]) => saveVoteSecret(...a),
}));
vi.mock('../../lib/mahj-nights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/mahj-nights')>()),
  fetchEventPage: (...a: unknown[]) => fetchEventPage(...a),
  submitRsvp: (...a: unknown[]) => submitRsvp(...a),
  claimMyRsvps: (...a: unknown[]) => claimMyRsvps(...a),
  saveRsvpSecret: (...a: unknown[]) => saveRsvpSecret(...a),
  loadRsvpSecret: (...a: unknown[]) => loadRsvpSecret(...a),
  setRsvpTable: (...a: unknown[]) => setRsvpTable(...(a as [])),
  askForRegularGame: (...a: unknown[]) => askForRegularGame(...a),
  convertNightToGroup: (...a: unknown[]) => convertNightToGroup(...a),
  voteDatesAsGuest: (...a: unknown[]) => voteDatesAsGuest(...a),
}));

const PUBLIC: EventPage = {
  tier: 'public',
  title: 'Friday Mahj',
  host_first_name: 'Priya',
  starts_at: '2026-12-05T00:00:00Z',
  ends_at: '2026-12-05T03:00:00Z',
  timezone: 'America/New_York',
  area: 'Suwanee',
  status: 'published',
  theme_id: 'peony',
  beginners_welcome: true,
  tables: 2,
  seats: 8,
  going_count: 3,
  money_norm: 'quarters',
  money_note: '',
  table_counts: [3, 0],
  table_capacities: [4, 4],
  my_rsvp: null,
};

const GUEST: EventPage = {
  ...PUBLIC,
  tier: 'guest',
  club_id: 'c1',
  event_id: 'e1',
  note: 'Bring snacks',
  address: '12 Oak Lane, Suwanee, GA',
  going_names: ['Ana', 'Ben'],
  my_rsvp: {
    name: 'Ana Lopez', email: 'ana@example.com', status: 'going', is_beginner: false,
    can_teach: false, brings_set: false, has_card: false,
  },
  my_table: 1,
};

const HOST: EventPage = {
  ...GUEST,
  tier: 'host',
  my_rsvp: null,
  link_token: 'tok_abcdefghijklmnopqrstuvwx',
  link_enabled: true,
  beginner_count: 1,
  host_sets: 1,
  guest_sets: 1,
  card_count: 0,
  rsvps: [
    { id: 'r1', name: 'Ana Lopez', email: 'ana@example.com', status: 'going', is_beginner: true, can_teach: false, brings_set: true, has_card: false, signed_in: false, created_at: '', table: 1, table_pinned: false },
    { id: 'r2', name: 'Cat Wu', email: 'cat@example.com', status: 'maybe', is_beginner: false, can_teach: false, brings_set: false, has_card: false, signed_in: false, created_at: '', table: null, table_pinned: false },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  delete params.r;
  delete params.created;
  SESSION.session = null;
  loadRsvpSecret.mockResolvedValue(null);
  loadVoteSecret.mockResolvedValue(null);
  fetchEventPage.mockResolvedValue({ page: PUBLIC, error: null });
});

describe('the event page', () => {
  it('footer hidden for host, shown for guest and signed-out visitors', async () => {
    const FOOTER = 'Made with MahjHero · Host your own Mahj Night';
    const first = render(<EventPageScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.getByText(FOOTER)).toBeTruthy();
    first.unmount();

    fetchEventPage.mockResolvedValue({ page: GUEST, error: null });
    const second = render(<EventPageScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.getByText(FOOTER)).toBeTruthy();
    second.unmount();

    fetchEventPage.mockResolvedValue({ page: HOST, error: null });
    render(<EventPageScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.queryByText(FOOTER)).toBeNull();
  });

  it('shows the public view: no address, no guest list, an RSVP form', async () => {
    render(<EventPageScreen />);
    expect(await screen.findByText('Friday Mahj')).toBeTruthy();
    expect(screen.getByText('Hosted by Priya')).toBeTruthy();
    expect(screen.getByText('Suwanee')).toBeTruthy();
    expect(screen.getByText('Beginners welcome')).toBeTruthy();
    expect(screen.getByText('Tables · 3 going')).toBeTruthy();
    expect(screen.getByText('Table 1: 3 of 4 · Table 2: open')).toBeTruthy();
    expect(screen.getByText('1 more makes a full table')).toBeTruthy();
    expect(screen.getByText('Quarters')).toBeTruthy();
    expect(screen.queryByText(/Oak Lane/)).toBeNull();
    expect(screen.getByTestId('rsvp-form')).toBeTruthy();
    expect(screen.queryByTestId('add-to-calendar')).toBeNull();
  });

  it('keeps the secret from an email link in this browser', async () => {
    params.r = 's'.repeat(32);
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    expect(saveRsvpSecret).toHaveBeenCalledWith(params.token, 's'.repeat(32));
    expect(fetchEventPage).toHaveBeenCalledWith(params.token, 's'.repeat(32), null);
  });

  it('sends an RSVP and reloads with the new secret', async () => {
    submitRsvp.mockResolvedValue({ outcome: 'created', secret: 'n'.repeat(32) });
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ana Lopez' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: "I'm new" }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'I can bring a set (with racks)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await waitFor(() =>
      expect(submitRsvp).toHaveBeenCalledWith({
        token: params.token, name: 'Ana Lopez', email: 'ana@example.com',
        status: 'going', isBeginner: true, isTeacher: false, bringsSet: true, hasCard: false,
        secret: null,
      }),
    );
    await waitFor(() => expect(saveRsvpSecret).toHaveBeenCalledWith(params.token, 'n'.repeat(32)));
    expect(fetchEventPage).toHaveBeenLastCalledWith(params.token, 'n'.repeat(32), null);
  });

  it('says so when that email already RSVP\'d', async () => {
    submitRsvp.mockResolvedValue({ outcome: 'exists' });
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Someone' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    expect(await screen.findByText(/already RSVP'd with that email/)).toBeTruthy();
  });

  it('offers the waitlist when every seat is taken', async () => {
    fetchEventPage.mockResolvedValue({
      page: { ...PUBLIC, going_count: 8, table_counts: [4, 4] },
      error: null,
    });
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    expect(screen.getByText('Table 1 full · Table 2 full')).toBeTruthy();
    expect(screen.getByText(/Every seat is taken/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join the waitlist' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Maybe' }));
    expect(screen.queryByText(/Every seat is taken/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Send RSVP' })).toBeTruthy();
  });

  it('lets a waitlisted guest claim a seat once one opens', async () => {
    submitRsvp.mockResolvedValue({ outcome: 'updated', secret: 's'.repeat(32), status: 'going' });
    loadRsvpSecret.mockResolvedValue('s'.repeat(32));
    fetchEventPage.mockResolvedValue({
      page: {
        ...PUBLIC,
        going_count: 7,
        table_counts: [4, 3],
        my_rsvp: { name: 'Wes', email: 'wes@example.com', status: 'waitlist', is_beginner: false, can_teach: true, brings_set: true, has_card: false },
      },
      error: null,
    });
    render(<EventPageScreen />);
    expect(await screen.findByText("You're on the waitlist")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Count me in' }));
    await waitFor(() =>
      expect(submitRsvp).toHaveBeenCalledWith({
        token: params.token, name: 'Wes', email: 'wes@example.com', status: 'going',
        isBeginner: false, isTeacher: true, bringsSet: true, hasCard: false, secret: 's'.repeat(32),
      }),
    );
  });

  it("tells a guest who said yes their table", async () => {
    fetchEventPage.mockResolvedValue({ page: GUEST, error: null });
    render(<EventPageScreen />);
    expect(await screen.findByText("You're at Table 1")).toBeTruthy();
  });

  it('shows the host the sets, the warning and the seating plan, and moves a guest', async () => {
    fetchEventPage.mockResolvedValue({
      page: { ...HOST, going_count: 10, tables: 3, guest_sets: 1, table_counts: [4, 4, 2], table_capacities: [4, 4, 4] },
      error: null,
    });
    render(<EventPageScreen />);
    expect(await screen.findByText('Sets: 2 (1 yours, 1 from guests)')).toBeTruthy();
    expect(screen.getByText('You have 10 going and 2 sets. Ask someone to bring a set, or cap at 8.')).toBeTruthy();
    expect(screen.getByText('New · Bringing a set')).toBeTruthy();
    expect(screen.getByTestId('seating-plan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ana Lopez' }));
    expect(screen.getByText('Moving Ana Lopez. Pick a table.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move to Table 3' }));
    await waitFor(() => expect(setRsvpTable).toHaveBeenCalledWith('r1', 3));
  });

  it('shows a guest who said yes the address, the note, who is going and the calendar', async () => {
    fetchEventPage.mockResolvedValue({ page: GUEST, error: null });
    render(<EventPageScreen />);
    expect(await screen.findByText('12 Oak Lane, Suwanee, GA')).toBeTruthy();
    expect(screen.getByText('Bring snacks')).toBeTruthy();
    expect(screen.getByText('Priya, Ana, Ben')).toBeTruthy();
    expect(screen.getByText("You're going")).toBeTruthy();
    expect(screen.getByTestId('add-to-calendar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with a code' }));
    expect(push).toHaveBeenCalledWith(`/sign-in?next=${encodeURIComponent(`/e/${params.token}`)}`);
  });

  it('claims RSVPs before loading for a signed-in guest, and offers the game', async () => {
    SESSION.session = { user: { id: 'u1' } };
    fetchEventPage.mockResolvedValue({ page: GUEST, error: null });
    render(<EventPageScreen />);
    await screen.findByText('12 Oak Lane, Suwanee, GA');
    expect(claimMyRsvps).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open the game' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/e1');
  });

  it('shows the host the guest list and link controls, not the RSVP form', async () => {
    params.created = '1';
    fetchEventPage.mockResolvedValue({ page: HOST, error: null });
    render(<EventPageScreen />);
    expect(await screen.findByText('Your night is ready')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share link' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(screen.getByText('Going (1)')).toBeTruthy();
    expect(screen.getByText('Maybe (1)')).toBeTruthy();
    expect(screen.getByText(/1 new to mahjong/)).toBeTruthy();
    expect(screen.queryByTestId('rsvp-form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the night' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/events/e1/edit');
  });

  it('gives a signed-out visitor the wordmark and a Sign in that comes back here', async () => {
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    fireEvent.click(screen.getByRole('link', { name: 'About MahjHero' }));
    expect(push).toHaveBeenCalledWith('/welcome');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(push).toHaveBeenCalledWith(`/sign-in?next=${encodeURIComponent(`/e/${params.token}`)}`);
  });

  it('gives a signed-in visitor a way back to Home', async () => {
    SESSION.session = { user: { id: 'u1' } };
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
    expect(replace).toHaveBeenCalledWith('/home');
  });

  it('keeps the header on the not-found page', async () => {
    fetchEventPage.mockResolvedValue({ page: null, error: 'not_found' });
    render(<EventPageScreen />);
    await screen.findByText("This invite isn't open");
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
  });

  it('says the invite is not open for an unknown or switched-off link', async () => {
    fetchEventPage.mockResolvedValue({ page: null, error: 'not_found' });
    render(<EventPageScreen />);
    expect(await screen.findByText("This invite isn't open")).toBeTruthy();
  });
  describe('after the night (Keep playing?)', () => {
    const OVER_GUEST: EventPage = { ...GUEST, night_over: true, converted: false, group_name: null };

    it('asks a guest who came whether they want a regular game, and tells the host', async () => {
      askForRegularGame.mockResolvedValue({ error: null });
      loadRsvpSecret.mockResolvedValue('s'.repeat(32));
      fetchEventPage.mockResolvedValue({ page: OVER_GUEST, error: null });
      render(<EventPageScreen />);
      expect(await screen.findByText('Want a regular game?')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: "I'd play again" }));
      await waitFor(() => expect(askForRegularGame).toHaveBeenCalledWith(params.token, 's'.repeat(32)));
      expect(await screen.findByText("Thanks. We've let Priya know you'd like to play again.")).toBeTruthy();
      expect(screen.queryByRole('button', { name: "I'd play again" })).toBeNull();
    });

    it('remembers a guest already asked', async () => {
      fetchEventPage.mockResolvedValue({
        page: { ...OVER_GUEST, my_rsvp: { ...OVER_GUEST.my_rsvp!, wants_more: true } },
        error: null,
      });
      render(<EventPageScreen />);
      expect(await screen.findByText("Thanks. We've let Priya know you'd like to play again.")).toBeTruthy();
    });

    it('does not ask before the night is over, once it is a group, or a maybe', async () => {
      for (const page of [
        GUEST,
        { ...OVER_GUEST, converted: true, group_name: 'Friday Tiles' },
        { ...OVER_GUEST, my_rsvp: { ...OVER_GUEST.my_rsvp!, status: 'maybe' as const } },
      ]) {
        fetchEventPage.mockResolvedValue({ page, error: null });
        const { unmount } = render(<EventPageScreen />);
        await screen.findByText('Friday Mahj');
        expect(screen.queryByTestId('regular-game')).toBeNull();
        unmount();
      }
    });

    it('offers the host Keep playing? with who asked, and turns the night into a group', async () => {
      convertNightToGroup.mockResolvedValue({ clubId: 'c1', unsent: 0, error: null });
      fetchEventPage.mockResolvedValue({
        page: { ...HOST, night_over: true, converted: false, keep_playing: true, wants_more_names: ['Gus', 'Yara'] },
        error: null,
      });
      render(<EventPageScreen />);
      expect(await screen.findByText('Keep playing?')).toBeTruthy();
      expect(screen.getByText('Gus and Yara want a regular game')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Make it a group' }));
      const name = (await screen.findByLabelText('Group name')) as HTMLInputElement;
      expect(name.value).toBe('Friday Mahj');
      fireEvent.change(name, { target: { value: 'Friday Tiles' } });
      fireEvent.change(screen.getByLabelText('When do you usually play?'), { target: { value: 'First Fridays' } });
      fireEvent.click(screen.getByRole('button', { name: 'Start the group' }));
      await waitFor(() => expect(convertNightToGroup).toHaveBeenCalledWith('c1', 'Friday Tiles', 'First Fridays'));
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/clubs/c1'));
    });

    it('shows the error and stays put when converting fails', async () => {
      convertNightToGroup.mockResolvedValue({ clubId: null, unsent: 0, error: 'This night is already a group.' });
      fetchEventPage.mockResolvedValue({ page: { ...HOST, night_over: true, keep_playing: true }, error: null });
      render(<EventPageScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Make it a group' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Start the group' }));
      expect(await screen.findByText('This night is already a group.')).toBeTruthy();
      expect(replace).not.toHaveBeenCalled();
    });

    it('shows no Keep playing? outside its window', async () => {
      fetchEventPage.mockResolvedValue({ page: { ...HOST, night_over: true, keep_playing: false }, error: null });
      render(<EventPageScreen />);
      await screen.findByText('Guest list');
      expect(screen.queryByTestId('keep-playing')).toBeNull();
    });

    it('links the host to the group once the night is one', async () => {
      fetchEventPage.mockResolvedValue({
        page: { ...HOST, night_over: true, converted: true, group_name: 'Friday Tiles', keep_playing: false },
        error: null,
      });
      render(<EventPageScreen />);
      expect(await screen.findByText('This night is now Friday Tiles')).toBeTruthy();
      expect(screen.queryByTestId('keep-playing')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Open the group' }));
      expect(replace).toHaveBeenCalledWith('/clubs/c1');
    });
  });
});

describe('the date poll', () => {
  // 2026-12-12 7pm and 2026-12-13 7pm in New York.
  const POLL = {
    options: [
      { id: null, starts_at: '2026-12-13T00:00:00Z', count: 2, mine: false },
      { id: 'o1', starts_at: '2026-12-14T00:00:00Z', count: 1, mine: false },
    ],
  };
  const withPoll = (page: EventPage): EventPage => ({ ...page, date_poll: POLL });

  it('shows nothing without a poll', async () => {
    render(<EventPageScreen />);
    await screen.findByText('Friday Mahj');
    expect(screen.queryByText('Which dates work for you?')).toBeNull();
  });

  it('shows a public viewer the poll above the RSVP form, asking for a name', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    render(<EventPageScreen />);
    const title = await screen.findByText('Which dates work for you?');
    const form = screen.getByTestId('rsvp-form');
    expect(title.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByLabelText('Your name').length).toBeGreaterThan(1);
  });

  async function vote(name = 'Ada') {
    const boxes = await screen.findAllByRole('checkbox', { name: /pm$/ });
    fireEvent.click(boxes[0]);
    const nameField = screen.queryAllByLabelText('Your name')[0] as HTMLInputElement | undefined;
    if (nameField && name) fireEvent.change(nameField, { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Save my dates' }));
  }

  it('posts a guest vote, keeps the secret and reloads with it', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    voteDatesAsGuest.mockResolvedValue({ secret: 'v'.repeat(32) });
    render(<EventPageScreen />);
    await vote('Ada');
    await waitFor(() =>
      expect(voteDatesAsGuest).toHaveBeenCalledWith({
        token: params.token, currentWorks: true, optionIds: [], name: 'Ada', secret: null,
      }),
    );
    await waitFor(() => expect(saveVoteSecret).toHaveBeenCalledWith(params.token, 'v'.repeat(32)));
    await waitFor(() =>
      expect(fetchEventPage).toHaveBeenLastCalledWith(params.token, null, 'v'.repeat(32)),
    );
  });

  it('sends the saved vote secret on load and asks for no name', async () => {
    loadVoteSecret.mockResolvedValue('v'.repeat(32));
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    render(<EventPageScreen />);
    await screen.findByText('Which dates work for you?');
    expect(fetchEventPage).toHaveBeenCalledWith(params.token, null, 'v'.repeat(32));
    // Only the RSVP form's name field remains.
    expect(screen.getAllByLabelText('Your name')).toHaveLength(1);
  });

  it('forgets a stale vote secret on invalid_name and asks for a name, keeping the ticks', async () => {
    loadVoteSecret.mockResolvedValue('v'.repeat(32));
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    voteDatesAsGuest.mockResolvedValueOnce({ error: 'Add your name.' });
    voteDatesAsGuest.mockResolvedValueOnce({ secret: 'w'.repeat(32) });
    render(<EventPageScreen />);
    await vote('');
    await waitFor(() => expect(saveVoteSecret).toHaveBeenCalledWith(params.token, ''));
    // Now the card asks for a name (poll card + RSVP form), and the tick stays.
    await waitFor(() => expect(screen.getAllByLabelText('Your name')).toHaveLength(2));
    expect(screen.getAllByRole('checkbox', { name: /pm$/ })[0].getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getAllByLabelText('Your name')[0], { target: { value: 'Ada' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save my dates' }));
    await waitFor(() =>
      expect(voteDatesAsGuest).toHaveBeenLastCalledWith(
        expect.objectContaining({ name: 'Ada', secret: null }),
      ),
    );
  });

  it('uses the RSVP name for a guest and asks for none', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(GUEST), error: null });
    voteDatesAsGuest.mockResolvedValue({ secret: 'v'.repeat(32) });
    render(<EventPageScreen />);
    await vote('');
    await waitFor(() =>
      expect(voteDatesAsGuest).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ana Lopez' })),
    );
  });

  it('votes as a member when signed in, saving no secret', async () => {
    SESSION.session = { user: { id: 'u1' } };
    // A signed-in group member reads the page with tier 'guest'.
    fetchEventPage.mockResolvedValue({ page: withPoll({ ...PUBLIC, tier: 'guest' }), error: null });
    voteDatesAsGuest.mockResolvedValue({ secret: null });
    render(<EventPageScreen />);
    await vote('');
    await waitFor(() => expect(voteDatesAsGuest).toHaveBeenCalled());
    expect(saveVoteSecret).not.toHaveBeenCalled();
  });

  it('asks a signed-in non-member (tier public) for a name', async () => {
    SESSION.session = { user: { id: 'u1' } };
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    render(<EventPageScreen />);
    await screen.findByText('Which dates work for you?');
    expect(screen.getAllByLabelText('Your name').length).toBeGreaterThan(1);
  });

  it('reloads on a changed poll and keeps the saved vote secret', async () => {
    loadVoteSecret.mockResolvedValue('v'.repeat(32));
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    voteDatesAsGuest.mockResolvedValue({ error: "The dates changed. Here's the latest poll." });
    render(<EventPageScreen />);
    await vote('');
    expect(await screen.findByText("The dates changed. Here's the latest poll.")).toBeTruthy();
    await waitFor(() => expect(fetchEventPage.mock.calls.length).toBeGreaterThan(1));
    expect(saveVoteSecret).not.toHaveBeenCalled();
  });

  it('does not call the function without a name', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    render(<EventPageScreen />);
    await vote('');
    expect(voteDatesAsGuest).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save my dates' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('says so when the poll has closed, and reloads', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    voteDatesAsGuest.mockResolvedValue({ error: 'This poll has closed.' });
    render(<EventPageScreen />);
    await vote('Ada');
    expect(await screen.findByText('This poll has closed.')).toBeTruthy();
    await waitFor(() => expect(fetchEventPage.mock.calls.length).toBeGreaterThan(1));
  });

  it('shows another error and keeps the card', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(PUBLIC), error: null });
    voteDatesAsGuest.mockResolvedValue({ error: 'Too many tries. Wait a few minutes and try again.' });
    render(<EventPageScreen />);
    await vote('Ada');
    expect(await screen.findByText('Too many tries. Wait a few minutes and try again.')).toBeTruthy();
    expect(screen.getByText('Which dates work for you?')).toBeTruthy();
  });

  it('gives the host a note and the game link instead of a card', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll(HOST), error: null });
    render(<EventPageScreen />);
    expect(
      await screen.findByText('Your date poll is open. Choose a date from the game screen.'),
    ).toBeTruthy();
    expect(screen.queryByText('Which dates work for you?')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows no poll on a cancelled night', async () => {
    fetchEventPage.mockResolvedValue({ page: withPoll({ ...PUBLIC, status: 'cancelled' }), error: null });
    render(<EventPageScreen />);
    await screen.findByText('This night was cancelled.');
    expect(screen.queryByText('Which dates work for you?')).toBeNull();
  });
});
