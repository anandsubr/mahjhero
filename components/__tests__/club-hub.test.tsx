import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Club } from '../../lib/clubs';

const shareClubCode = vi.fn();
vi.mock('../../lib/club-hub', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/club-hub')>();
  return {
    ...actual,
    shareClubCode: (...args: unknown[]) => shareClubCode(...args),
  };
});

const shareGroupLink = vi.fn();
vi.mock('../../lib/group-link', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/group-link')>();
  return { ...actual, shareGroupLink: (...args: unknown[]) => shareGroupLink(...args) };
});

import ClubHubHeader from '../hub/ClubHubHeader';
import SectionButtons from '../hub/SectionButtons';

const CLUB: Club = {
  id: 'c1',
  name: 'Riverside Mah Jongg',
  slug: 'riverside',
  rhythm: 'Thursday evenings',
  visibility: 'private',
  timezone: 'America/New_York',
  default_game_mode: 'open_play',
  code: 'RIVER24',
  cover_path: null,
  cover_color: 'accent_700',
  advanced_enabled: false,
};

function renderHeader(overrides: Partial<Parameters<typeof ClubHubHeader>[0]> = {}) {
  const props = {
    club: CLUB,
    memberCount: 12 as number | null,
    canManage: false,
    active: 'games' as const,
    onBack: vi.fn(),
    onSettings: vi.fn(),
    onSelect: vi.fn(),
    ...overrides,
  };
  render(<ClubHubHeader {...props} />);
  return props;
}

const COPIED = 'Invite copied. Paste it into a text.';

beforeEach(() => {
  shareClubCode.mockReset();
  shareGroupLink.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ClubHubHeader', () => {
  it('sits on the page background with no cover photo or scrim', () => {
    renderHeader({ club: { ...CLUB, cover_path: 'c1/x.jpg' } });
    const header = screen.getByTestId('club-hub-header');
    // colors.bg (#faf5ee), whatever the group's cover colour.
    expect(getComputedStyle(header).backgroundColor).toBe('rgb(250, 245, 238)');
    expect(screen.queryByTestId('club-hub-cover-photo')).toBeNull();
    expect(screen.queryByTestId('club-hub-scrim')).toBeNull();
  });

  it('shows the group name as a heading and the member count, with no code line or Share pill', () => {
    renderHeader();
    expect(screen.getByRole('heading', { name: 'Riverside Mah Jongg' })).toBeTruthy();
    expect(screen.getByText('12 members')).toBeTruthy();
    expect(screen.queryByText(/Group code/)).toBeNull();
    expect(screen.queryByText('RIVER24')).toBeNull();
    expect(screen.queryByText('Share')).toBeNull();
  });

  it('says "1 member" for one', () => {
    renderHeader({ memberCount: 1 });
    expect(screen.getByText('1 member')).toBeTruthy();
  });

  it('omits the subtitle while the member count is unknown', () => {
    renderHeader({ memberCount: null });
    expect(screen.queryByText(/members?$/)).toBeNull();
  });

  it('shows the settings gear only to organizers', () => {
    renderHeader({ canManage: false });
    expect(screen.queryByLabelText('Group settings')).toBeNull();
    expect(screen.getByLabelText('Invite people to this group')).toBeTruthy();
  });

  it('gear and back call their handlers', () => {
    const props = renderHeader({ canManage: true });
    fireEvent.click(screen.getByLabelText('Group settings'));
    expect(props.onSettings).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Back to home'));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('share calls shareClubCode and shows the copied note for 2 seconds in place of the count', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    shareClubCode.mockResolvedValue('copied');
    renderHeader();
    fireEvent.click(screen.getByLabelText('Invite people to this group'));
    expect(shareClubCode).toHaveBeenCalledWith('Riverside Mah Jongg', 'RIVER24');
    await waitFor(() => expect(screen.getByText(COPIED)).toBeTruthy());
    expect(screen.queryByText('12 members')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText(COPIED)).toBeNull();
    expect(screen.getByText('12 members')).toBeTruthy();
  });

  it('shares the join link instead of the code while the link is on', async () => {
    shareGroupLink.mockResolvedValue('copied');
    renderHeader({ joinToken: 'tok_abcdefghijklmnopqrstuvwx' });
    fireEvent.click(screen.getByLabelText('Invite people to this group'));
    expect(shareGroupLink).toHaveBeenCalledWith('Riverside Mah Jongg', 'tok_abcdefghijklmnopqrstuvwx');
    expect(shareClubCode).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(COPIED)).toBeTruthy());
  });

  it('announces the subtitle politely', () => {
    renderHeader();
    expect(screen.getByText('12 members').getAttribute('aria-live')).toBe('polite');
  });

  it('keeps the member count when the native sheet was used', async () => {
    shareClubCode.mockResolvedValue('shared');
    renderHeader();
    fireEvent.click(screen.getByLabelText('Invite people to this group'));
    await waitFor(() => expect(shareClubCode).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByText(COPIED)).toBeNull();
    expect(screen.getByText('12 members')).toBeTruthy();
  });

  it('shows the Ranks tab only when Advanced is on', () => {
    renderHeader({ club: { ...CLUB, advanced_enabled: true } });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Board', 'Games', 'Photos', 'Members', 'Ranks',
    ]);
  });
});

describe('SectionButtons', () => {
  it('renders the five sections in order and marks the active one selected', () => {
    render(<SectionButtons active="games" onSelect={vi.fn()} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Board', 'Games', 'Photos', 'Members', 'Ranks',
    ]);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual([
      'false', 'true', 'false', 'false', 'false',
    ]);
    expect(screen.getByRole('tablist')).toBeTruthy();
  });

  it('marks the active tab with ink text, not a filled pill', () => {
    render(<SectionButtons active="games" onSelect={vi.fn()} />);
    const games = screen.getByRole('tab', { name: 'Games' });
    const board = screen.getByRole('tab', { name: 'Board' });
    // No pill: the active tab has no background of its own.
    expect(['', 'rgba(0, 0, 0, 0)', 'transparent']).toContain(getComputedStyle(games).backgroundColor);
    // Ink (colors.text) for the active label, muted for the rest.
    const colorOf = (tab: HTMLElement, label: string) =>
      getComputedStyle(within(tab).getByText(label)).color;
    expect(colorOf(games, 'Games')).not.toBe(colorOf(board, 'Board'));
  });

  it('calls onSelect with the tapped section', () => {
    const onSelect = vi.fn();
    render(<SectionButtons active="games" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Members' }));
    expect(onSelect).toHaveBeenCalledWith('members');
  });
});
