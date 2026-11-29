import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import WarmUpCard from '../WarmUpCard';
import type { WarmUp } from '../../lib/puzzles';

const HIDDEN: WarmUp = {
  id: 'p1',
  title: 'First Charleston',
  tiles: ['2B', '2B', 'J', '5D'],
  question: 'Which tile do you pass?',
  author: 'Ruth',
  publish_on: '2026-11-23',
  revealed: false,
};

// The answer is the first 2 Bam; the second one counts too.
const REVEALED: WarmUp = {
  ...HIDDEN,
  revealed: true,
  answer: 0,
  explanation: 'Never pass a joker, and the dot is the loner.',
};

function tile(i: number) {
  return screen.getByTestId(`warm-up-tiles-${i}`);
}

function selected(i: number) {
  return tile(i).getAttribute('aria-selected') === 'true';
}

describe('WarmUpCard', () => {
  it('renders nothing without a puzzle', () => {
    const { container } = render(<WarmUpCard warmUp={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the kicker, title, question and one button per tile', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    expect(screen.getByText("Tonight's warm-up")).toBeTruthy();
    expect(screen.getByText('First Charleston')).toBeTruthy();
    expect(screen.getByText('Which tile do you pass?')).toBeTruthy();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      '2 Bam',
      '2 Bam',
      'Joker',
      '5 Dot',
    ]);
  });

  it('leaves the title out when there is none', () => {
    render(<WarmUpCard warmUp={{ ...HIDDEN, title: '  ' }} />);
    expect(screen.queryByText('First Charleston')).toBeNull();
    expect(screen.getByText('Which tile do you pass?')).toBeTruthy();
  });

  it('before the start: asks for a tap, and gives nothing away', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    expect(screen.getByText('Tap a tile to answer.')).toBeTruthy();
    expect(screen.queryByText(/Right answer/)).toBeNull();
    expect(screen.queryByText(/Puzzle by/)).toBeNull();
    expect([0, 1, 2, 3].some(selected)).toBe(false);
  });

  it('marks a tapped tile as the pick, one at a time', () => {
    render(<WarmUpCard warmUp={HIDDEN} />);
    fireEvent.click(tile(2));
    expect(selected(2)).toBe(true);
    expect(tile(2).getAttribute('aria-label')).toBe('Joker, Your pick');
    expect(screen.getByText('The answer shows when the game starts.')).toBeTruthy();
    expect(screen.queryByText('Tap a tile to answer.')).toBeNull();
    fireEvent.click(tile(3));
    expect(selected(3)).toBe(true);
    expect(selected(2)).toBe(false);
    expect(tile(2).getAttribute('aria-label')).toBe('Joker');
  });

  it('after the start without a tap: rings the right tiles and explains', () => {
    render(<WarmUpCard warmUp={REVEALED} />);
    expect(screen.queryByText('Tap a tile to answer.')).toBeNull();
    expect(screen.getByText('Right answer: 2 Bam.')).toBeTruthy();
    // Both 2 Bams are right; nothing else is ringed.
    expect([0, 1, 2, 3].map(selected)).toEqual([true, true, false, false]);
    expect(tile(1).getAttribute('aria-label')).toBe('2 Bam, Right answer');
    expect(screen.getByText('Never pass a joker, and the dot is the loner.')).toBeTruthy();
    expect(screen.getByText('Puzzle by Ruth')).toBeTruthy();
  });

  it('a wrong pick is ringed too, and the right answer named', () => {
    render(<WarmUpCard warmUp={REVEALED} />);
    fireEvent.click(tile(2));
    expect([0, 1, 2, 3].map(selected)).toEqual([true, true, true, false]);
    expect(tile(2).getAttribute('aria-label')).toBe('Joker, Your pick');
    expect(screen.getByText('Right answer: 2 Bam.')).toBeTruthy();
    expect(screen.queryByText('You got it.')).toBeNull();
  });

  it('a pick of either repeated tile is right', () => {
    render(<WarmUpCard warmUp={REVEALED} />);
    fireEvent.click(tile(1));
    expect(screen.getByText('You got it.')).toBeTruthy();
    expect(screen.queryByText(/Right answer:/)).toBeNull();
    expect(tile(1).getAttribute('aria-label')).toBe('2 Bam, Right answer, Your pick');
  });

  it('leaves out the author line when there is none', () => {
    render(<WarmUpCard warmUp={{ ...REVEALED, author: '', explanation: '' }} />);
    expect(screen.queryByText(/Puzzle by/)).toBeNull();
    expect(screen.getByText('Right answer: 2 Bam.')).toBeTruthy();
  });

  it('clears the pick for a different puzzle', () => {
    const { rerender } = render(<WarmUpCard warmUp={HIDDEN} />);
    fireEvent.click(tile(2));
    rerender(<WarmUpCard warmUp={{ ...HIDDEN, id: 'p2' }} />);
    expect(selected(2)).toBe(false);
    expect(screen.getByText('Tap a tile to answer.')).toBeTruthy();
  });

  it('draws the footer under the puzzle', () => {
    render(<WarmUpCard warmUp={HIDDEN} footer={<span>Cue cards for the table ›</span>} />);
    expect(screen.getByText('Cue cards for the table ›')).toBeTruthy();
  });
});
