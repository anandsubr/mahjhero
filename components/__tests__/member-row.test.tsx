import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import MemberRow from '../hub/MemberRow';
import type { ClubMember } from '../../lib/clubs';
import { avatarColorsFor } from '../../lib/friends';
import { colors, type } from '../../lib/theme';

const skillPips = vi.fn((_props: unknown) => null);
vi.mock('../SkillLevelPips', () => ({
  default: (props: unknown) => skillPips(props),
}));

const PRIYA: ClubMember = {
  profile_id: 'p-priya',
  role: 'host',
  display_name: 'Priya Shah',
  skill_level: 'advanced',
};

const KIRAN: ClubMember = {
  profile_id: 'p-kiran',
  role: 'co_organizer',
  display_name: 'Kiran Patel',
  skill_level: null,
};

function renderRow(overrides: Partial<Parameters<typeof MemberRow>[0]> = {}) {
  const onMessage = vi.fn();
  const onAddFriend = vi.fn();
  render(
    <MemberRow
      member={PRIYA}
      isSelf={false}
      isFriend={false}
      onMessage={onMessage}
      onAddFriend={onAddFriend}
      messaging={false}
      adding={false}
      {...overrides}
    />,
  );
  return { onMessage, onAddFriend };
}

/** '#ffe0d4' -> 'rgb(255, 224, 212)', the form getComputedStyle reports. */
function rgb(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

describe('MemberRow', () => {
  it('offers More options when given onMore, never on your own row', () => {
    const onMore = vi.fn();
    const { unmount } = render(
      <MemberRow
        member={PRIYA}
        isSelf={false}
        isFriend={false}
        onMessage={vi.fn()}
        onAddFriend={vi.fn()}
        messaging={false}
        adding={false}
        onMore={onMore}
      />,
    );
    fireEvent.click(screen.getByLabelText('More options for Priya Shah'));
    expect(onMore).toHaveBeenCalled();
    unmount();
    renderRow({ isSelf: true, onMore });
    expect(screen.queryByLabelText('More options for Priya Shah')).toBeNull();
  });

  // Linen & Jade: a soft tint with a deep initial, not white on a dark fill.
  it('draws the avatar in the person\'s own soft pair', () => {
    renderRow();
    const pair = avatarColorsFor(PRIYA.profile_id);
    const initials = screen.getByText('PS');
    expect(getComputedStyle(initials).color).toBe(rgb(pair.fg));
    expect(getComputedStyle(initials.parentElement!).backgroundColor).toBe(rgb(pair.bg));
  });

  it('renders initials, name, role tag and skill text, without skill pips', () => {
    renderRow();
    expect(screen.getByText('PS')).toBeTruthy();
    expect(screen.getByText('Priya Shah')).toBeTruthy();
    expect(screen.getByText('Host')).toBeTruthy();
    expect(screen.getByText('Advanced')).toBeTruthy();
    expect(skillPips).not.toHaveBeenCalled();
  });

  // docs/design/RULES.md: skill level is muted 16px helper text, not a
  // coloured 12px chip (the README's chip was superseded).
  it.each([
    ['beginner', 'Beginner'],
    ['intermediate', 'Intermediate'],
    ['advanced', 'Advanced'],
  ] as const)('draws %s skill as plain muted text', (level, label) => {
    renderRow({ member: { ...PRIYA, skill_level: level } });
    const text = screen.getByText(label);
    const style = getComputedStyle(text);
    expect(style.color).toBe(rgb(colors.textMuted));
    expect(style.fontSize).toBe('16px');
    expect(style.fontFamily).toContain(type.bodyRegular);
    expect(getComputedStyle(text.parentElement!).backgroundColor).not.toBe(rgb(colors.accent[200]));
  });

  // RULES.md §4: roles are a dot and a 16px 600 word, not a filled chip.
  it('draws the role as a plain muted label and Friend in jade', () => {
    renderRow({ isFriend: true });
    const host = getComputedStyle(screen.getByText('Host'));
    expect(host.fontSize).toBe('16px');
    expect(host.fontFamily).toContain(type.bodySemiBold);
    expect(host.color).toBe(rgb(colors.textMuted));
    expect(host.backgroundColor).not.toBe(rgb(colors.accent[200]));
    const friend = getComputedStyle(screen.getByText('Friend'));
    expect(friend.color).toBe(rgb(colors.statusText));
    expect(friend.fontSize).toBe('16px');
  });

  it('tags a co-organizer and omits skill when none is set', () => {
    renderRow({ member: KIRAN });
    expect(screen.getByText('Co-host')).toBeTruthy();
    expect(screen.queryByText('Beginner')).toBeNull();
    expect(screen.queryByText('Intermediate')).toBeNull();
    expect(screen.queryByText('Advanced')).toBeNull();
  });

  it('shows "{name} (you)" and no buttons on your own row', () => {
    renderRow({ isSelf: true });
    expect(screen.getByText('Priya Shah (you)')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows an Add friend button for a non-friend', () => {
    const { onAddFriend } = renderRow();
    fireEvent.click(screen.getByRole('button', { name: 'Add Priya Shah as a friend' }));
    expect(onAddFriend).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Friend')).toBeNull();
  });

  it('shows "Friend" and no add button for a friend', () => {
    renderRow({ isFriend: true });
    expect(screen.getByText('Friend')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add Priya Shah as a friend' })).toBeNull();
  });

  it('calls onMessage from the Message button', () => {
    const { onMessage } = renderRow();
    fireEvent.click(screen.getByRole('button', { name: 'Message Priya Shah' }));
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('disables the Message button while messaging', () => {
    renderRow({ messaging: true });
    const button = screen.getByRole('button', { name: 'Message Priya Shah' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('disables the Add friend button while adding', () => {
    renderRow({ adding: true });
    const button = screen.getByRole('button', { name: 'Add Priya Shah as a friend' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('labels a blank-named member "Member"', () => {
    renderRow({ member: { ...PRIYA, display_name: '  ' } });
    expect(screen.getByText('Member')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Message Member' })).toBeTruthy();
  });
});
