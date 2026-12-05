import { beforeEach, describe, expect, it, vi } from 'vitest';

const secondOrder = vi.fn();
const insertResult = vi.fn();
const selectAfterUpdate = vi.fn();
const deleteResult = vi.fn();
const rpc = vi.fn();
const insertArg = vi.fn();
const updateArg = vi.fn();

vi.mock('./supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({ order: vi.fn(() => ({ order: secondOrder })) })),
      insert: (row: unknown) => {
        insertArg(row);
        return insertResult();
      },
      update: (row: unknown) => {
        updateArg(row);
        return { eq: vi.fn(() => ({ select: selectAfterUpdate })) };
      },
      delete: vi.fn(() => ({ eq: vi.fn(() => ({ select: deleteResult })) })),
    })),
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));

import { GENERIC_ERROR } from './constants';
import {
  addPuzzle,
  asWarmUp,
  deletePuzzle,
  fetchPuzzles,
  fetchWarmUp,
  isDateKey,
  isRightTile,
  livePuzzleId,
  nextMonday,
  NOT_ADMIN,
  parseTiles,
  setPuzzleEnabled,
  tileName,
  tileNames,
  updatePuzzle,
  validatePuzzle,
  type Puzzle,
  type PuzzleInput,
} from './puzzles';
import * as emailWarmUp from '../supabase/functions/deliver-notifications/warm-up';

const INPUT: PuzzleInput = {
  title: 'First Charleston',
  tiles: ['2B', '2B', 'J', '5D'],
  question: 'Which tile do you pass?',
  answer: 3,
  explanation: 'Never pass a joker.',
  author: 'Ruth',
  publish_on: '2026-11-30',
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const m of [secondOrder, insertResult, selectAfterUpdate, deleteResult, rpc]) {
    m.mockReset();
    m.mockRejectedValue(new Error('network down'));
  }
  insertArg.mockReset();
  updateArg.mockReset();
});

describe('parseTiles', () => {
  it('reads codes separated by spaces', () => {
    expect(parseTiles('2B 2B J 5D')).toEqual({ tiles: ['2B', '2B', 'J', '5D'], error: null });
  });

  it('takes any case, commas and extra spaces', () => {
    expect(parseTiles('  rd, gd  wd n e s w f 9c ')).toEqual({
      tiles: ['RD', 'GD', 'WD', 'N', 'E', 'S', 'W', 'F', '9C'],
      error: null,
    });
  });

  it('names the first code outside the set', () => {
    expect(parseTiles('2B 0D 5D')).toEqual({ tiles: null, error: '"0D" isn\'t a tile code.' });
    expect(parseTiles('2B XD')).toEqual({ tiles: null, error: '"XD" isn\'t a tile code.' });
    expect(parseTiles('10B').error).toBe('"10B" isn\'t a tile code.');
  });

  it('refuses an empty hand and more than 14 tiles', () => {
    expect(parseTiles('   ').error).toBe('Type at least one tile.');
    expect(parseTiles(Array(15).fill('1B').join(' ')).error).toBe('At most 14 tiles. This has 15.');
    expect(parseTiles(Array(14).fill('1B').join(' ')).tiles).toHaveLength(14);
  });
});

describe('tile names', () => {
  it('reads codes as words', () => {
    expect(tileNames(['2B', '2B', 'J', '5D'])).toBe('2 Bam, 2 Bam, Joker, 5 Dot');
    expect(tileName('3C')).toBe('3 Crak');
    expect(tileName('WD')).toBe('Soap');
    expect(tileName('RD')).toBe('Red Dragon');
    expect(tileName('N')).toBe('North');
    expect(tileName('F')).toBe('Flower');
  });

  // The reminder email (deliver-notifications/warm-up.ts) can't import lib/,
  // so it keeps its own copy. Same words for every code.
  it('matches the email copy for every code', () => {
    const all = [
      ...['B', 'C', 'D'].flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${n}${s}`)),
      'N', 'E', 'S', 'W', 'RD', 'GD', 'WD', 'F', 'J',
    ];
    for (const code of all) expect(emailWarmUp.tileName(code)).toBe(tileName(code));
  });
});

describe('isRightTile', () => {
  it('counts any tile with the answer tile\'s code', () => {
    const tiles = ['2B', '2B', 'J', '5D'];
    expect(isRightTile(tiles, 0, 0)).toBe(true);
    expect(isRightTile(tiles, 0, 1)).toBe(true);
    expect(isRightTile(tiles, 0, 2)).toBe(false);
    expect(isRightTile(tiles, 3, 3)).toBe(true);
    expect(isRightTile(tiles, 3, 0)).toBe(false);
  });

  it('is never right for an answer outside the tiles', () => {
    expect(isRightTile(['J'], 4, 0)).toBe(false);
  });
});

describe('validatePuzzle', () => {
  it('accepts a good puzzle', () => {
    expect(validatePuzzle(INPUT)).toBeNull();
  });

  it('words each limit', () => {
    expect(validatePuzzle({ ...INPUT, tiles: [] })).toBe('Type at least one tile.');
    expect(validatePuzzle({ ...INPUT, question: '  ' })).toBe('Write the question.');
    expect(validatePuzzle({ ...INPUT, question: 'x'.repeat(301) })).toMatch(/under 300/);
    expect(validatePuzzle({ ...INPUT, title: 'x'.repeat(41) })).toMatch(/title under 40/);
    expect(validatePuzzle({ ...INPUT, title: '' })).toBeNull();
    expect(validatePuzzle({ ...INPUT, answer: 4 })).toBe('Tap the tile that is the answer.');
    expect(validatePuzzle({ ...INPUT, answer: -1 })).toBe('Tap the tile that is the answer.');
    expect(validatePuzzle({ ...INPUT, explanation: 'x'.repeat(1001) })).toMatch(/under 1000/);
    expect(validatePuzzle({ ...INPUT, author: 'x'.repeat(81) })).toMatch(/under 80/);
    expect(validatePuzzle({ ...INPUT, publish_on: '2026-02-30' })).toBe('Use a date like 2026-12-07.');
  });
});

describe('dates', () => {
  it('checks real YYYY-MM-DD dates', () => {
    expect(isDateKey('2026-11-30')).toBe(true);
    expect(isDateKey('2026-2-3')).toBe(false);
    expect(isDateKey('2026-13-01')).toBe(false);
  });

  it('defaults to the coming Monday, a week out on a Monday', () => {
    expect(nextMonday(new Date(2026, 10, 28))).toBe('2026-11-30'); // Saturday
    expect(nextMonday(new Date(2026, 10, 29))).toBe('2026-11-30'); // Sunday
    expect(nextMonday(new Date(2026, 10, 30))).toBe('2026-12-07'); // Monday
    expect(nextMonday(new Date(2026, 11, 29))).toBe('2027-01-04'); // across a year
  });

  it('marks the newest puzzle already published as live', () => {
    const p = (id: string, publish_on: string) => ({ ...INPUT, id, publish_on, created_at: '' }) as Puzzle;
    const list = [p('next', '2026-11-30'), p('now', '2026-11-23'), p('old', '2026-11-16')];
    expect(livePuzzleId(list, new Date(2026, 10, 28))).toBe('now');
    expect(livePuzzleId(list, new Date(2026, 10, 30))).toBe('next');
    expect(livePuzzleId(list, new Date(2026, 10, 1))).toBeNull();
  });
});

describe('admin CRUD', () => {
  it('lists puzzles, null on failure', async () => {
    secondOrder.mockResolvedValue({ data: [{ id: 'p1' }], error: null });
    expect(await fetchPuzzles()).toEqual([{ id: 'p1' }]);
    secondOrder.mockResolvedValue({ data: null, error: { message: 'denied' } });
    expect(await fetchPuzzles()).toBeNull();
    secondOrder.mockRejectedValue(new Error('down'));
    expect(await fetchPuzzles()).toBeNull();
  });

  it('adds a trimmed puzzle', async () => {
    insertResult.mockResolvedValue({ error: null });
    expect(await addPuzzle({ ...INPUT, question: '  Which tile?  ', author: ' Ruth ', title: ' First Charleston ' })).toEqual({
      error: null,
    });
    expect(insertArg).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'Which tile?', author: 'Ruth', answer: 3, title: 'First Charleston' }),
    );
  });

  it('refuses an invalid puzzle without a write', async () => {
    expect(await addPuzzle({ ...INPUT, question: '' })).toEqual({ error: 'Write the question.' });
    expect(insertArg).not.toHaveBeenCalled();
  });

  it('words an RLS refusal, and hides other database errors', async () => {
    insertResult.mockResolvedValue({ error: { code: '42501', message: 'row-level security' } });
    expect(await addPuzzle(INPUT)).toEqual({ error: NOT_ADMIN });
    insertResult.mockResolvedValue({ error: { code: '23514', message: 'violates check' } });
    expect(await addPuzzle(INPUT)).toEqual({ error: GENERIC_ERROR });
    insertResult.mockRejectedValue(new Error('down'));
    expect(await addPuzzle(INPUT)).toEqual({ error: GENERIC_ERROR });
  });

  it('updates, and treats zero matched rows as a failure', async () => {
    selectAfterUpdate.mockResolvedValue({ data: [{ id: 'p1' }], error: null });
    expect(await updatePuzzle('p1', INPUT)).toEqual({ error: null });
    expect(updateArg).toHaveBeenCalledWith(expect.objectContaining({ publish_on: '2026-11-30' }));
    selectAfterUpdate.mockResolvedValue({ data: [], error: null });
    expect(await updatePuzzle('p1', INPUT)).toEqual({ error: GENERIC_ERROR });
  });

  it('deletes, and treats zero matched rows as a failure', async () => {
    deleteResult.mockResolvedValue({ data: [{ id: 'p1' }], error: null });
    expect(await deletePuzzle('p1')).toEqual({ error: null });
    deleteResult.mockResolvedValue({ data: [], error: null });
    expect(await deletePuzzle('p1')).toEqual({ error: GENERIC_ERROR });
    deleteResult.mockRejectedValue(new Error('down'));
    expect(await deletePuzzle('p1')).toEqual({ error: GENERIC_ERROR });
  });
});

const RAW = {
  id: 'p1',
  title: 'First Charleston',
  tiles: ['2B', 'J'],
  question: 'Pass what?',
  author: 'Ruth',
  publish_on: '2026-11-23',
  revealed: false,
};

describe('fetchWarmUp', () => {
  it('calls warm_up_for_event and returns the warm-up', async () => {
    rpc.mockResolvedValue({ data: RAW, error: null });
    expect(await fetchWarmUp('e1')).toEqual(RAW);
    expect(rpc).toHaveBeenCalledWith('warm_up_for_event', { target_event: 'e1' });
  });

  it('is null for no puzzle, an error, or a network failure', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchWarmUp('e1')).toBeNull();
    rpc.mockResolvedValue({ data: null, error: { message: 'not signed in' } });
    expect(await fetchWarmUp('e1')).toBeNull();
    rpc.mockRejectedValue(new Error('down'));
    expect(await fetchWarmUp('e1')).toBeNull();
  });
});

describe('asWarmUp', () => {
  it('keeps the answer only once revealed', () => {
    expect(asWarmUp({ ...RAW, revealed: true, answer: 1, explanation: 'Why' })).toEqual({
      ...RAW,
      revealed: true,
      answer: 1,
      explanation: 'Why',
    });
    expect(asWarmUp({ ...RAW, answer: 1 })).toEqual(RAW);
  });

  it('reads a missing title as none', () => {
    const { title: _title, ...untitled } = RAW;
    expect(asWarmUp(untitled)).toEqual({ ...RAW, title: '' });
  });

  it('rejects things that are not a warm-up', () => {
    expect(asWarmUp(null)).toBeNull();
    expect(asWarmUp({ id: 'p1' })).toBeNull();
    expect(asWarmUp('x')).toBeNull();
  });
});

describe('setPuzzleEnabled', () => {
  it('calls set_club_puzzle_enabled', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await setPuzzleEnabled('c1', false)).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('set_club_puzzle_enabled', { target_club: 'c1', enabled: false });
  });

  it('reports the generic error on failure', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not organizer' } });
    expect(await setPuzzleEnabled('c1', true)).toEqual({ error: GENERIC_ERROR });
    rpc.mockRejectedValue(new Error('down'));
    expect(await setPuzzleEnabled('c1', true)).toEqual({ error: GENERIC_ERROR });
  });
});
