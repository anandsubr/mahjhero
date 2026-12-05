import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import PuzzleTiles, { type TileRing } from './PuzzleTiles';
import { isRightTile, tileName, type WarmUp } from '../lib/puzzles';
import { colors, space, type } from '../lib/theme';

/**
 * "Tonight's warm-up" (pivot batch 4a): the week's puzzle on a game's page
 * and on a Mahj Night's public page. Renders nothing without a puzzle.
 *
 * The tiles are the answer: the player taps one. The pick lives only here
 * on this screen; nothing is saved or sent. The answer (an index into the
 * tiles) arrives with the data once the game has started (`revealed`;
 * warm_up_for_event / night_warm_up leave it out before then). Then every
 * tile with the answer's code gets a jade ring, a wrong pick an accent-700
 * one, and a line says the answer in words, so the ring is never the only
 * sign.
 *
 * `footer` sits at the bottom under a hairline (the game page passes its
 * "Cue cards for the table" row).
 */
export default function WarmUpCard({
  warmUp,
  footer,
}: {
  warmUp: WarmUp | null;
  footer?: ReactNode;
}) {
  const [picked, setPicked] = useState<number | null>(null);

  // A different puzzle (a new week, a different game) starts unpicked.
  const puzzleId = warmUp?.id;
  useEffect(() => {
    setPicked(null);
  }, [puzzleId]);

  if (!warmUp) return null;

  const tiles = warmUp.tiles;
  const answer =
    warmUp.revealed &&
    typeof warmUp.answer === 'number' &&
    warmUp.answer >= 0 &&
    warmUp.answer < tiles.length
      ? warmUp.answer
      : null;
  const explanation = answer !== null ? (warmUp.explanation ?? '').trim() : '';
  const author = warmUp.author.trim();
  const title = warmUp.title.trim();
  const pickedRight = answer !== null && picked !== null && isRightTile(tiles, answer, picked);

  function ring(i: number): TileRing {
    if (answer === null) return picked === i ? 'ink' : null;
    if (isRightTile(tiles, answer, i)) return 'right';
    return picked === i ? 'wrong' : null;
  }

  function note(i: number): string | null {
    const notes: string[] = [];
    if (answer !== null && isRightTile(tiles, answer, i)) notes.push('Right answer');
    if (picked === i) notes.push('Your pick');
    return notes.length > 0 ? notes.join(', ') : null;
  }

  return (
    <View style={styles.card} testID="warm-up-card">
      <Text style={styles.kicker} accessibilityRole="header">
        Tonight's warm-up
      </Text>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Text style={styles.question}>{warmUp.question}</Text>

      <PuzzleTiles
        tiles={tiles}
        testID="warm-up-tiles"
        onPressTile={setPicked}
        ring={ring}
        note={note}
      />

      {answer === null ? (
        <Text style={styles.helper}>
          {picked === null ? 'Tap a tile to answer.' : 'The answer shows when the game starts.'}
        </Text>
      ) : (
        <View style={styles.reveal}>
          <Text style={styles.verdict}>
            {pickedRight ? 'You got it.' : `Right answer: ${tileName(tiles[answer])}.`}
          </Text>
          {explanation ? <Text style={styles.body}>{explanation}</Text> : null}
          {author ? <Text style={styles.helper}>Puzzle by {author}</Text> : null}
        </View>
      )}

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 18,
    gap: space[3],
  },
  kicker: {
    fontFamily: type.bodyBold,
    fontSize: type.size.helper,
    letterSpacing: 1,
    // Written in sentence case so a screen reader says the words, not
    // the letters; drawn in capitals.
    textTransform: 'uppercase',
    color: colors.accent[700],
  },
  title: {
    fontFamily: type.heading,
    fontSize: type.size.h3,
    lineHeight: 34,
    color: colors.text,
  },
  question: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    lineHeight: 26,
    color: colors.text,
  },
  helper: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 22,
    color: colors.textMuted,
  },
  reveal: { gap: space[2] },
  verdict: {
    fontFamily: type.bodyBold,
    fontSize: type.size.body,
    lineHeight: 26,
    color: colors.text,
  },
  body: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    lineHeight: 26,
    color: colors.text,
  },
  footer: {
    marginTop: 16 - space[3],
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
});
