import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReseatPlan } from '../../../lib/reseat';

const suggestReseat = vi.fn();
vi.mock('../../../lib/reseat', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/reseat')>()),
  suggestReseat: (...args: unknown[]) => suggestReseat(...args),
}));

import MixTablesSheet from '../MixTablesSheet';

const tables = [
  { id: 't1', label: 'Table 1', capacity: 4, held: 0 },
  { id: 't2', label: 'Table 2', capacity: 4, held: 0 },
];
const players = [
  { bookingId: 'b1', groupId: 'g1', name: 'Ann', skill: 'advanced' as const, tableId: 't1' },
  { bookingId: 'b2', groupId: 'g2', name: 'Bea', skill: 'beginner' as const, tableId: 't1' },
  { bookingId: 'b3', groupId: 'g3', name: 'Cat', skill: 'beginner' as const, tableId: 't2' },
  { bookingId: 'b4', groupId: 'g4', name: 'Dee', skill: 'intermediate' as const, tableId: 't2' },
];
const plan = (over: Partial<ReseatPlan> = {}): ReseatPlan => ({
  tables: [
    { tableId: 't1', bookingIds: ['b1', 'b3'] },
    { tableId: 't2', bookingIds: ['b2', 'b4'] },
  ],
  moved: ['b2', 'b3'],
  enoughExperienced: true,
  ...over,
});

function setup(props: Partial<React.ComponentProps<typeof MixTablesSheet>> = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(
    <MixTablesSheet
      visible
      tables={tables}
      players={players}
      onApply={onApply}
      onClose={onClose}
      busy={false}
      error={null}
      {...props}
    />,
  );
  return { onApply, onClose };
}

beforeEach(() => {
  suggestReseat.mockReset();
  suggestReseat.mockReturnValue(plan());
});

describe('MixTablesSheet', () => {
  it('suggests with the current places kept, and shows each table with its names', () => {
    setup();
    expect(suggestReseat).toHaveBeenCalledWith(tables, players, { keepPlaces: true });
    expect(screen.getByText('Mix tables')).toBeTruthy();
    expect(screen.getByText('Table 1')).toBeTruthy();
    expect(screen.getByText('Table 2')).toBeTruthy();
    for (const name of ['Ann', 'Bea', 'Cat', 'Dee']) expect(screen.getByText(name)).toBeTruthy();
  });

  it('tags only the moved names', () => {
    setup();
    expect(screen.getAllByText('moved')).toHaveLength(2);
  });

  it('warns when there are not enough experienced players', () => {
    suggestReseat.mockReturnValue(plan({ enoughExperienced: false }));
    setup();
    expect(screen.getByText('Not enough experienced players for every table')).toBeTruthy();
  });

  it('omits the warning when there are enough', () => {
    setup();
    expect(screen.queryByText('Not enough experienced players for every table')).toBeNull();
  });

  it('Shuffle again asks for a fresh suggestion without keeping places', () => {
    setup();
    suggestReseat.mockClear();
    fireEvent.click(screen.getByLabelText('Shuffle again'));
    expect(suggestReseat).toHaveBeenCalledTimes(1);
    expect(suggestReseat).toHaveBeenCalledWith(tables, players, { keepPlaces: false });
  });

  it('Shuffle again tells the screen so it can clear a stale error', () => {
    const onShuffle = vi.fn();
    setup({ onShuffle, error: 'Something went wrong.' });
    fireEvent.click(screen.getByLabelText('Shuffle again'));
    expect(onShuffle).toHaveBeenCalledTimes(1);
  });

  it('Use this seating passes the shown plan', () => {
    const { onApply } = setup();
    fireEvent.click(screen.getByLabelText('Use this seating'));
    expect(onApply).toHaveBeenCalledWith(plan());
  });

  it('disables Use this seating when nothing moved', () => {
    suggestReseat.mockReturnValue(plan({ moved: [] }));
    const { onApply } = setup();
    const button = screen.getByLabelText('Use this seating') as HTMLButtonElement;
    fireEvent.click(button);
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.queryByText('moved')).toBeNull();
  });

  it('shows the error and the notice inside the sheet', () => {
    setup({ error: 'Seating changed while you were looking. Here’s a fresh suggestion.' });
    expect(screen.getByText(/Seating changed while you were looking/)).toBeTruthy();
  });

  it('Never mind closes', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByLabelText('Never mind'));
    expect(onClose).toHaveBeenCalled();
  });

  it('re-suggests when the seating underneath changes', () => {
    const { rerender } = render(
      <MixTablesSheet visible tables={tables} players={players} onApply={vi.fn()} onClose={vi.fn()} busy={false} error={null} />,
    );
    suggestReseat.mockClear();
    rerender(
      <MixTablesSheet visible tables={tables} players={[...players].reverse()} onApply={vi.fn()} onClose={vi.fn()} busy={false} error={null} />,
    );
    expect(suggestReseat).toHaveBeenCalledWith(tables, expect.any(Array), { keepPlaces: true });
  });
});
