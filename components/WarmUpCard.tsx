import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import PuzzleTiles from './PuzzleTiles';
import type { WarmUp } from '../lib/puzzles';
import { colors, radius, shadow, space, type } from '../lib/theme';

/**
 * "Tonight's warm-up" (pivot batch 4a): the week's puzzle on a game's page
 * and on a Mahj Night's public page. Renders nothing without a puzzle.
 *
 * Tapping an option only marks it as this player's pick, here on this
 * screen: nothing is saved or sent. The answer arrives with the data once
 * the game has started (`revealed`; warm_up_for_event / night_warm_up leave
 * it out before then), and then the right option is marked and the
 * explanation shown.
 *
 * The pick and the right answer are each said in words beside the option,
 * never by colour alone. No terracotta fill (docs/design/RULES.md §2-3): a
 * pick is the raised selectedFill with an ink edge.
 */
export default function WarmUpCard({ warmUp }: { warmUp: WarmUp | null }) {
  const [picked, setPicked] = useState<number | null>(null);

  // A different puzzle (a new week, a different game) starts unpicked.
  const puzzleId = warmUp?.id;
  useEffect(() => {
    setPicked(null);
  }, [puzzleId]);

  if (!warmUp) return null;

  const answer = warmUp.revealed && typeof warmUp.answer === 'number' ? warmUp.answer : null;
  const explanation = warmUp.revealed ? (warmUp.explanation ?? '').trim() : '';
  const author = warmUp.author.trim();

  return (
    <View style={styles.card} testID="warm-up-card">
      <Text style={styles.heading} accessibilityRole="header">
        Tonight's warm-up
      </Text>
      <PuzzleTiles tiles={warmUp.tiles} testID="warm-up-tiles" />
      <Text style={styles.question}>{warmUp.question}</Text>

      <View style={styles.options} accessibilityRole="radiogroup" aria-label={warmUp.question}>
        {warmUp.options.map((option, i) => {
          const isPick = picked === i;
          const isAnswer = answer === i;
          const notes = [isAnswer ? 'Right answer' : null, isPick ? 'Your pick' : null].filter(
            (n): n is string => n !== null,
          );
          return (
            <Pressable
              key={`${i}-${option}`}
              onPress={() => setPicked(i)}
              accessibilityRole="radio"
              aria-checked={isPick}
              accessibilityLabel={notes.length > 0 ? `${option}, ${notes.join(', ')}` : option}
              style={[styles.option, isPick ? styles.optionPicked : null]}
              testID={`warm-up-option-${i}`}
            >
              <Text style={styles.optionText}>{option}</Text>
              {notes.length > 0 ? (
                <View style={styles.notes}>
                  {isAnswer ? (
                    <View style={styles.note}>
                      <View style={styles.dot} />
                      <Text style={styles.answerText}>Right answer</Text>
                    </View>
                  ) : null}
                  {isPick ? <Text style={styles.pickText}>Your pick</Text> : null}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {warmUp.revealed ? (
        explanation ? <Text style={styles.body}>{explanation}</Text> : null
      ) : (
        <Text style={styles.body}>The answer shows when the game starts.</Text>
      )}
      {warmUp.revealed && author ? <Text style={styles.body}>Puzzle by {author}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: space[4],
    gap: space[3],
  },
  heading: {
    fontFamily: type.heading,
    fontSize: type.size.h3,
    color: colors.text,
  },
  question: {
    fontFamily: type.bodyBold,
    fontSize: type.size.bodyLarge,
    lineHeight: 26,
    color: colors.text,
  },
  options: {
    gap: space[2],
  },
  option: {
    minHeight: 48,
    paddingVertical: space[2],
    paddingHorizontal: space[4],
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
    gap: space[1],
  },
  optionPicked: {
    backgroundColor: colors.selectedFill,
    borderColor: colors.selectedText,
    ...shadow.sm,
  },
  optionText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.body,
    lineHeight: 24,
    color: colors.text,
  },
  notes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[3],
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.statusDot,
  },
  answerText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.statusText,
  },
  pickText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.helper,
    color: colors.textMuted,
  },
  body: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 24,
    color: colors.textMuted,
  },
});
