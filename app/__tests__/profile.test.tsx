import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProfileScreen from '../profile';

const openLegal = vi.hoisted(() => vi.fn());
vi.mock('../../lib/legal', () => ({ openLegal }));

const { push, replace, back, canGoBack } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  canGoBack: vi.fn(() => true),
}));

vi.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push, replace, back, canGoBack }),
  usePathname: () => '/profile',
  // Wrapped in a real `useEffect` keyed on the callback's identity, not
  // called inline on every render: `(cb) => cb()` fires on every render,
  // which the real hook never does.
  useFocusEffect: (cb: () => void | (() => void)) => {
    useEffect(cb, [cb]);
  },
}));

const SESSION = {
  session: { user: { id: 'test-user', email: 'test-user@example.com' } },
  loading: false,
};
vi.mock('../../lib/session', () => ({
  useSession: () => SESSION,
}));

const fetchProfile = vi.fn();
const updateProfile = vi.fn(async () => ({ error: null as string | null }));

vi.mock('../../lib/profile', () => ({
  fetchProfile: (...args: unknown[]) => fetchProfile(...args),
  updateProfile: (...args: unknown[]) => updateProfile(...(args as [])),
  isCompleteProfile: (p: { display_name: string; skill_level: string | null }) =>
    p.display_name.trim().length > 0 && p.skill_level !== null,
}));

const resetCalendarFeed = vi.fn();
vi.mock('../../lib/calendar-feed', () => ({
  resetCalendarFeed: (...args: unknown[]) => resetCalendarFeed(...args),
}));

const MEMBER = {
  id: 'you',
  display_name: 'Anand',
  skill_level: null,
  avatar_url: null,
  timezone: 'America/New_York',
  is_admin: false,
};

describe('profile screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canGoBack.mockReturnValue(true);
    SESSION.loading = false;
  });

  it('shows an error rather than a blank editable form when the load fails', async () => {
    fetchProfile.mockResolvedValueOnce(null);
    render(<ProfileScreen />);
    expect(await screen.findByText(/Could not reach MahjHero/)).toBeTruthy();
    expect(screen.queryByText('Save changes')).toBeNull();
  });

  it('explains why Save is unavailable when the profile is incomplete', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: '',
      skill_level: null,
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    expect(
      await screen.findByText(/Add your name and skill level/),
    ).toBeTruthy();
  });

  // Guards against `accessibilityState={{ selected }}` creeping back into
  // the skill control: react-native-web's createDOMProps has no handling for
  // `accessibilityState` at all (components/Toggle.tsx's docstring has the
  // full account), so that prop renders `role="radio"` with no state at all
  // -- a screen reader could not tell a member's saved skill level from the
  // other two tiles. Both states are pinned against their literal strings,
  // not `not.toBe('true')`, since a missing attribute would also satisfy
  // that.
  it('marks the saved skill level with aria-selected, and the others as not selected', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    const selected = await screen.findByRole('radio', { name: 'Intermediate' });
    expect(selected.getAttribute('aria-selected')).toBe('true');

    const beginner = screen.getByRole('radio', { name: 'Beginner' });
    expect(beginner.getAttribute('aria-selected')).toBe('false');
  });

  // There was previously no place on this screen (or anywhere else) that
  // showed a member their own account's email -- it comes from the auth
  // session, not the profiles table, since profiles has no email column.
  it('shows the signed-in account email, read-only', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    expect(await screen.findByText('test-user@example.com')).toBeTruthy();
  });

  describe('header', () => {
    const PAT = {
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    };

    it('titles its header "Profile", with no section tile', async () => {
      fetchProfile.mockResolvedValueOnce(PAT);
      render(<ProfileScreen />);
      expect(await screen.findByText('About you')).toBeTruthy();
      expect(screen.getByTestId('compact-header-title').textContent).toBe('Profile');
      expect(screen.queryByTestId('section-tile')).toBeNull();
    });

    it('pops back to Home when there is history', async () => {
      fetchProfile.mockResolvedValueOnce(PAT);
      render(<ProfileScreen />);
      await screen.findByText('About you');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
      expect(back).toHaveBeenCalled();
      expect(replace).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    });

    it('falls back to Home when there is nothing to pop', async () => {
      canGoBack.mockReturnValue(false);
      fetchProfile.mockResolvedValueOnce(PAT);
      render(<ProfileScreen />);
      await screen.findByText('About you');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
      expect(replace).toHaveBeenCalledWith('/home');
      expect(back).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    });

    it('offers back while the session is still loading', () => {
      SESSION.loading = true;
      fetchProfile.mockReturnValueOnce(new Promise(() => {}));
      render(<ProfileScreen />);
      fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
      expect(back).toHaveBeenCalled();
    });

    it('offers back while the profile is still loading', () => {
      fetchProfile.mockReturnValueOnce(new Promise(() => {}));
      render(<ProfileScreen />);
      expect(screen.getByTestId('compact-header-title').textContent).toBe('Profile');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
      expect(back).toHaveBeenCalled();
    });

    it('offers back from the load error', async () => {
      canGoBack.mockReturnValue(false);
      fetchProfile.mockResolvedValueOnce(null);
      render(<ProfileScreen />);
      await screen.findByText(/Could not reach MahjHero/);
      fireEvent.click(screen.getByRole('button', { name: 'Back to Home' }));
      expect(replace).toHaveBeenCalledWith('/home');
    });
  });

  it('shows the saved name and level in the identity row', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    const identity = await screen.findByTestId('profile-identity');
    expect(identity.textContent).toContain('P');
    expect(identity.textContent).toContain('Pat');
    expect(identity.textContent).toContain('Intermediate');
  });

  // Save changes exists only while the form differs from what was saved.
  it('offers Save changes only once something changes, then confirms Saved', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    await screen.findByText('About you');
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Advanced' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy());
    expect(updateProfile).toHaveBeenCalledWith('test-user', {
      display_name: 'Pat',
      skill_level: 'advanced',
    });
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    // The identity row follows the saved level, not the draft.
    expect(screen.getByTestId('profile-identity').textContent).toContain('Advanced');
  });

  it('hides Save changes again when an edit is undone', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    const name = await screen.findByLabelText('Display name');
    fireEvent.change(name, { target: { value: 'Patricia' } });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
    fireEvent.change(name, { target: { value: 'Pat' } });
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('does not show Saved after a failed write', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    updateProfile.mockResolvedValueOnce({ error: 'Nope' });
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Beginner' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Nope')).toBeTruthy();
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('renders sign out on a surface button', async () => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    const signOut = await screen.findByRole('button', { name: 'Sign out' });
    // `getComputedStyle`, not `.style`: react-native-web emits atomic CSS
    // classes rather than inline styles.
    expect(getComputedStyle(signOut).backgroundColor).toBe('rgb(241, 232, 220)');
  });

  // The only way to /friends and /how-it-works -- nothing else in the app
  // links to either, so these keep the screens reachable.
  it.each([
    ['Notifications', '/notifications'],
    ['Friends', '/friends'],
    ['Blocked people', '/blocked'],
    ['How it works', '/how-it-works'],
  ])('the %s row opens %s', async (title, href) => {
    fetchProfile.mockResolvedValueOnce({
      id: 'test-user',
      display_name: 'Pat',
      skill_level: 'intermediate',
      avatar_url: null,
      timezone: 'America/New_York',
    });
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('button', { name: title }));
    expect(push).toHaveBeenCalledWith(href);
  });

  it('does not show a Greetings admin card for an ordinary member', async () => {
    fetchProfile.mockResolvedValue({
      id: 'you',
      display_name: 'Anand',
      skill_level: null,
      avatar_url: null,
      timezone: 'America/New_York',
      is_admin: false,
    });
    render(<ProfileScreen />);
    await screen.findByText('Friends');
    expect(screen.queryByText('Greetings')).toBeNull();
  });

  it('shows a Greetings admin card for an admin', async () => {
    fetchProfile.mockResolvedValue({
      id: 'you',
      display_name: 'Anand',
      skill_level: null,
      avatar_url: null,
      timezone: 'America/New_York',
      is_admin: true,
    });
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Greetings' }));
    expect(push).toHaveBeenCalledWith('/admin/greetings');
  });

  it('shows a Reports admin row for an admin only', async () => {
    fetchProfile.mockResolvedValue({
      id: 'you',
      display_name: 'Anand',
      skill_level: null,
      avatar_url: null,
      timezone: 'America/New_York',
      is_admin: true,
    });
    render(<ProfileScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reports' }));
    expect(push).toHaveBeenCalledWith('/admin/reports');
  });

  it('hides the Reports row from an ordinary member', async () => {
    fetchProfile.mockResolvedValue(MEMBER);
    render(<ProfileScreen />);
    await screen.findByText('Friends');
    expect(screen.queryByText('Reports')).toBeNull();
  });

  describe('Reset calendar link', () => {
    it('explains the row, and asks before resetting', async () => {
      fetchProfile.mockResolvedValue(MEMBER);
      render(<ProfileScreen />);
      expect(await screen.findByText('Reset calendar link')).toBeTruthy();
      expect(screen.getByText('Your old calendar link will stop working.')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Reset calendar link' }));
      expect(screen.getByTestId('confirm-sheet')).toBeTruthy();
      expect(resetCalendarFeed).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByTestId('confirm-sheet')).toBeNull();
      expect(resetCalendarFeed).not.toHaveBeenCalled();
    });

    it('resets on confirm and says what to do next', async () => {
      fetchProfile.mockResolvedValue(MEMBER);
      resetCalendarFeed.mockResolvedValue('https://example.com/feed?token=new');
      render(<ProfileScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Reset calendar link' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
      await waitFor(() => expect(resetCalendarFeed).toHaveBeenCalledTimes(1));
      expect(
        await screen.findByText(
          'New calendar link ready. Open any game, tap Add to calendar, then Subscribe to all your games.',
        ),
      ).toBeTruthy();
      expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    });

    it('shows the generic error when the reset fails', async () => {
      fetchProfile.mockResolvedValue(MEMBER);
      resetCalendarFeed.mockResolvedValue(null);
      render(<ProfileScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Reset calendar link' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
      expect(await screen.findByText(/Could not reach MahjHero/)).toBeTruthy();
      expect(
        screen.queryByText(
          'New calendar link ready. Open any game, tap Add to calendar, then Subscribe to all your games.',
        ),
      ).toBeNull();
    });

    it('disables the row with a spinner while resetting', async () => {
      fetchProfile.mockResolvedValue(MEMBER);
      let finish: (v: string | null) => void = () => {};
      resetCalendarFeed.mockReturnValue(new Promise((r) => (finish = r)));
      render(<ProfileScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Reset calendar link' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
      const row = screen.getByRole('button', { name: 'Reset calendar link' });
      await waitFor(() => expect(row.getAttribute('aria-busy')).toBe('true'));
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect(screen.getByTestId('settings-row-spinner')).toBeTruthy();
      fireEvent.click(row);
      expect(screen.queryByTestId('confirm-sheet')).toBeNull();
      await act(async () => finish('https://example.com/feed?token=new'));
      await waitFor(() => expect(row.getAttribute('aria-busy')).toBe('false'));
      expect(screen.queryByTestId('settings-row-spinner')).toBeNull();
    });
  });

  it('offers Delete account above Sign out, leading to the delete screen', async () => {
    fetchProfile.mockResolvedValueOnce({ ...MEMBER, id: 'test-user', display_name: 'Anand' });
    render(<ProfileScreen />);
    const del = await screen.findByRole('button', { name: 'Delete account' });
    const out = screen.getByRole('button', { name: 'Sign out' });
    expect(del.compareDocumentPosition(out) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(del);
    expect(push).toHaveBeenCalledWith('/delete-account');
  });

  it('has a Legal group whose rows open the privacy policy and terms', async () => {
    fetchProfile.mockResolvedValue(MEMBER);
    render(<ProfileScreen />);
    expect(await screen.findByText('Legal')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Privacy policy' }));
    expect(openLegal).toHaveBeenCalledWith('privacy');
    fireEvent.click(screen.getByRole('button', { name: 'Terms' }));
    expect(openLegal).toHaveBeenCalledWith('terms');
  });

  it('describes Notifications without mentioning push', async () => {
    fetchProfile.mockResolvedValue(MEMBER);
    render(<ProfileScreen />);
    await screen.findByText('Legal');
    expect(screen.getByText('Email alerts and quiet hours')).toBeTruthy();
    expect(screen.queryByText(/push/i)).toBeNull();
  });
});
