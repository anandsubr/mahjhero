import { useEffect } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchPuzzles = vi.fn();
const addPuzzle = vi.fn();
const updatePuzzle = vi.fn();
const deletePuzzle = vi.fn();

vi.mock('../../lib/puzzles', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/puzzles')>();
  return {
    ...actual,
    fetchPuzzles: (...args: unknown[]) => fetchPuzzles(...args),
    addPuzzle: (...args: unknown[]) => addPuzzle(...args),
    updatePuzzle: (...args: unknown[]) => updatePuzzle(...args),
    deletePuzzle: (...args: unknown[]) => deletePuzzle(...args),
  };
});

const push = vi.fn();
const replace = vi.fn();
const back = vi.fn();
const canGoBack = vi.fn(() => true);
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, replace, back, canGoBack }),
  usePathname: () => '/admin/puzzles',
  useFocusEffect: (cb: () => void | (() => void)) => {
    useEffect(cb, [cb]);
  },
  Redirect: ({ href }: { href: string }) => <div data-testid={`redirect-${href}`} />,
}));

const session = { user: { id: 'you' } };
vi.mock('../../lib/session', () => ({
  useSession: () => ({ session, loading: false }),
}));

import AdminPuzzlesScreen from '../admin/puzzles';

const PUZZLES = [
  {
    id: 'next',
    title: '',
    tiles: ['1D'],
    question: 'Next week question',
    answer: 0,
    explanation: '',
    author: '',
    publish_on: '2026-11-30',
    created_at: '',
  },
  {
    id: 'now',
    title: 'First Charleston',
    tiles: ['2B', '2B', 'J', '5D'],
    question: 'Which tile do you pass?',
    answer: 3,
    explanation: 'Never a joker.',
    author: 'Ruth',
    publish_on: '2026-11-23',
    created_at: '',
  },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
  fetchPuzzles.mockReset();
  fetchPuzzles.mockResolvedValue(PUZZLES);
  addPuzzle.mockReset();
  addPuzzle.mockResolvedValue({ error: null });
  updatePuzzle.mockReset();
  updatePuzzle.mockResolvedValue({ error: null });
  deletePuzzle.mockReset();
  deletePuzzle.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.useRealTimers();
});

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('AdminPuzzlesScreen', () => {
  it('lists puzzles and marks the one live this week', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    expect(screen.getByText('Next week question')).toBeTruthy();
    expect(screen.getAllByText('Live this week')).toHaveLength(1);
    expect(screen.getByLabelText('Tiles: 2 Bam, 2 Bam, Joker, 5 Dot')).toBeTruthy();
  });

  it('shows each puzzle\'s title and its answer tile by name', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    expect(screen.getByText('First Charleston')).toBeTruthy();
    expect(screen.getByText('Answer: 5 Dot · by Ruth')).toBeTruthy();
    expect(screen.getByText('Answer: 1 Dot')).toBeTruthy();
  });

  it('defaults the publish date to the coming Monday', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    expect((screen.getByLabelText('Publish on (YYYY-MM-DD)') as HTMLInputElement).value).toBe(
      '2026-11-30',
    );
  });

  it('previews tiles as typed and flags a bad code', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    type('Tiles', '3c rd');
    expect(screen.getByRole('button', { name: '3 Crak' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Red Dragon' })).toBeTruthy();
    type('Tiles', '3c XX');
    expect(screen.getByText('"XX" isn\'t a tile code.')).toBeTruthy();
  });

  it('has no written options', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    expect(screen.queryByLabelText('Option 1')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add an option' })).toBeNull();
  });

  it('adds a puzzle with the tapped tile as the answer', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    type('Title (optional)', 'Keep it');
    type('Tiles', '2B J 5D');
    expect(screen.getByText('Tap the right tile')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Joker' }));
    expect(screen.getByRole('button', { name: 'Joker, Correct answer' })).toBeTruthy();
    expect(screen.getByText('Correct answer: Joker')).toBeTruthy();
    type('Question', 'Keep or pass?');
    type('Author', 'Ruth');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(addPuzzle).toHaveBeenCalledTimes(1));
    expect(addPuzzle).toHaveBeenCalledWith({
      title: 'Keep it',
      tiles: ['2B', 'J', '5D'],
      question: 'Keep or pass?',
      answer: 1,
      explanation: '',
      author: 'Ruth',
      publish_on: '2026-11-30',
    });
  });

  it('asks for a correct answer before saving', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    type('Tiles', '2B');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Tap the tile that is the answer.')).toBeTruthy();
    expect(addPuzzle).not.toHaveBeenCalled();
  });

  it('clears the pick when the tiles no longer reach it', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    type('Tiles', '2B J 5D');
    fireEvent.click(screen.getByRole('button', { name: '5 Dot' }));
    expect(screen.getByText('Correct answer: 5 Dot')).toBeTruthy();
    type('Tiles', '2B J 5D 6D');
    expect(screen.getByText('Correct answer: 5 Dot')).toBeTruthy();
    type('Tiles', '2B J');
    expect(screen.queryByText(/Correct answer/)).toBeNull();
    type('Question', 'Keep or pass?');
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Tap the tile that is the answer.')).toBeTruthy();
    expect(addPuzzle).not.toHaveBeenCalled();
  });

  it('edits a puzzle in place', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    fireEvent.click(screen.getByRole('button', { name: 'Edit puzzle for 2026-11-23' }));
    const questions = screen.getAllByLabelText('Question') as HTMLInputElement[];
    expect(questions[0].value).toBe('Which tile do you pass?');
    fireEvent.change(questions[0], { target: { value: 'Pass which?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(updatePuzzle).toHaveBeenCalledWith(
        'now',
        expect.objectContaining({
          question: 'Pass which?',
          title: 'First Charleston',
          answer: 3,
          tiles: ['2B', '2B', 'J', '5D'],
        }),
      ),
    );
  });

  it('deletes after a confirm', async () => {
    render(<AdminPuzzlesScreen />);
    await screen.findByText('Which tile do you pass?');
    fireEvent.click(screen.getByRole('button', { name: 'Delete puzzle for 2026-11-23' }));
    expect(screen.getByText('Delete this puzzle?')).toBeTruthy();
    expect(deletePuzzle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(deletePuzzle).toHaveBeenCalledWith('now'));
  });
});
