import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const replace = vi.fn();
let segments = ['clubs', '[id]', '(hub)', 'games'];
// Lets a test swap in a section that reads the hub context.
const slot = vi.hoisted(() => ({ impl: null as null | (() => React.ReactElement) }));
// The latest focus callback, so a test can simulate the hub regaining
// focus (e.g. coming back from club settings).
const focus = vi.hoisted(() => ({ cb: null as null | (() => void | (() => void)) }));

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
  Slot: () => (slot.impl ? slot.impl() : <div data-testid="slot" />),
  useRouter: () => ({ push, replace, back: vi.fn() }),
  useLocalSearchParams: () => ({ id: 'c1' }),
  useSegments: () => segments,
  // Runs on mount like the real hook's first focus; re-focus is simulated
  // by calling `focus.cb` again.
  useFocusEffect: (cb: () => void | (() => void)) => {
    focus.cb = cb;
    useEffect(cb, [cb]);
  },
}));

const useSessionMock = vi.fn(
  (): { session: { user: { id: string } } | null; loading: boolean } => ({
    session: { user: { id: 'me' } },
    loading: false,
  }),
);
vi.mock('../../lib/session', () => ({ useSession: () => useSessionMock() }));

const fetchClub = vi.fn();
const fetchMyRoles = vi.fn();
const fetchMemberCount = vi.fn();
vi.mock('../../lib/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/clubs')>();
  return {
    ...actual,
    fetchClub: (...args: unknown[]) => fetchClub(...args),
    fetchMyRoles: (...args: unknown[]) => fetchMyRoles(...args),
    fetchMemberCount: (...args: unknown[]) => fetchMemberCount(...args),
  };
});

const getClubCoverUrl = vi.fn();
vi.mock('../../lib/club-cover', () => ({
  getClubCoverUrl: (...args: unknown[]) => getClubCoverUrl(...args),
}));

const fetchGroupLinkSettings = vi.fn();
const shareGroupLink = vi.fn();
vi.mock('../../lib/group-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/group-link')>();
  return {
    ...actual,
    fetchGroupLinkSettings: (...args: unknown[]) => fetchGroupLinkSettings(...args),
    shareGroupLink: (...args: unknown[]) => shareGroupLink(...args),
  };
});

const fetchClubTheme = vi.fn();
vi.mock('../../lib/club-theme', () => ({
  fetchClubTheme: (...args: unknown[]) => fetchClubTheme(...args),
}));

import ClubHubLayout from '../clubs/[id]/(hub)/_layout';
import ClubIndex from '../clubs/[id]/index';
import { useClubHub } from '../../components/hub/ClubHubContext';

function ReloadProbe() {
  const { club, reloadClub } = useClubHub();
  return (
    <button type="button" data-testid="probe" onClick={() => void reloadClub()}>
      {club.name}
    </button>
  );
}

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
};

const LINK = {
  link_token: 'tok_abcdefghijklmnopqrstuvwx',
  link_enabled: true,
  link_requires_approval: false,
  area: '',
};

beforeEach(() => {
  vi.clearAllMocks();
  slot.impl = null;
  segments = ['clubs', '[id]', '(hub)', 'games'];
  useSessionMock.mockReturnValue({ session: { user: { id: 'me' } }, loading: false });
  fetchClub.mockResolvedValue(CLUB);
  fetchMyRoles.mockResolvedValue([{ club_id: 'c1', role: 'member' }]);
  fetchMemberCount.mockResolvedValue(7);
  getClubCoverUrl.mockResolvedValue(null);
  fetchGroupLinkSettings.mockResolvedValue(LINK);
  shareGroupLink.mockResolvedValue('shared');
  fetchClubTheme.mockResolvedValue(null);
});

describe('club hub layout', () => {
  it('redirects the club index to the Games section', () => {
    render(<ClubIndex />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/clubs/c1/games');
  });

  it('redirects signed-out visitors to sign-in', () => {
    useSessionMock.mockReturnValue({ session: null, loading: false });
    render(<ClubHubLayout />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/sign-in');
  });

  it('renders the header over the active section, marking it selected', async () => {
    segments = ['clubs', '[id]', '(hub)', 'members'];
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Riverside Mah Jongg')).toBeTruthy());
    expect(screen.getByTestId('slot')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Members' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByLabelText('Group settings')).toBeNull();
    expect(getClubCoverUrl).not.toHaveBeenCalled();
  });

  it('shows organizers the gear and routes back, settings and sections', async () => {
    fetchMyRoles.mockResolvedValue([{ club_id: 'c1', role: 'co_organizer' }]);
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByLabelText('Group settings')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Group settings'));
    expect(push).toHaveBeenCalledWith('/clubs/c1/settings');
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    expect(replace).toHaveBeenCalledWith('/clubs/c1/board');
    fireEvent.click(screen.getByLabelText('Back to home'));
    expect(replace).toHaveBeenCalledWith('/home');
  });

  it('draws no theme band for a group without a theme', async () => {
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Riverside Mah Jongg')).toBeTruthy());
    expect(fetchClubTheme).toHaveBeenCalledWith('c1');
    expect(screen.queryByTestId(/^theme-(band|art)-/)).toBeNull();
  });

  it("draws the group's theme band in the header", async () => {
    fetchClubTheme.mockResolvedValue('dottie');
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByTestId('theme-band-dottie')).toBeTruthy());
  });

  it("shares the group's join link from the header while it is on", async () => {
    render(<ClubHubLayout />);
    fireEvent.click(await screen.findByLabelText('Invite people to this group'));
    expect(fetchGroupLinkSettings).toHaveBeenCalledWith('c1');
    expect(shareGroupLink).toHaveBeenCalledWith('Riverside Mah Jongg', LINK.link_token);
  });

  it('keeps the hub, sharing the code, when the link is off or unreadable', async () => {
    fetchGroupLinkSettings.mockResolvedValue(null);
    render(<ClubHubLayout />);
    fireEvent.click(await screen.findByLabelText('Invite people to this group'));
    expect(shareGroupLink).not.toHaveBeenCalled();
  });

  it('loads the member count with the club and shows it in the header', async () => {
    render(<ClubHubLayout />);
    expect(await screen.findByText('7 members')).toBeTruthy();
    expect(fetchMemberCount).toHaveBeenCalledWith('c1');
    expect(fetchClub).toHaveBeenCalledWith('c1');
    expect(fetchMyRoles).toHaveBeenCalledWith('me');
  });

  it('starts all three reads in parallel', async () => {
    fetchClub.mockReturnValue(new Promise(() => {}));
    render(<ClubHubLayout />);
    await waitFor(() => expect(fetchMemberCount).toHaveBeenCalledTimes(1));
    expect(fetchMyRoles).toHaveBeenCalledTimes(1);
  });

  it('does not fetch a cover URL, even when the club has a cover photo', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, cover_path: 'c1/x.jpg' });
    render(<ClubHubLayout />);
    await screen.findByText('Riverside Mah Jongg');
    expect(getClubCoverUrl).not.toHaveBeenCalled();
    expect(screen.queryByTestId('club-hub-cover-photo')).toBeNull();
  });

  it('still shows the hub, without a count, when the member count fails', async () => {
    fetchMemberCount.mockResolvedValue(null);
    render(<ClubHubLayout />);
    await screen.findByText('Riverside Mah Jongg');
    expect(screen.queryByText(/members?$/)).toBeNull();
    expect(screen.queryByText('Could not load this group.')).toBeNull();
  });

  it('shows an error with Retry when the club fails to load', async () => {
    fetchClub.mockResolvedValueOnce(null);
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Could not load this group.')).toBeTruthy());
    expect(screen.queryByTestId('slot')).toBeNull();
    fireEvent.click(screen.getByLabelText('Retry'));
    await waitFor(() => expect(screen.getByText('Riverside Mah Jongg')).toBeTruthy());
    expect(fetchClub).toHaveBeenCalledTimes(2);
  });

  it('shows a back button to Home while loading, on the page background', () => {
    fetchClub.mockReturnValue(new Promise(() => {}));
    render(<ClubHubLayout />);
    const skeleton = screen.getByTestId('club-hub-header-skeleton');
    // colors.bg (#faf5ee), like the real header.
    expect(getComputedStyle(skeleton).backgroundColor).toBe('rgb(250, 245, 238)');
    fireEvent.click(screen.getByLabelText('Back to home'));
    expect(replace).toHaveBeenCalledWith('/home');
  });

  it('keeps the ready hub when a background reload fails', async () => {
    slot.impl = () => <ReloadProbe />;
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByTestId('probe')).toBeTruthy());
    fetchClub.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByTestId('probe'));
    await waitFor(() => expect(fetchClub).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.queryByText('Could not load this group.')).toBeNull();
    expect(screen.getByTestId('probe').textContent).toBe('Riverside Mah Jongg');
  });

  it('a successful background reload updates the club', async () => {
    slot.impl = () => <ReloadProbe />;
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByTestId('probe')).toBeTruthy());
    fetchClub.mockResolvedValueOnce({ ...CLUB, name: 'Renamed Club' });
    fireEvent.click(screen.getByTestId('probe'));
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('Renamed Club'));
    expect(screen.queryByTestId('club-hub-header-skeleton')).toBeNull();
  });

  it('reloads the club when it regains focus, e.g. back from settings', async () => {
    render(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Riverside Mah Jongg')).toBeTruthy());
    // The first focus is the mount, which the initial load already covers.
    expect(fetchClub).toHaveBeenCalledTimes(1);
    fetchClub.mockResolvedValueOnce({ ...CLUB, name: 'Renamed in settings' });
    fetchMemberCount.mockResolvedValueOnce(8);
    await act(async () => {
      focus.cb?.();
    });
    await waitFor(() => expect(screen.getByText('Renamed in settings')).toBeTruthy());
    expect(screen.getByText('8 members')).toBeTruthy();
    expect(fetchClub).toHaveBeenCalledTimes(2);
  });

  it('fetches once on a cold open where the user id arrives late', async () => {
    useSessionMock.mockReturnValue({ session: null, loading: true });
    const { rerender } = render(<ClubHubLayout />);
    expect(fetchClub).not.toHaveBeenCalled();
    useSessionMock.mockReturnValue({ session: { user: { id: 'me' } }, loading: false });
    rerender(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Riverside Mah Jongg')).toBeTruthy());
    await act(async () => {});
    expect(fetchClub).toHaveBeenCalledTimes(1);
  });

  it('still offers Retry when the initial load fails on a late-arriving user id', async () => {
    useSessionMock.mockReturnValue({ session: null, loading: true });
    const { rerender } = render(<ClubHubLayout />);
    fetchClub.mockResolvedValueOnce(null);
    useSessionMock.mockReturnValue({ session: { user: { id: 'me' } }, loading: false });
    rerender(<ClubHubLayout />);
    await waitFor(() => expect(screen.getByText('Could not load this group.')).toBeTruthy());
    expect(screen.getByLabelText('Retry')).toBeTruthy();
    expect(fetchClub).toHaveBeenCalledTimes(1);
  });

  it('does not reload on focus while the hub is still loading', async () => {
    fetchClub.mockReturnValueOnce(new Promise(() => {}));
    render(<ClubHubLayout />);
    await act(async () => {
      focus.cb?.();
    });
    expect(fetchClub).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('club-hub-header-skeleton')).toBeTruthy();
  });
});
