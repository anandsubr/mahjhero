import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import MahjongTile from './MahjongTile';
import { ChevronRightIcon } from './icons';
import { glyphForClub } from '../lib/dashboard';
import { formatEventTime } from '../lib/events';
import { dateColumn, gameHeadline } from '../lib/home';
import type { MyGame } from '../lib/my-games';
import { colors, shadow, type } from '../lib/theme';

/**
 * The viewer's part in a game, as the plain role label after the seat count
 * (design drift fixes §1.4): a dot and a word, no filled chip. `jade` is
 * the viewer's own commitment (hosting, going); `muted` is everything else.
 */
export function statusTag(game: MyGame): { label: string; tone: 'jade' | 'muted' } {
  switch (game.myStatus) {
    case 'hosting':
      return { label: 'Hosting', tone: 'jade' };
    case 'going':
      return { label: game.tableLabel ? `Going · ${game.tableLabel}` : 'Going', tone: 'jade' };
    case 'waitlisted':
      return {
        label: game.waitlistPosition ? `Waitlist #${game.waitlistPosition}` : 'Waitlist',
        tone: 'muted',
      };
    case 'invited':
      return { label: 'Invited', tone: 'muted' };
    case 'maybe':
      return { label: 'Maybe', tone: 'muted' };
    case 'not':
      return { label: 'Not going', tone: 'muted' };
  }
}

/** "1 of 8 seats" (§1.7); an uncapped open-seating game is "5 going". */
export function seatsLabel(game: MyGame): string {
  return game.capacity === null
    ? `${game.seatsTaken} going`
    : `${game.seatsTaken} of ${game.capacity} seats`;
}

/**
 * One game, as a card (design drift fixes §2.2; docs/design/drift-fixes/
 * home.png): weekday over the day numeral, then the title, the group line
 * (Home only -- inside a group it's redundant), "time · place", and
 * "1 of 8 seats" with the viewer's role label. Shared by Home, the group's
 * Games and Past games, and Alerts.
 */
export default function GameRow({
  game,
  showClub = false,
  description,
  past = false,
  onPress,
}: {
  game: MyGame;
  showClub?: boolean;
  description?: string | null;
  past?: boolean;
  /** Kept for callers; cards are separated by a gap, not a divider. */
  last?: boolean;
  onPress: (game: MyGame) => void;
}) {
  const headline = gameHeadline(game.title, game.gameMode);
  const date = dateColumn(game.startsAt, game.timezone);
  const time = formatEventTime(game.startsAt, game.timezone);
  const tag = statusTag(game);
  const place = game.venueName ? `${time} · ${game.venueName}` : time;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${headline}, ${game.clubName}, ${date.weekday} ${date.day} ${date.month}, ${time}`}
      onPress={() => onPress(game)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.card,
        (pressed || hovered) && styles.pressed,
        past && styles.past,
      ]}
    >
      <View style={styles.dateCol} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.weekday}>{date.weekday}</Text>
        <Text style={styles.day}>{date.day}</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.headline} numberOfLines={1}>{headline}</Text>
        {showClub ? (
          <View style={styles.clubLine}>
            <MahjongTile suit={glyphForClub(game.clubId)} size="mini" />
            <Text style={styles.muted} numberOfLines={1}>{game.clubName}</Text>
          </View>
        ) : null}
        <Text style={styles.muted} numberOfLines={1}>{place}</Text>
        {description ? (
          <Text style={styles.muted} numberOfLines={1}>{description}</Text>
        ) : null}
        <View style={styles.metaRow}>
          <Text style={styles.seats}>{seatsLabel(game)}</Text>
          <View style={styles.role}>
            <View style={[styles.dot, tag.tone === 'jade' ? styles.dotJade : styles.dotMuted]} />
            <Text style={[styles.roleText, tag.tone === 'jade' ? styles.roleJade : styles.roleMuted]}>
              {tag.label}
            </Text>
          </View>
          {game.updated && !past ? <Text style={styles.updated}>Updated</Text> : null}
        </View>
      </View>

      <ChevronRightIcon size={22} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: colors.neutral[100],
    ...shadow.sm,
  },
  pressed: { backgroundColor: colors.surface },
  past: { opacity: 0.6 },
  dateCol: { width: 56, alignItems: 'center' },
  // The brief's one sanctioned 14px: the weekday caps above the numeral.
  weekday: {
    fontFamily: type.bodyBold, fontSize: 14, color: colors.accent[700],
    textTransform: 'uppercase', letterSpacing: 0.6,
  },
  day: { fontFamily: type.heading, fontSize: 34, lineHeight: 40, color: colors.text },
  body: { flex: 1, minWidth: 0, gap: 4 },
  headline: { fontFamily: type.bodyBold, fontSize: 19, color: colors.text },
  clubLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  muted: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted, flexShrink: 1 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 2 },
  seats: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.text },
  role: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotJade: { backgroundColor: colors.statusDot },
  dotMuted: { backgroundColor: colors.neutral[500] },
  roleText: { fontFamily: type.bodySemiBold, fontSize: 16 },
  roleJade: { color: colors.statusText },
  roleMuted: { color: colors.textMuted },
  updated: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.accent[700] },
});
