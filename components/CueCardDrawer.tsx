import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import Button from './Button';
import { ChevronRightIcon } from './icons';
import { CUE_CARDS, type CueCard } from '../lib/cue-cards';
import { colors, layout, radius, shadow, space, type } from '../lib/theme';

/**
 * The game screen's cue cards: short rules reminders (the Charleston,
 * calling, dead hands, etiquette) in a bottom sheet. Same shell as
 * SeatSheet / BringSomeoneSheet -- scrim, grabber, bg sheet with the card
 * radius -- so every game-screen panel looks and dismisses alike.
 *
 * Card titles are in-screen tabs (docs/design/RULES.md §3: ink when active
 * with a 3px ink underline, muted otherwise, one divider under the row),
 * with Previous / Next under the card for going through them in order.
 * No primary action: this sheet only shows things.
 *
 * The deck's `draft` flag is deliberately not shown to players.
 */
export default function CueCardDrawer({
  visible,
  onClose,
  cards = CUE_CARDS,
}: {
  visible: boolean;
  onClose: () => void;
  /** Defaults to content/cue-cards.json; tests pass their own. */
  cards?: CueCard[];
}) {
  const [index, setIndex] = useState(0);

  // Each opening starts at the first card.
  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);

  if (!visible) return null;

  const card = cards[Math.min(index, cards.length - 1)];
  const isFirst = index <= 0;
  const isLast = index >= cards.length - 1;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          testID="cue-cards-scrim"
        />
        <View style={styles.sheet} testID="cue-cards-sheet">
          <View style={styles.grabber} />
          <View style={styles.headerRow}>
            <Text style={styles.heading} accessibilityRole="header" aria-level={2}>
              Cue cards
            </Text>
            <Button
              variant="ghost"
              big={false}
              onPress={onClose}
              accessibilityLabel="Close cue cards"
            >
              Close
            </Button>
          </View>

          {card ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.tabsScroll}
                contentContainerStyle={styles.tabs}
              >
                <View accessibilityRole="tablist" style={styles.tabRow}>
                  {cards.map((c, i) => {
                    const selected = i === index;
                    return (
                      <Pressable
                        key={c.id}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        // react-native-web drops accessibilityState.selected;
                        // the aria prop is what reaches the DOM (as SectionButtons).
                        aria-selected={selected}
                        onPress={() => setIndex(i)}
                        style={({ pressed }) => [styles.tab, pressed && !selected && styles.pressed]}
                      >
                        <Text style={[styles.tabLabel, selected && styles.tabLabelOn]} numberOfLines={1}>
                          {c.title}
                        </Text>
                        <View style={[styles.underline, selected && styles.underlineOn]} />
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
                <Text style={styles.cardTitle} accessibilityRole="header" aria-level={3}>
                  {card.title}
                </Text>
                {card.bullets.map((bullet, i) => (
                  <View key={i} style={styles.bulletRow}>
                    <Text style={styles.bulletMark} aria-hidden>
                      •
                    </Text>
                    <Text style={styles.bulletText}>{bullet}</Text>
                  </View>
                ))}
              </ScrollView>

              <View style={styles.footer}>
                <Button
                  variant="secondary"
                  big={false}
                  disabled={isFirst}
                  onPress={() => setIndex((i) => Math.max(0, i - 1))}
                  accessibilityLabel="Previous card"
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  big={false}
                  disabled={isLast}
                  onPress={() => setIndex((i) => Math.min(cards.length - 1, i + 1))}
                  accessibilityLabel="Next card"
                >
                  Next
                </Button>
              </View>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/**
 * The game screen's way in (design drift fixes §2.4.6): a text row, "Cue
 * cards for the table ›" in accent-700, at the foot of the warm-up card --
 * or, with `standalone`, as its own row on `surface` when there is no
 * warm-up to sit in.
 */
export function CueCardsRow({
  onPress,
  standalone = false,
}: {
  onPress: () => void;
  standalone?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open cue cards"
      style={({ pressed }) => [
        styles.cueRow,
        standalone ? styles.cueRowStandalone : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={styles.cueRowText}>Cue cards for the table</Text>
      <View aria-hidden>
        <ChevronRightIcon size={20} color={colors.accent[700]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cueRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  cueRowStandalone: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  cueRowText: {
    fontFamily: type.bodySemiBold,
    fontSize: type.size.body,
    color: colors.accent[700],
    flexShrink: 1,
  },
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.scrim,
  },
  sheet: {
    width: '100%',
    maxWidth: layout.contentMaxWidth,
    maxHeight: '85%',
    alignSelf: 'center',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 34,
    gap: space[2],
    ...shadow.lg,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.neutral[400],
    marginBottom: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
  },
  heading: {
    fontFamily: type.heading,
    fontSize: type.size.h3,
    color: colors.text,
    flexShrink: 1,
  },
  tabsScroll: { flexGrow: 0 },
  tabs: { flexGrow: 1 },
  tabRow: {
    flexDirection: 'row',
    flexGrow: 1,
    gap: space[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  tab: {
    minHeight: 44,
    paddingTop: 10,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  pressed: { opacity: 0.7 },
  tabLabel: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.textMuted },
  tabLabelOn: { color: colors.text },
  underline: {
    height: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
    marginTop: 6,
    backgroundColor: 'transparent',
  },
  underlineOn: { backgroundColor: colors.text },
  body: { flexGrow: 0 },
  bodyContent: { gap: space[2], paddingVertical: space[2] },
  cardTitle: {
    fontFamily: type.bodyBold,
    fontSize: type.size.bodyLarge,
    color: colors.text,
  },
  bulletRow: { flexDirection: 'row', gap: space[2] },
  bulletMark: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    lineHeight: 26,
    color: colors.textMuted,
  },
  bulletText: {
    flex: 1,
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    lineHeight: 26,
    color: colors.text,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space[2],
  },
});
