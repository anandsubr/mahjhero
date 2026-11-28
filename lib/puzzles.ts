import { GENERIC_ERROR } from './constants';
import { supabase } from './supabase';

/**
 * The weekly puzzle ("Tonight's warm-up", pivot batch 4a;
 * supabase/migrations/20261201090000_weekly_puzzle.sql).
 *
 * Admins write puzzles straight into the `puzzles` table (admin-only RLS,
 * the same path as lib/greetings.ts). Players never read that table: the
 * answer has to stay hidden until the game starts, so a game screen reads
 * its warm-up through `warm_up_for_event`, which leaves `answer` and
 * `explanation` out until then.
 */

// ---------------------------------------------------------------------------
// Tile codes
// ---------------------------------------------------------------------------

/** 1B..9B bams, 1C..9C craks, 1D..9D dots, N E S W winds, RD GD WD dragons
 *  (WD is the soap), F flower, J joker. Same set as the table's
 *  puzzles_tiles_codes check. */
export type TileCode = string;

export const MAX_TILES = 14;

const TILE_PATTERN = /^([1-9][BCD]|[NESW]|[RGW]D|F|J)$/;

export function isTileCode(code: string): boolean {
  return TILE_PATTERN.test(code);
}

const SUIT_NAMES: Record<string, string> = { B: 'Bam', C: 'Crak', D: 'Dot' };
const HONOR_NAMES: Record<string, string> = {
  N: 'North',
  E: 'East',
  S: 'South',
  W: 'West',
  RD: 'Red Dragon',
  GD: 'Green Dragon',
  WD: 'Soap',
  F: 'Flower',
  J: 'Joker',
};

/** "2B" → "2 Bam", "J" → "Joker". Unknown codes come back as themselves. */
export function tileName(code: TileCode): string {
  if (/^[1-9][BCD]$/.test(code)) return `${code[0]} ${SUIT_NAMES[code[1]]}`;
  return HONOR_NAMES[code] ?? code;
}

/** "2 Bam, 2 Bam, Joker, 5 Dot" */
export function tileNames(codes: TileCode[]): string {
  return codes.map(tileName).join(', ');
}

export type ParsedTiles = { tiles: TileCode[]; error: null } | { tiles: null; error: string };

/**
 * `parseTiles("2B 2B J 5D")` → the codes. Spaces or commas separate them;
 * case doesn't matter. Refuses an empty hand, more than 14 tiles, and any
 * code outside the set, naming the first bad one.
 */
export function parseTiles(input: string): ParsedTiles {
  const parts = input
    .split(/[\s,]+/)
    .map((p) => p.trim().toUpperCase())
    .filter((p) => p.length > 0);
  if (parts.length === 0) return { tiles: null, error: 'Type at least one tile.' };
  const bad = parts.find((p) => !isTileCode(p));
  if (bad) return { tiles: null, error: `"${bad}" isn't a tile code.` };
  if (parts.length > MAX_TILES) {
    return { tiles: null, error: `At most ${MAX_TILES} tiles. This has ${parts.length}.` };
  }
  return { tiles: parts, error: null };
}

// ---------------------------------------------------------------------------
// Admin CRUD
// ---------------------------------------------------------------------------

export type Puzzle = {
  id: string;
  tiles: TileCode[];
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  author: string;
  /** YYYY-MM-DD */
  publish_on: string;
  created_at: string;
};

export type PuzzleInput = Omit<Puzzle, 'id' | 'created_at'>;

export const PUZZLE_COLUMNS =
  'id, tiles, question, options, answer, explanation, author, publish_on, created_at';

export const QUESTION_MAX = 300;
export const EXPLANATION_MAX = 1000;
export const AUTHOR_MAX = 80;
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 4;

/** The refusal for a non-admin write (RLS, SQLSTATE 42501). */
export const NOT_ADMIN = 'Only admins can change puzzles.';

/**
 * The same limits the table's check constraints hold, worded for the form.
 * `null` when the puzzle is fine to save. Blank options are expected to be
 * dropped by the caller first (see `cleanOptions`).
 */
export function validatePuzzle(input: PuzzleInput): string | null {
  if (input.tiles.length === 0 || input.tiles.length > MAX_TILES || !input.tiles.every(isTileCode)) {
    return parseTiles(input.tiles.join(' ')).error ?? 'Check the tiles.';
  }
  const question = input.question.trim();
  if (question.length === 0) return 'Write the question.';
  if (question.length > QUESTION_MAX) return `Keep the question under ${QUESTION_MAX} characters.`;
  if (input.options.length < OPTIONS_MIN) return 'Give at least two options.';
  if (input.options.length > OPTIONS_MAX) return 'Give at most four options.';
  if (input.options.some((o) => o.trim().length === 0)) return 'Fill in every option.';
  if (!Number.isInteger(input.answer) || input.answer < 0 || input.answer >= input.options.length) {
    return 'Choose the correct answer.';
  }
  if (input.explanation.length > EXPLANATION_MAX) {
    return `Keep the explanation under ${EXPLANATION_MAX} characters.`;
  }
  if (input.author.length > AUTHOR_MAX) return `Keep the author under ${AUTHOR_MAX} characters.`;
  if (!isDateKey(input.publish_on)) return 'Use a date like 2026-12-07.';
  return null;
}

/** A real calendar date in YYYY-MM-DD. */
export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The form's default publish date: the coming Monday (a week out on a
 *  Monday), device-local. */
export function nextMonday(today: Date): string {
  const days = ((8 - today.getDay()) % 7) || 7;
  return dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
}

/**
 * The puzzle games are using today: the newest one published on or before
 * `today` (device-local), the same pick `puzzle_for_event` makes for a game
 * on that date. `null` when none has gone live yet. Expects the list
 * newest-first, as `fetchPuzzles` returns it.
 */
export function livePuzzleId(puzzles: Puzzle[], today: Date): string | null {
  const key = dateKey(today);
  return puzzles.find((p) => p.publish_on <= key)?.id ?? null;
}

function writeError(error: { code?: string; message?: string }, where: string): string {
  console.error(`${where} failed`, error);
  return error.code === '42501' ? NOT_ADMIN : GENERIC_ERROR;
}

function row(input: PuzzleInput) {
  return {
    tiles: input.tiles,
    question: input.question.trim(),
    options: input.options.map((o) => o.trim()),
    answer: input.answer,
    explanation: input.explanation.trim(),
    author: input.author.trim(),
    publish_on: input.publish_on,
  };
}

/** Newest publish date first. Never rejects; null on failure. */
export async function fetchPuzzles(): Promise<Puzzle[] | null> {
  try {
    const { data, error } = await supabase
      .from('puzzles')
      .select(PUZZLE_COLUMNS)
      .order('publish_on', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) {
      console.error('fetchPuzzles failed', error);
      return null;
    }
    return (data ?? []) as Puzzle[];
  } catch (cause) {
    console.error('fetchPuzzles failed', cause);
    return null;
  }
}

/** Never rejects. Validates first, so a bad form never reaches the table's
 *  check constraints (whose raw messages aren't fit to show). */
export async function addPuzzle(input: PuzzleInput): Promise<{ error: string | null }> {
  const invalid = validatePuzzle(input);
  if (invalid) return { error: invalid };
  try {
    const { error } = await supabase.from('puzzles').insert(row(input));
    if (error) return { error: writeError(error, 'addPuzzle') };
    return { error: null };
  } catch (cause) {
    console.error('addPuzzle failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/** Never rejects. `.select('id')` turns a zero-row RLS denial into a
 *  failure, as in lib/greetings.ts's updateGreeting. */
export async function updatePuzzle(
  id: string,
  input: PuzzleInput,
): Promise<{ error: string | null }> {
  const invalid = validatePuzzle(input);
  if (invalid) return { error: invalid };
  try {
    const { data, error } = await supabase
      .from('puzzles')
      .update(row(input))
      .eq('id', id)
      .select('id');
    if (error) return { error: writeError(error, 'updatePuzzle') };
    if (!data || data.length === 0) return { error: GENERIC_ERROR };
    return { error: null };
  } catch (cause) {
    console.error('updatePuzzle failed', cause);
    return { error: GENERIC_ERROR };
  }
}

/** Never rejects. `.select('id')` for the same reason as updatePuzzle. */
export async function deletePuzzle(id: string): Promise<{ error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('puzzles')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) return { error: writeError(error, 'deletePuzzle') };
    if (!data || data.length === 0) return { error: GENERIC_ERROR };
    return { error: null };
  } catch (cause) {
    console.error('deletePuzzle failed', cause);
    return { error: GENERIC_ERROR };
  }
}

// ---------------------------------------------------------------------------
// The warm-up a game shows
// ---------------------------------------------------------------------------

/**
 * What `warm_up_for_event` / `night_warm_up` return. `answer` and
 * `explanation` are only there once `revealed` (the game has started).
 */
export type WarmUp = {
  id: string;
  tiles: TileCode[];
  question: string;
  options: string[];
  author: string;
  publish_on: string;
  revealed: boolean;
  answer?: number;
  explanation?: string;
};

/** Narrows an RPC/edge-function payload to a WarmUp, or null if it isn't
 *  one (including the RPC's own null). */
export function asWarmUp(raw: unknown): WarmUp | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as Record<string, unknown>;
  if (
    typeof w.id !== 'string' ||
    !Array.isArray(w.tiles) ||
    typeof w.question !== 'string' ||
    !Array.isArray(w.options)
  ) {
    return null;
  }
  const revealed = w.revealed === true;
  return {
    id: w.id,
    tiles: w.tiles.filter((t): t is string => typeof t === 'string'),
    question: w.question,
    options: w.options.filter((o): o is string => typeof o === 'string'),
    author: typeof w.author === 'string' ? w.author : '',
    publish_on: typeof w.publish_on === 'string' ? w.publish_on : '',
    revealed,
    ...(revealed && typeof w.answer === 'number' ? { answer: w.answer } : {}),
    ...(revealed && typeof w.explanation === 'string' ? { explanation: w.explanation } : {}),
  };
}

/**
 * The game's warm-up for a signed-in member. Null when there's no puzzle,
 * the viewer isn't in the group, the group turned it off, or the read
 * failed: a missing warm-up is never an error worth showing. Never rejects.
 */
export async function fetchWarmUp(eventId: string): Promise<WarmUp | null> {
  try {
    const { data, error } = await supabase.rpc('warm_up_for_event', { target_event: eventId });
    if (error) {
      console.error('fetchWarmUp failed', error);
      return null;
    }
    return asWarmUp(data);
  } catch (cause) {
    console.error('fetchWarmUp failed', cause);
    return null;
  }
}

/** Organizer-only (set_club_puzzle_enabled). Never rejects. */
export async function setPuzzleEnabled(
  clubId: string,
  enabled: boolean,
): Promise<{ error: string | null }> {
  try {
    const { error } = await supabase.rpc('set_club_puzzle_enabled', {
      target_club: clubId,
      enabled,
    });
    if (error) {
      console.error('setPuzzleEnabled failed', error);
      return { error: GENERIC_ERROR };
    }
    return { error: null };
  } catch (cause) {
    console.error('setPuzzleEnabled failed', cause);
    return { error: GENERIC_ERROR };
  }
}
