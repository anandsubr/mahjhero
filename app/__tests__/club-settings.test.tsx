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

const fetchGroupLinkSettings = vi.fn();
const setLinkRequiresApproval = vi.fn();
const setClubArea = vi.fn();
const shareGroupLink = vi.fn();
const copyGroupLink = vi.fn();
vi.mock('../../lib/group-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/group-link')>();
  return {
    ...actual,
    fetchGroupLinkSettings: (...a: unknown[]) => fetchGroupLinkSettings(...a),
    setLinkRequiresApproval: (...a: unknown[]) => setLinkRequiresApproval(...a),
    setClubArea: (...a: unknown[]) => setClubArea(...a),
    shareGroupLink: (...a: unknown[]) => shareGroupLink(...a),
    copyGroupLink: (...a: unknown[]) => copyGroupLink(...a),
  };
});

const setNightLinkEnabled = vi.fn();
const resetNightLink = vi.fn();
vi.mock('../../lib/mahj-nights', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/mahj-nights')>();
  return {
    ...actual,
    setNightLinkEnabled: (...a: unknown[]) => setNightLinkEnabled(...a),
    resetNightLink: (...a: unknown[]) => resetNightLink(...a),
  };
});

const fetchClubTheme = vi.fn();
const setClubTheme = vi.fn();
vi.mock('../../lib/club-theme', () => ({
  fetchClubTheme: (...a: unknown[]) => fetchClubTheme(...a),
  setClubTheme: (...a: unknown[]) => setClubTheme(...a),
}));

import ClubSettingsScreen from '../clubs/[id]/settings';

const LINK = {
  link_token: 'tok_abcdefghijklmnopqrstuvwx',
  link_enabled: true,
  link_requires_approval: false,
  area: '',
};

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
  fetchGroupLinkSettings.mockResolvedValue(LINK);
  setLinkRequiresApproval.mockResolvedValue(true);
  fetchClubTheme.mockResolvedValue(null);
  setClubTheme.mockResolvedValue(true);
  setClubArea.mockResolvedValue(true);
  shareGroupLink.mockResolvedValue('copied');
  copyGroupLink.mockResolvedValue(true);
  setNightLinkEnabled.mockResolvedValue(true);
  resetNightLink.mockResolvedValue('tok_fresh_abcdefghijklmnopqrs');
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
    // The only radios are the Theme section's (batch 4a), not swatches.
    expect(screen.queryByRole('radiogroup', { name: 'Cover colour' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Deep jade' })).toBeNull();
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

describe('invite link', () => {
  it('shares and copies the join link', async () => {
    render(<ClubSettingsScreen />);
    expect(await screen.findByRole('heading', { name: 'Invite link' })).toBeTruthy();
    expect(screen.getByText('Anyone with this link can join the group.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Share link' }));
    await waitFor(() => expect(shareGroupLink).toHaveBeenCalledWith('Riverside Mah Jongg', LINK.link_token));
    expect(await screen.findByText('Link copied. Paste it into a text.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(copyGroupLink).toHaveBeenCalledWith(LINK.link_token));
  });

  it('turns on Ask me before people join', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Ask me before people join' }));
    await waitFor(() => expect(setLinkRequiresApproval).toHaveBeenCalledWith('c1', true));
    expect(
      await screen.findByText("Anyone with this link can ask to join. You'll see their request in Members."),
    ).toBeTruthy();
  });

  it('turns the link off, hiding Share and Copy', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off link' }));
    await waitFor(() => expect(setNightLinkEnabled).toHaveBeenCalledWith('c1', false));
    expect(await screen.findByRole('button', { name: 'Turn link back on' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share link' })).toBeNull();
  });

  it('resets the link after confirming', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reset link' }));
    expect(await screen.findByText('Reset the link?')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reset link' }).at(-1)!);
    await waitFor(() => expect(resetNightLink).toHaveBeenCalledWith('c1'));
    expect(await screen.findByText('New link ready. The old one no longer works.')).toBeTruthy();
  });

  it('saves the area', async () => {
    render(<ClubSettingsScreen />);
    const field = await screen.findByLabelText('Area');
    expect(field.getAttribute('maxlength')).toBe('40');
    expect(screen.queryByRole('button', { name: 'Save area' })).toBeNull();
    fireEvent.change(field, { target: { value: 'Suwanee ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save area' }));
    await waitFor(() => expect(setClubArea).toHaveBeenCalledWith('c1', 'Suwanee '));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save area' })).toBeNull());
  });

  it('hides the section when the link settings could not be read', async () => {
    fetchGroupLinkSettings.mockResolvedValue(null);
    render(<ClubSettingsScreen />);
    expect(await screen.findByText('Group code: TEST1')).toBeTruthy();
    expect(screen.queryByTestId('invite-link-settings')).toBeNull();
  });
});

describe('game mode and links', () => {
  it('toggles new games to invite-only', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByLabelText('New games default to invite-only'));
    await waitFor(() => expect(setDefaultGameMode).toHaveBeenCalledWith('c1', 'invite_only'));
  });

  it('labels Recaps like the other labelled rows, apart from its help text', async () => {
    render(<ClubSettingsScreen />);
    await screen.findByRole('switch', { name: 'Recaps' });
    // react-native-web compiles each style value to an atomic class.
    const font = (el: HTMLElement) => [...el.classList].find((c) => c.startsWith('r-fontFamily-'));
    const label = font(screen.getByText('Recaps'));
    expect(label).toBeTruthy();
    expect(label).toBe(font(screen.getByText(/^Group code:/)));
    expect(label).not.toBe(font(screen.getByText(/After each game and at the end of each season/)));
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

describe('theme', () => {
  it('offers the free themes and no theme, with none selected for an unthemed group', async () => {
    render(<ClubSettingsScreen />);
    const none = await screen.findByRole('radio', { name: 'No theme' });
    expect(none.getAttribute('aria-checked')).toBe('true');
    const names = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'));
    expect(names).toEqual(['Dottie & the Sparrows', 'Jade Garden', 'No theme']);
  });

  it('sets and clears the theme through setClubTheme', async () => {
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Dottie & the Sparrows' }));
    await waitFor(() => expect(setClubTheme).toHaveBeenCalledWith('c1', 'dottie'));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Dottie & the Sparrows' }).getAttribute('aria-checked')).toBe('true'),
    );
    fireEvent.click(screen.getByRole('radio', { name: 'No theme' }));
    await waitFor(() => expect(setClubTheme).toHaveBeenCalledWith('c1', null));
  });

  it("keeps a retired theme listed while it is the group's own", async () => {
    fetchClubTheme.mockResolvedValue('peony');
    render(<ClubSettingsScreen />);
    const peony = await screen.findByRole('radio', { name: 'Peony' });
    expect(peony.getAttribute('aria-checked')).toBe('true');
  });

  it('says so when the theme cannot be saved', async () => {
    setClubTheme.mockResolvedValue(false);
    render(<ClubSettingsScreen />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Jade Garden' }));
    expect(await screen.findByText('Could not change the theme. Try again.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'No theme' }).getAttribute('aria-checked')).toBe('true');
  });
});
