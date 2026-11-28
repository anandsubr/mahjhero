/**
 * Button's computed disabled/busy state has to reach the DOM, not just the
 * React tree.
 *
 * The bug this file exists to keep closed: Button folded its own computed
 * `disabled`/`busy` into `accessibilityState={{ ...accessibilityState,
 * disabled: isDisabled, busy }}`. react-native-web's createDOMProps has no
 * handling for `accessibilityState` at all (node_modules/react-native-web/
 * dist/modules/createDOMProps/index.js — it reads the flat
 * `accessibilityDisabled`/`accessibilityBusy` and the raw `aria-disabled`/
 * `aria-busy` props instead), so every Button-based control in the app
 * rendered with no `aria-disabled` and no `aria-busy` on web. This branch
 * alone adds around fifteen such controls (Join the waitlist, the
 * tier-warning confirm, offer accept/decline, Leave the waitlist, Bring
 * someone, and more to come) whose disabled/loading state was invisible to
 * a screen reader.
 *
 * Same fix, same reasoning as Toggle.tsx's docstring: a flat `aria-*` prop
 * reaches both platforms, because React Native's own `Pressable` resolves
 * `disabled: ariaDisabled ?? accessibilityState?.disabled` (and the
 * equivalent for `busy`).
 *
 * `toHaveAttribute`-style assertions are written as an explicit
 * `getAttribute` comparison on purpose, matching Toggle.test.tsx: asserting
 * only `not.toBe('true')` (or a helper that returns null for a missing
 * attribute) would pass for a completely absent attribute, which is exactly
 * the defect this file exists to catch.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Button from '../Button';
import { colors } from '../../lib/theme';

describe('Button', () => {
  it('renders aria-disabled="true" and aria-busy="false" when disabled', () => {
    render(
      <Button onPress={() => {}} disabled accessibilityLabel="Join the waitlist">
        Join the waitlist
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Join the waitlist' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('false');
  });

  it('renders no aria-disabled and aria-busy="false" when neither is set', () => {
    render(
      <Button onPress={() => {}} accessibilityLabel="Join the waitlist">
        Join the waitlist
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Join the waitlist' });
    // react-native-web's createDOMProps only emits `aria-disabled` when it is
    // true (see SeatGrid.test.tsx's "renders no aria-disabled on a
    // pressable empty seat" for the same behaviour) -- so the not-disabled
    // case is a genuinely absent attribute, not a `"false"` string.
    expect(button.getAttribute('aria-disabled')).toBeNull();
    // `aria-busy`, unlike `aria-disabled`, IS emitted as a literal `"false"`
    // -- asserted explicitly rather than with `not.toBe('true')`, which a
    // missing attribute (the bug this file exists to catch) would also
    // satisfy.
    expect(button.getAttribute('aria-busy')).toBe('false');
  });

  it('renders aria-busy="true" and aria-disabled="true" while loading', () => {
    render(
      <Button onPress={() => {}} loading accessibilityLabel="Join the waitlist">
        Join the waitlist
      </Button>,
    );
    // `loading` renders an ActivityIndicator instead of the label, so the
    // accessible name comes from `accessibilityLabel` on the indicator --
    // query by role directly rather than by name to keep this test about
    // aria-disabled/aria-busy, not label plumbing.
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
  });
});

describe('Button: the destructive variant', () => {
  // Not in the design system, which draws sign-out as a ghost link. The one
  // control on the profile screen that ends the session needs more weight
  // than a text link, and the pairing is the one Tag's `accent` variant
  // already uses: accent-200 ground, accent-800 text, 7.77:1.
  it('renders accent-800 on accent-200', () => {
    render(
      <Button onPress={() => {}} variant="destructive" accessibilityLabel="Sign out">
        Sign out
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Sign out' });
    // Not a plain `.style.backgroundColor` read: this react-native-web
    // version (0.19+) compiles StyleSheet colours to atomic CSS classes
    // (`.r-backgroundColor-<hash> { background-color: ... }`) injected into
    // a stylesheet, rather than flattening them onto the DOM node's inline
    // style -- so `.style.backgroundColor` is always `''` here regardless
    // of which variant is applied. `getComputedStyle` resolves the atomic
    // class the same way a browser would and reports the real rendered
    // colour; there is no jest-dom in this repo, so no `toHaveStyle` either.
    expect(getComputedStyle(button).backgroundColor).toBe('rgb(255, 224, 212)');
    expect(getComputedStyle(screen.getByText('Sign out')).color).toBe('rgb(114, 49, 26)');
  });

  it('is still a button that reports its disabled state', () => {
    render(
      <Button onPress={() => {}} variant="destructive" disabled accessibilityLabel="Sign out">
        Sign out
      </Button>,
    );
    expect(
      screen.getByRole('button', { name: 'Sign out' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });
});

// Linen & Jade: "Everything else, buttons included, uses Figtree" -- no
// display face inside a button (docs/design/linen-jade/README.md §2).
describe('Button: the label face', () => {
  it('sets every variant\'s label in Figtree bold, not the heading face', () => {
    for (const variant of ['primary', 'secondary', 'ghost', 'dark', 'destructive'] as const) {
      const { unmount } = render(
        <Button onPress={() => {}} variant={variant}>
          {`Label ${variant}`}
        </Button>,
      );
      expect(getComputedStyle(screen.getByText(`Label ${variant}`)).fontFamily).toBe(
        'Figtree_700Bold',
      );
      unmount();
    }
  });
});

// Design drift fixes (docs/design/RULES.md): the one primary action is
// accent-500 (#df7a55) with an accent-700 lip and an ink label -- cream on
// accent-500 is only 2.75:1. Ghost labels stay accent[700] (#9e4626).
describe('Button: primary and ghost colours', () => {
  it('fills primary with accent-500, an accent-700 lip and an ink label', () => {
    render(<Button onPress={() => {}}>Create game</Button>);
    const button = screen.getByRole('button', { name: 'Create game' });
    const style = getComputedStyle(button);
    expect(style.backgroundColor).toBe('rgb(223, 122, 85)');
    expect(style.backgroundColor).toBe(hexToRgb(colors.primary));
    expect(style.borderBottomWidth).toBe('4px');
    expect(style.borderBottomColor).toBe(hexToRgb(colors.primaryLip));
    expect(style.borderBottomColor).toBe('rgb(158, 70, 38)');
    expect(getComputedStyle(screen.getByText('Create game')).color).toBe(
      hexToRgb(colors.onPrimary),
    );
    expect(colors.onPrimary).toBe(colors.text);
  });

  it('sets the ghost label in accent[700]', () => {
    render(
      <Button onPress={() => {}} variant="ghost">
        Back
      </Button>,
    );
    expect(getComputedStyle(screen.getByText('Back')).color).toBe('rgb(158, 70, 38)');
  });
});

function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
