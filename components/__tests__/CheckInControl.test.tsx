/**
 * CheckInControl's selected state has to reach the DOM, not just the React
 * tree — same trap Toggle.test.tsx guards against (see that file's
 * docstring). `aria-pressed`, not `accessibilityState={{ selected }}`:
 * react-native-web's createDOMProps never forwards `accessibilityState`, so
 * that prop would reach no platform this app ships to and a screen reader
 * would announce two identical unlabelled buttons instead of which choice
 * (if any) is active.
 *
 * The "announces which choice is selected" test below asserts an explicit
 * `getAttribute('aria-pressed')` comparison against the literal string
 * `'true'`, not a truthy/falsy check — a missing attribute (the actual
 * defect `accessibilityState` produces) would pass a laxer assertion.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CheckInControl from '../CheckInControl';
import { colors } from '../../lib/theme';

describe('CheckInControl', () => {
  it('reports arrived when Here is pressed', () => {
    const onChange = vi.fn();
    render(<CheckInControl state={null} onChange={onChange} label="Ann" />);
    fireEvent.click(screen.getByRole('button', { name: /here.*ann/i }));
    expect(onChange).toHaveBeenCalledWith('arrived');
  });

  it('reports no_show when Not coming is pressed', () => {
    const onChange = vi.fn();
    render(<CheckInControl state={null} onChange={onChange} label="Ann" />);
    fireEvent.click(screen.getByRole('button', { name: /not coming.*ann/i }));
    expect(onChange).toHaveBeenCalledWith('no_show');
  });

  it('clears when the active choice is pressed again', () => {
    const onChange = vi.fn();
    render(
      <CheckInControl state="arrived" onChange={onChange} label="Ann" />,
    );
    fireEvent.click(screen.getByRole('button', { name: /here.*ann/i }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('clears when the active no_show choice is pressed again', () => {
    const onChange = vi.fn();
    render(
      <CheckInControl state="no_show" onChange={onChange} label="Ann" />,
    );
    fireEvent.click(screen.getByRole('button', { name: /not coming.*ann/i }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('announces which choice is selected', () => {
    render(<CheckInControl state="no_show" onChange={vi.fn()} label="Ann" />);
    const notComing = screen.getByRole('button', {
      name: /not coming.*ann/i,
    });
    const here = screen.getByRole('button', { name: /^here.*ann/i });
    // Not `not.toBe('false')` or a truthy check: a missing attribute (the
    // actual defect an `accessibilityState` regression would produce) would
    // satisfy those too. Both buttons are pinned against their literal
    // expected strings.
    expect(notComing.getAttribute('aria-pressed')).toBe('true');
    expect(here.getAttribute('aria-pressed')).toBe('false');
  });

  it('does not fire when disabled', () => {
    const onChange = vi.fn();
    render(
      <CheckInControl state={null} onChange={onChange} label="Ann" disabled />,
    );
    fireEvent.click(screen.getByRole('button', { name: /here.*ann/i }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not fire when busy', () => {
    const onChange = vi.fn();
    render(
      <CheckInControl state={null} onChange={onChange} label="Ann" busy />,
    );
    fireEvent.click(screen.getByRole('button', { name: /here.*ann/i }));
    expect(onChange).not.toHaveBeenCalled();
  });

  // An "on" toggle is ink (docs/design/RULES.md §3), never a terracotta or
  // pastel tint: both selected choices fill with neutral-900 and a cream
  // label, and the border leaves the neutral divider for the same ink.
  function resolved(prop: 'backgroundColor' | 'borderColor' | 'color', value: string) {
    const probe = document.createElement('div');
    probe.style[prop] = value;
    return probe.style[prop];
  }

  it.each([
    ['arrived', /^here.*ann/i, /not coming.*ann/i],
    ['no_show', /not coming.*ann/i, /^here.*ann/i],
  ] as const)('fills a selected %s choice in ink', (state, onName, offName) => {
    render(<CheckInControl state={state} onChange={vi.fn()} label="Ann" />);
    const on = screen.getByRole('button', { name: onName });
    const off = screen.getByRole('button', { name: offName });
    expect(getComputedStyle(on).backgroundColor).toBe(
      resolved('backgroundColor', colors.neutral[900]),
    );
    expect(getComputedStyle(on).borderColor).toBe(resolved('borderColor', colors.neutral[900]));
    // The unselected chip keeps the neutral divider every other bordered
    // surface in the app uses.
    expect(getComputedStyle(off).borderColor).toBe(colors.divider);
    expect(getComputedStyle(on.querySelector('div') ?? on).color).toBe(
      resolved('color', colors.onDark),
    );
  });

  it('falls back to a sensible label when the person has no display name', () => {
    render(<CheckInControl state={null} onChange={vi.fn()} label="" />);
    expect(
      screen.getByRole('button', { name: /^here: this person$/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^not coming: this person$/i }),
    ).toBeTruthy();
  });

  it('falls back to a sensible label when the display name is whitespace-only', () => {
    render(<CheckInControl state={null} onChange={vi.fn()} label="   " />);
    expect(
      screen.getByRole('button', { name: /^here: this person$/i }),
    ).toBeTruthy();
  });
});
