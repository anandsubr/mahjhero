import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import raw from '../content/cue-cards.json';
import type { SkillLevel } from './profile';

/**
 * Cue cards (pivot batch 4a): short, static rules reminders a player can
 * pull up on the game screen -- the Charleston, calling, dead hands and
 * table etiquette. The words live in content/cue-cards.json so a reviewed
 * version can replace the draft without touching code.
 */

export type CueCard = {
  id: string;
  title: string;
  bullets: string[];
};

export type CueCardDeck = {
  version: number;
  /** The file's own "not reviewed yet" flag. Never shown to players. */
  draft: boolean;
  cards: CueCard[];
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Reads a cue-card file. A malformed card (no id or title, no usable
 * bullets, a repeated id) is skipped rather than failing the whole deck;
 * blank or non-string bullets inside an otherwise good card are dropped.
 */
export function parseCueCards(input: unknown): CueCardDeck {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const version = typeof obj.version === 'number' ? obj.version : 0;
  const draft = obj.draft === true;
  const seen = new Set<string>();
  const cards: CueCard[] = [];
  for (const entry of Array.isArray(obj.cards) ? obj.cards : []) {
    if (!entry || typeof entry !== 'object') continue;
    const { id, title, bullets } = entry as Record<string, unknown>;
    if (!isNonEmptyString(id) || !isNonEmptyString(title) || !Array.isArray(bullets)) continue;
    if (seen.has(id)) continue;
    const clean = bullets.filter(isNonEmptyString).map((b) => b.trim());
    if (clean.length === 0) continue;
    seen.add(id);
    cards.push({ id, title: title.trim(), bullets: clean });
  }
  return { version, draft, cards };
}

export const CUE_CARD_DECK: CueCardDeck = parseCueCards(raw);
export const CUE_CARDS: CueCard[] = CUE_CARD_DECK.cards;

/**
 * Whether the signed-in player counts as new for this game: they ticked
 * "I'm new" on the Mahj Night RSVP (event_rsvps.is_beginner), or their
 * profile's skill level is beginner. Either input may be unknown (null).
 */
export function isBeginnerForEvent({
  skillLevel,
  rsvpIsBeginner,
}: {
  skillLevel: SkillLevel | null | undefined;
  rsvpIsBeginner: boolean | null | undefined;
}): boolean {
  return rsvpIsBeginner === true || skillLevel === 'beginner';
}

/** Open the drawer by itself once per game, and only for a new player. */
export function shouldAutoOpen({
  skillLevel,
  rsvpIsBeginner,
  alreadyOpened,
}: {
  skillLevel: SkillLevel | null | undefined;
  rsvpIsBeginner: boolean | null | undefined;
  alreadyOpened: boolean;
}): boolean {
  if (alreadyOpened) return false;
  return isBeginnerForEvent({ skillLevel, rsvpIsBeginner });
}

// ---------------------------------------------------------------------------
// "Already auto-opened for this game", per device
// ---------------------------------------------------------------------------

// Same storage pattern as lib/mahj-nights.ts's RSVP secret: localStorage on
// web, AsyncStorage on native.
export const autoOpenedKey = (eventId: string) => `cue-cards-auto-opened:${eventId}`;

/** True once this device has auto-opened the cue cards for this game. False on any failure. */
export async function loadCueCardsAutoOpened(eventId: string): Promise<boolean> {
  try {
    const value =
      Platform.OS === 'web'
        ? (globalThis.localStorage?.getItem(autoOpenedKey(eventId)) ?? null)
        : await AsyncStorage.getItem(autoOpenedKey(eventId));
    return value !== null;
  } catch {
    return false;
  }
}

export async function markCueCardsAutoOpened(eventId: string): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(autoOpenedKey(eventId), '1');
    else await AsyncStorage.setItem(autoOpenedKey(eventId), '1');
  } catch {
    // Not fatal: at worst the cards open by themselves once more.
  }
}
