import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import GameRow from '../GameRow';
import type { ReactNode } from 'react';
import { gameDateKey, weekBucket } from '../../lib/home';
import type { MyGame } from '../../lib/my-games';
import { colors, type } from '../../lib/theme';

const GROUPS = ['This week', 'Next week', 'Later'] as const;

/** Upcoming games grouped into Monday-start weeks (Design V3 2a, List). */
export default function MyGamesList({
  games,
  todayKey,
  onOpen,
  action,
}: {
  games: MyGame[];
  todayKey: string;
  onOpen: (game: MyGame) => void;
  /** Drawn right of the first section's heading (Home's Calendar button). */
  action?: ReactNode;
}) {
  const grouped = GROUPS.map((title) => ({
    title,
    rows: games.filter((g) => weekBucket(gameDateKey(g.startsAt, g.timezone), todayKey) === title),
  })).filter((g) => g.rows.length > 0);

  return (
    <View style={styles.list}>
      {grouped.map((group, gi) => (
        <View key={group.title} style={styles.section}>
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">{group.title}</Text>
            {gi === 0 ? action : null}
          </View>
          {group.rows.map((game) => (
            <GameRow key={game.eventId} game={game} showClub onPress={onOpen} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 24 },
  section: { gap: 12 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 4, minHeight: 48,
  },
  // Design drift fixes §2.2: section headings in DM Serif Display 28; no
  // per-section counts (§1.6).
  title: { fontFamily: type.heading, fontSize: 28, lineHeight: 34, color: colors.text },
});
