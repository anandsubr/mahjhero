/**
 * The weekly puzzle in a game reminder (pivot batch 4a). `event_warm_up`
 * (20261201090000_weekly_puzzle.sql) gives the game's puzzle; the email
 * only ever carries the question and the tiles, never the answer, so a
 * reminder sent after the start still doesn't give it away.
 *
 * Tile names match lib/puzzles.ts's tileName (lib/puzzles.test.ts pins the
 * two together); functions can't import from lib/.
 */

export type EmailWarmUp = {
  tiles: string[];
  question: string;
};

/** event_id → that game's warm-up, for the rows in one batch. */
export type WarmUps = Map<string, EmailWarmUp>;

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

export function tileName(code: string): string {
  if (/^[1-9][BCD]$/.test(code)) return `${code[0]} ${SUIT_NAMES[code[1]]}`;
  return HONOR_NAMES[code] ?? code;
}

/** "2 Bam, 2 Bam, Joker, 5 Dot" */
export function tileNames(codes: string[]): string {
  return codes.map(tileName).join(', ');
}

/** An RPC payload narrowed to what the email uses, or null. */
export function asEmailWarmUp(raw: unknown): EmailWarmUp | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as Record<string, unknown>;
  if (!Array.isArray(w.tiles) || typeof w.question !== 'string') return null;
  const tiles = w.tiles.filter((t): t is string => typeof t === 'string');
  if (tiles.length === 0 || w.question.trim().length === 0) return null;
  return { tiles, question: w.question.trim() };
}

/** The reminder's warm-up paragraphs. */
export function warmUpParagraphs(warmUp: EmailWarmUp, dayAhead = false): string[] {
  return [
    `${dayAhead ? "Tomorrow's" : "Tonight's"} warm-up: ${warmUp.question}`,
    `The tiles: ${tileNames(warmUp.tiles)}.`,
    'The answer is on the game page once the game starts.',
  ];
}
