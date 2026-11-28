import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
const canGoBack = vi.fn(() => true);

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
const fetchMyRoles = vi.fn();
const setClubCode = vi.fn();
const setDefaultGameMode = vi.fn();
const setClubAdvanced = vi.fn();
vi.mock('../../lib/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/clubs')>();
  return {
    ...actual,
    fetchClub: (...args: unknown[]) => fetchClub(...args),
    fetchMyRoles: (...args: unknown[]) => fetchMyRoles(...args),
    setClubCode: (...args: unknown[]) => setClubCode(...args),
    setDefaultGameMode: (...args: unknown[]) => setDefaultGameMode(...args),
    setClubAdvanced: (...args: unknown[]) => setClubAdvanced(...args),
  };
});

const uploadClubCover = vi.fn();
const removeClubCover = vi.fn();
const setClubCoverColor = vi.fn();
const getClubCoverUrl = vi.fn();
vi.mock('../../lib/club-cover', () => ({
  uploadClubCover: (...args: unknown[]) => uploadClubCover(...args),
  removeClubCover: (...args: unknown[]) => removeClubCover(...args),
  setClubCoverColor: (...args: unknown[]) => setClubCoverColor(...args),
  getClubCoverUrl: (...args: unknown[]) => getClubCoverUrl(...args),
}));

const pickImages = vi.fn();
vi.mock('../../lib/attachments', () => ({
  pickImages: (...args: unknown[]) => pickImages(...args),
}));

import ClubSettingsScreen from '../clubs/[id]/settings';

const CLUB = {
  id: 'c1',
  name: 'Riverside Mah Jongg',
  slug: 'riverside',
  rhythm: '',
  visibility: 'private' as const,
  timezone: 'America/New_York',
  default_game_mode: 'open_play' as const,
  code: 'TEST1',
  cover_path: null as string | null,
  cover_color: 'accent2_800' as const,
  advanced_enabled: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  canGoBack.mockReturnValue(true);
  useSessionMock.mockReturnValue({ session: { user: { id: 'me' } }, loading: false });
  fetchClub.mockResolvedValue(CLUB);
  fetchMyRoles.mockResolvedValue([{ club_id: 'c1', role: 'host' }]);
  getClubCoverUrl.mockResolvedValue(null);
  uploadClubCover.mockResolvedValue({ error: null });
  removeClubCover.mockResolvedValue({ error: null });
  setClubCoverColor.mockResolvedValue({ error: null });
  setDefaultGameMode.mockResolvedValue({ error: null });
  setClubAdvanced.mockResolvedValue({ error: null });
});

describe('access', () => {
  it('redirects signed-out visitors to sign-in', () => {
    useSessionMock.mockReturnValue({ session: null, loading: false });
    render(<ClubSettingsScreen />);
    expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/sign-in');
  });

  it('redirects a plain member to the Games section', async () => {
    fetchMyRoles.mockResolvedValue([{ club_id: 'c1', role: 'member' }]);
    render(<ClubSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('redirect').getAttribute('data-href')).toBe('/clubs/c1/games'),
    );
  });

  it('lets a co-organizer in', async () => {
    fetchMyRoles.mockResolvedValue([{ club_id: 'c1', role: 'co_organizer' }]);
    render(<ClubSettingsScreen />);
    expect(await screen.findByText('Group settings')).toBeTruthy();
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('shows an error with Retry when the club fails to load', async () => {
    fetchClub.mockResolvedValueOnce(null);
    render(<ClubSettingsScreen />);
    expect(await screen.findByText('Could not load this group.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Retry'));
    expect(await screen.findByText('Group settings')).toBeTruthy();
  });

  it('goes back to the hub, or replaces to Games with nothing to pop', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByLabelText('Back to the group'));
    expect(back).toHaveBeenCalled();
    canGoBack.mockReturnValue(false);
    fireEvent.click(screen.getByLabelText('Back to the group'));
    expect(replace).toHaveBeenCalledWith('/clubs/c1/games');
  });
});

describe('cover', () => {
  // The group header no longer shows a cover, so settings hides the Cover
  // section (SHOW_COVER = false) -- even when a photo is saved.
  it('shows no cover photo, colour or swatches', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, cover_path: 'c1/a.jpg' });
    getClubCoverUrl.mockResolvedValue('https://example.com/a.jpg');
    render(<ClubSettingsScreen />);
    expect(await screen.findByText('Group code: TEST1')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Cover' })).toBeNull();
    expect(screen.queryByTestId('settings-cover-photo')).toBeNull();
    expect(screen.queryByTestId('settings-cover-color')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload photo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replace photo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });
});

describe('club code', () => {
  it('lets an organizer change the code', async () => {
    setClubCode.mockResolvedValueOnce({ code: 'NEWCODE', error: null });
    render(<ClubSettingsScreen />);
    expect(await screen.findByText('Group code: TEST1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change group code' }));
    fireEvent.change(screen.getByLabelText('New group code'), { target: { value: 'newcode' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save code' }));
    expect(await screen.findByText('Group code: NEWCODE')).toBeTruthy();
    expect(setClubCode).toHaveBeenCalledWith('c1', 'NEWCODE');
  });

  it('shows the taken error', async () => {
    setClubCode.mockResolvedValueOnce({ code: null, error: 'That code is taken.' });
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change group code' }));
    fireEvent.change(screen.getByLabelText('New group code'), { target: { value: 'OAK2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save code' }));
    expect(await screen.findByText('That code is taken.')).toBeTruthy();
  });
});

describe('game mode and links', () => {
  it('toggles new games to invite-only', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByLabelText('New games default to invite-only'));
    await waitFor(() => expect(setDefaultGameMode).toHaveBeenCalledWith('c1', 'invite_only'));
  });

  it('keeps Venues and Import a roster behind Advanced', async () => {
    render(<ClubSettingsScreen />);
    await screen.findByRole('switch', { name: 'Tools for bigger groups' });
    expect(screen.queryByRole('button', { name: 'Venues' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import a roster from a spreadsheet' })).toBeNull();
  });

  it('turns Advanced on through setClubAdvanced, then shows its links', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Tools for bigger groups' }));
    await waitFor(() => expect(setClubAdvanced).toHaveBeenCalledWith('c1', true));
    expect(await screen.findByRole('button', { name: 'Venues' })).toBeTruthy();
  });

  it('links to Venues and Import a roster when Advanced is on', async () => {
    fetchClub.mockResolvedValue({ ...CLUB, advanced_enabled: true });
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Venues' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/venues');
    fireEvent.click(screen.getByRole('button', { name: 'Import a roster from a spreadsheet' }));
    expect(push).toHaveBeenCalledWith('/clubs/c1/import');
  });
});
