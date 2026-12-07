import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The real fields are a native picker / a DOM date input; plain inputs keep
// this about the sheet's own behaviour.
vi.mock('../../DateField', () => ({
  default: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('../../TimeField', () => ({
  default: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import OfferDatesSheet from '../OfferDatesSheet';

function setup(props: Partial<React.ComponentProps<typeof OfferDatesSheet>> = {}) {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  render(
    <OfferDatesSheet
      visible
      timezone="America/New_York"
      currentStartsAt="2026-12-13T00:00:00Z"
      onSubmit={onSubmit}
      onClose={onClose}
      busy={false}
      {...props}
    />,
  );
  return { onSubmit, onClose };
}

describe('OfferDatesSheet', () => {
  it('explains that the current date stays first', () => {
    setup();
    expect(screen.getByText('Offer other dates')).toBeTruthy();
    expect(screen.getByText('Your current date stays as the first choice.')).toBeTruthy();
  });

  it('starts with one row, the day after at the same time', () => {
    setup();
    expect((screen.getByLabelText('Date 1') as HTMLInputElement).value).toBe('2026-12-13');
    expect((screen.getByLabelText('Start time 1') as HTMLInputElement).value).toBe('19:00');
  });

  it('adds up to 3 rows then hides Add another date', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add another date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add another date' }));
    expect(screen.getByLabelText('Date 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add another date' })).toBeNull();
  });

  it('removes an extra row', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add another date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove date 2' }));
    expect(screen.queryByLabelText('Date 2')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove date 1' })).toBeNull();
  });

  it('submits date and time pairs', () => {
    const { onSubmit } = setup();
    fireEvent.change(screen.getByLabelText('Date 1'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add another date' }));
    fireEvent.change(screen.getByLabelText('Start time 2'), { target: { value: '18:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start the poll' }));
    expect(onSubmit).toHaveBeenCalledWith([
      { date: '2026-12-20', time: '19:00' },
      { date: '2026-12-21', time: '18:30' },
    ]);
  });

  it('closes with Never mind', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Never mind' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows an error inside the sheet', () => {
    setup({ error: 'Pick dates in the future.' });
    expect(screen.getByText('Pick dates in the future.')).toBeTruthy();
  });

  it('shows no error line by default', () => {
    setup();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
