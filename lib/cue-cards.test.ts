import { beforeEach, describe, expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'web' }));
vi.mock('react-native', () => ({ Platform: platform }));
const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

import raw from '../content/cue-cards.json';
import {
  CUE_CARD_DECK,
  autoOpenedKey,
  isBeginnerForEvent,
  loadCueCardsAutoOpened,
  markCueCardsAutoOpened,
  parseCueCards,
  shouldAutoOpen,
} from './cue-cards';

beforeEach(() => {
  platform.OS = 'web';
  storage.getItem.mockReset();
  storage.setItem.mockReset();
  globalThis.localStorage.clear();
});

describe('the shipped deck', () => {
  it('has the four cards, every one usable', () => {
    expect(CUE_CARD_DECK.cards.map((c) => c.id)).toEqual([
      'charleston',
      'calling',
      'dead-hands',
      'etiquette',
    ]);
    // Nothing in the file was dropped as malformed.
    expect(CUE_CARD_DECK.cards).toHaveLength(raw.cards.length);
    for (const card of CUE_CARD_DECK.cards) {
      expect(card.bullets.length).toBeGreaterThanOrEqual(4);
      expect(card.bullets.length).toBeLessThanOrEqual(6);
    }
  });

  it('is marked as draft with a source note', () => {
    expect(CUE_CARD_DECK.draft).toBe(true);
    expect(raw.source.length).toBeGreaterThan(0);
  });
});

describe('parseCueCards', () => {
  it('skips malformed cards and blank bullets', () => {
    const deck = parseCueCards({
      version: 2,
      draft: false,
      cards: [
        { id: 'a', title: ' A ', bullets: ['one', '', 3, ' two '] },
        { id: 'b', title: 'No bullets', bullets: [] },
        { id: 'c', title: 'Only junk', bullets: ['  ', null] },
        { title: 'No id', bullets: ['x'] },
        { id: 'd', bullets: ['x'] },
        { id: 'e', title: 'Bullets not a list', bullets: 'x' },
        { id: 'a', title: 'Repeated id', bullets: ['x'] },
        null,
        'card',
      ],
    });
    expect(deck).toEqual({
      version: 2,
      draft: false,
      cards: [{ id: 'a', title: 'A', bullets: ['one', 'two'] }],
    });
  });

  it('returns an empty deck for nonsense', () => {
    expect(parseCueCards(null)).toEqual({ version: 0, draft: false, cards: [] });
    expect(parseCueCards({ cards: 'nope' }).cards).toEqual([]);
  });
});

describe('isBeginnerForEvent / shouldAutoOpen', () => {
  it('counts an "I\'m new" RSVP or a beginner profile', () => {
    expect(isBeginnerForEvent({ skillLevel: 'beginner', rsvpIsBeginner: null })).toBe(true);
    expect(isBeginnerForEvent({ skillLevel: 'advanced', rsvpIsBeginner: true })).toBe(true);
    expect(isBeginnerForEvent({ skillLevel: null, rsvpIsBeginner: true })).toBe(true);
    expect(isBeginnerForEvent({ skillLevel: 'intermediate', rsvpIsBeginner: false })).toBe(false);
    expect(isBeginnerForEvent({ skillLevel: null, rsvpIsBeginner: null })).toBe(false);
  });

  it('opens once, only for a beginner', () => {
    expect(shouldAutoOpen({ skillLevel: 'beginner', rsvpIsBeginner: null, alreadyOpened: false })).toBe(true);
    expect(shouldAutoOpen({ skillLevel: null, rsvpIsBeginner: true, alreadyOpened: false })).toBe(true);
    expect(shouldAutoOpen({ skillLevel: 'beginner', rsvpIsBeginner: true, alreadyOpened: true })).toBe(false);
    expect(shouldAutoOpen({ skillLevel: 'advanced', rsvpIsBeginner: false, alreadyOpened: false })).toBe(false);
  });
});

describe('remembering the auto-open', () => {
  it('uses localStorage on web, per event', async () => {
    expect(await loadCueCardsAutoOpened('e1')).toBe(false);
    await markCueCardsAutoOpened('e1');
    expect(globalThis.localStorage.getItem(autoOpenedKey('e1'))).toBe('1');
    expect(await loadCueCardsAutoOpened('e1')).toBe(true);
    expect(await loadCueCardsAutoOpened('e2')).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('uses AsyncStorage on native', async () => {
    platform.OS = 'ios';
    storage.getItem.mockResolvedValueOnce(null).mockResolvedValueOnce('1');
    storage.setItem.mockResolvedValue(undefined);
    expect(await loadCueCardsAutoOpened('e1')).toBe(false);
    await markCueCardsAutoOpened('e1');
    expect(storage.setItem).toHaveBeenCalledWith('cue-cards-auto-opened:e1', '1');
    expect(await loadCueCardsAutoOpened('e1')).toBe(true);
  });

  it('never throws when storage fails', async () => {
    platform.OS = 'ios';
    storage.getItem.mockRejectedValue(new Error('boom'));
    storage.setItem.mockRejectedValue(new Error('boom'));
    expect(await loadCueCardsAutoOpened('e1')).toBe(false);
    await expect(markCueCardsAutoOpened('e1')).resolves.toBeUndefined();
  });
});
