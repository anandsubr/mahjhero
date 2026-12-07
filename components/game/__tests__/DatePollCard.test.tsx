import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DatePollCard from '../DatePollCard';
import type { DatePoll } from '../../../lib/date-poll';

// 2026-12-12 7pm and 2026-12-13 7pm in New York.
const POLL: DatePoll = {
  options: [
    { id: null, starts_at: '2026-12-13T00:00:00Z', count: 3, mine: true },
    { id: 'o1', starts_at: '2026-12-14T00:00:00Z', count: 1, mine: false },
    { id: 'o2', starts_at: '2026-12-15T00:00:00Z', count: 0, mine: true },
  ],
};

function setup(props: Partial<React.ComponentProps<typeof DatePollCard>> = {}) {
  const onSave = vi.fn();
  const onChoose = vi.fn();
  render(
    <DatePollCard
      poll={POLL}
      timezone="America/New_York"
      mode="voter"
      onSave={onSave}
      onChoose={onChoose}
      busy={false}
      {...props}
    />,
  );
  return { onSave, onChoose };
}

describe('DatePollCard', () => {
  it('lists every option with its count and tags the current date', () => {
    setup();
    expect(screen.getByText('Which dates work for you?')).toBeTruthy();
    expect(screen.getByText('Sat, Dec 12 · 7:00 pm')).toBeTruthy();
    expect(screen.getByText('Sun, Dec 13 · 7:00 pm')).toBeTruthy();
    expect(screen.getByText('Current date')).toBeTruthy();
    expect(screen.getByText('3 can make it')).toBeTruthy();
    expect(screen.getByText('1 can make it')).toBeTruthy();
    expect(screen.getByText('0 can make it')).toBeTruthy();
  });

  it('starts from my votes, and Save is off until something changes', () => {
    setup();
    expect(screen.getByRole('checkbox', { name: 'Sat, Dec 12 · 7:00 pm' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }).getAttribute('aria-checked')).toBe('false');
    const save = screen.getByRole('button', { name: 'Save my dates' });
    expect(save.getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps unsaved toggles when the poll reloads with the same content', () => {
    const onSave = vi.fn();
    const props = { timezone: 'America/New_York', mode: 'voter' as const, onSave, busy: false };
    const { rerender } = render(<DatePollCard poll={POLL} {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }));
    rerender(<DatePollCard poll={{ options: POLL.options.map((option) => ({ ...option })) }} {...props} />);
    expect(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }).getAttribute('aria-checked')).toBe('true');
  });

  it('starts over when the votes in the poll change', () => {
    const props = { timezone: 'America/New_York', mode: 'voter' as const, onSave: vi.fn(), busy: false };
    const { rerender } = render(<DatePollCard poll={POLL} {...props} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }));
    const saved = { options: POLL.options.map((o) => (o.id === 'o1' ? { ...o, mine: true } : o)) };
    rerender(<DatePollCard poll={saved} {...props} />);
    expect(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: 'Save my dates' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('names each checkbox by date and time', () => {
    const sameDay: DatePoll = {
      options: [
        { id: null, starts_at: '2026-12-13T00:00:00Z', count: 0, mine: false },
        { id: 'o1', starts_at: '2026-12-13T02:00:00Z', count: 0, mine: false },
      ],
    };
    setup({ poll: sameDay });
    expect(screen.getByRole('checkbox', { name: 'Sat, Dec 12 · 7:00 pm' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Sat, Dec 12 · 9:00 pm' })).toBeTruthy();
  });

  it('saves currentWorks and the picked option ids', () => {
    const { onSave } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sat, Dec 12 · 7:00 pm' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save my dates' }));
    expect(onSave).toHaveBeenCalledWith(false, ['o1', 'o2']);
  });

  it('asks a guest for a name first', () => {
    const onNameChange = vi.fn();
    setup({ needsName: true, name: '', onNameChange });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sun, Dec 13 · 7:00 pm' }));
    expect(screen.getByRole('button', { name: 'Save my dates' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Ada' } });
    expect(onNameChange).toHaveBeenCalledWith('Ada');
  });

  it('shows a host Move and Keep, with no toggles or save', () => {
    setup({ mode: 'host' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save my dates' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep Sat, Dec 12' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move to Sun, Dec 13' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move to Mon, Dec 14' })).toBeTruthy();
  });

  it('keeps without asking', () => {
    const { onChoose } = setup({ mode: 'host' });
    fireEvent.click(screen.getByRole('button', { name: 'Keep Sat, Dec 12' }));
    expect(onChoose).toHaveBeenCalledWith(null);
  });

  it('asks before moving, then moves', () => {
    const { onChoose } = setup({ mode: 'host' });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Sun, Dec 13' }));
    expect(onChoose).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Move the game to Sun, Dec 13 · 7:00 pm? Everyone booked gets an alert, and guests get an email.',
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move it' }));
    expect(onChoose).toHaveBeenCalledWith('o1');
  });

  it('backs out of a move with Not yet', () => {
    const { onChoose } = setup({ mode: 'host' });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Sun, Dec 13' }));
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(onChoose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Move it' })).toBeNull();
  });
});
