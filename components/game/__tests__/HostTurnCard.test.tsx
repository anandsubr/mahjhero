import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HostTurnCard from '../HostTurnCard';
import type { RotationEntry } from '../../../lib/host-rotation';

const ROTATION: RotationEntry[] = [
  { profileId: 'p1', name: 'Carol Smith', position: 1, venueId: 'v1', placeName: "Carol's place", locality: 'Suwanee' },
  { profileId: 'p2', name: 'Dee Jones', position: 2, venueId: 'v2', placeName: "Dee's place", locality: null },
];

function setup(props: Partial<React.ComponentProps<typeof HostTurnCard>> = {}) {
  const onAnswer = vi.fn();
  const onAssign = vi.fn();
  render(
    <HostTurnCard
      askedName={null}
      isMe={false}
      isOrganizer={false}
      rotation={ROTATION}
      onAnswer={onAnswer}
      onAssign={onAssign}
      busy={false}
      {...props}
    />,
  );
  return { onAnswer, onAssign };
}

describe('HostTurnCard', () => {
  it('asks me, with Host at my place and Pass this time', () => {
    const { onAnswer } = setup({ isMe: true, askedName: 'Ada Lee' });
    expect(screen.getByText('Your turn to host. Have it at your place?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Host at my place' }));
    expect(onAnswer).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Pass this time' }));
    expect(onAnswer).toHaveBeenLastCalledWith(false);
  });

  it('lets an organizer ask someone else while someone is asked', () => {
    const { onAssign } = setup({ isOrganizer: true, askedName: 'Carol Smith' });
    expect(screen.getByText("Whose house is next? Carol's turn.")).toBeTruthy();
    expect(screen.queryByText("Nobody's hosting yet")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask someone else' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dee Jones' }));
    expect(onAssign).toHaveBeenCalledWith('p2');
    expect(screen.queryByRole('button', { name: 'Dee Jones' })).toBeNull();
  });

  it("tells others whose turn it is, with no buttons", () => {
    setup({ askedName: 'Carol Smith' });
    expect(screen.getByText("Whose house is next? Carol's turn.")).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows nothing when nobody is asked and the viewer is not an organizer', () => {
    const { container } = render(
      <HostTurnCard askedName={null} isMe={false} isOrganizer={false} rotation={ROTATION} onAnswer={vi.fn()} onAssign={vi.fn()} busy={false} />,
    );
    expect(container.textContent).toBe('');
  });

  it('lets an organizer ask someone when nobody is asked', () => {
    const { onAssign } = setup({ isOrganizer: true });
    expect(screen.getByText("Nobody's hosting yet")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask someone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dee Jones' }));
    expect(onAssign).toHaveBeenCalledWith('p2');
  });
});
