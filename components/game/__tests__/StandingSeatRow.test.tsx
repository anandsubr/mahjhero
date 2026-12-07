import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import StandingSeatRow from '../StandingSeatRow';

const HOLDERS = [
  { profileId: 'p1', name: 'Carol Smith' },
  { profileId: 'p2', name: 'Dee Jones' },
];

function setup(props: Partial<React.ComponentProps<typeof StandingSeatRow>> = {}) {
  const onClaim = vi.fn();
  const onRelease = vi.fn();
  render(
    <StandingSeatRow
      label="Hold my seat every week"
      holders={HOLDERS}
      limit={4}
      mine={false}
      isOrganizer={false}
      onClaim={onClaim}
      onRelease={onRelease}
      busy={false}
      {...props}
    />,
  );
  return { onClaim, onRelease };
}

describe('StandingSeatRow', () => {
  it('offers the label and the count when there is room', () => {
    const { onClaim } = setup();
    expect(screen.getByText('2 of 4 standing seats held')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hold my seat every week' }));
    expect(onClaim).toHaveBeenCalled();
  });

  it('counts without a limit when unlimited', () => {
    setup({ limit: null });
    expect(screen.getByText('2 standing seats held')).toBeTruthy();
  });

  it('says the seats are full instead of offering the button', () => {
    setup({ limit: 2 });
    expect(screen.getByText('Standing seats are full')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hold my seat every week' })).toBeNull();
  });

  it('shows mine, and gives it up only after confirming', () => {
    const { onRelease } = setup({ mine: true });
    expect(screen.getByText('You have a standing seat')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give up my standing seat' }));
    expect(onRelease).not.toHaveBeenCalled();
    expect(
      screen.getByText("Give up your standing seat? You'll be taken out of the games it booked you into."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give it up' }));
    expect(onRelease).toHaveBeenCalledWith();
  });

  it('keeps the seat on "Keep it"', () => {
    const { onRelease } = setup({ mine: true });
    fireEvent.click(screen.getByRole('button', { name: 'Give up my standing seat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(onRelease).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Give up my standing seat' })).toBeTruthy();
  });

  it('lets an organizer release anyone', () => {
    const { onRelease } = setup({ isOrganizer: true });
    fireEvent.click(screen.getByRole('button', { name: "Release Dee Jones's standing seat" }));
    expect(onRelease).toHaveBeenCalledWith('p2');
  });

  it('shows no release buttons to a plain member', () => {
    setup();
    expect(screen.queryByRole('button', { name: /Release/ })).toBeNull();
  });

  it('notes the waitlist after a claim', () => {
    setup({ mine: true, waitlistedNote: 2 });
    expect(screen.getByText("You're on the waitlist for 2 games that were already full.")).toBeTruthy();
  });

  it('uses the singular for one game', () => {
    setup({ mine: true, waitlistedNote: 1 });
    expect(screen.getByText("You're on the waitlist for 1 game that was already full.")).toBeTruthy();
  });
});
