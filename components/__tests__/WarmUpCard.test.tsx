import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import WarmUpCard from '../WarmUpCard';
import type { WarmUp } from '../../lib/puzzles';

const HIDDEN: WarmUp = {
  id: 'p1',
  tiles: ['2B', '2B', 'J', '5D'],
  question: 'Which tile do you pass?',
  options: ['2 Bam', 'Joker', '5 Dot'],
  author: 'Ruth',
  publish_on: '2026-11-23',
  revealed: false,
};

const REVEALED: WarmUp = {
  ...HIDDEN,
  revealed: true,
  answer: 2,
  explanation: 'Never pass a joker, and the pair is worth keeping.',
};

function option(name: RegExp) {
  return screen.getByRole('radio', { name });
}

describe('WarmUpCard', () => {
  it('renders nothing without a puzzle', () => {
    const { container } = render(<WarmUpCard warmUp={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the heading, tiles, question and options', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    expect(screen.getByText("Tonight's warm-up")).toBeTruthy();
    expect(screen.getByLabelText('Tiles: 2 Bam, 2 Bam, Joker, 5 Dot')).toBeTruthy();
    expect(screen.getByText('Which tile do you pass?')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('before the start: says when the answer comes, and gives nothing away', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    expect(screen.getByText('The answer shows when the game starts.')).toBeTruthy();
    expect(screen.queryByText('Right answer')).toBeNull();
    expect(screen.queryByText(/Puzzle by/)).toBeNull();
  });

  it('marks a tapped option as the pick, one at a time', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    fireEvent.click(option(/^Joker$/));
    expect(option(/^Joker, Your pick$/).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Your pick')).toBeTruthy();
    fireEvent.click(option(/^2 Bam$/));
    expect(option(/^2 Bam, Your pick$/).getAttribute('aria-checked')).toBe('true');
    expect(option(/^Joker$/).getAttribute('aria-checked')).toBe('false');
    expect(screen.getAllByText('Your pick')).toHaveLength(1);
  });

  it('after the start: marks the right option and shows the explanation and author', () => {
    render(<WarmUpCard warmUp={REVEALED} />);
    expect(screen.queryByText('The answer shows when the game starts.')).toBeNull();
    expect(option(/^5 Dot, Right answer$/)).toBeTruthy();
    expect(screen.getAllByText('Right answer')).toHaveLength(1);
    expect(screen.getByText('Never pass a joker, and the pair is worth keeping.')).toBeTruthy();
    expect(screen.getByText('Puzzle by Ruth')).toBeTruthy();
  });

  it('says both when the pick is the right answer', () => {
    render(<WarmUpCard warmUp={REVEALED} />);
    fireEvent.click(option(/^5 Dot/));
    expect(option(/^5 Dot, Right answer, Your pick$/)).toBeTruthy();
  });

  it('leaves out the author line when there is none', () => {
    render(<WarmUpCard warmUp={{ ...REVEALED, author: '', explanation: '' }} />);
    expect(screen.queryByText(/Puzzle by/)).toBeNull();
  });

  it('clears the pick for a different puzzle', () => {
    const { rerender } = render(<WarmUpCard warmUp={HIDDEN} />);
    fireEvent.click(option(/^Joker$/));
    rerender(<WarmUpCard warmUp={{ ...HIDDEN, id: 'p2' }} />);
    expect(screen.queryByText('Your pick')).toBeNull();
  });
});
