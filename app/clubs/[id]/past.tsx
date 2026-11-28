import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../../../components/Text';
import Button from '../../../components/Button';
import CompactHeader from '../../../components/CompactHeader';
import GameRow from '../../../components/GameRow';
import Screen from '../../../components/Screen';
import { fetchClub, type Club } from '../../../lib/clubs';
import { fetchClubGames, type MyGame } from '../../../lib/my-games';
import { goBack } from '../../../lib/navigation';
import { useSession } from '../../../lib/session';
import { colors, type } from '../../../lib/theme';

const PAST_DAYS = 365;

/**
 * A group's past games, newest first (design drift fixes §2.3): what the
 * old All / Upcoming / Past control's Past showed, now its own screen
 * behind "Past games ›" on the group's Games.
 */
export default function PastGamesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session, loading } = useSession();
  const [club, setClub] = useState<Club | null>(null);
  const [games, setGames] = useState<MyGame[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!id || !session) return;
    let cancelled = false;
    const now = new Date();
    Promise.all([
      fetchClub(id),
      fetchClubGames(id, new Date(now.getTime() - PAST_DAYS * 86_400_000), now),
    ]).then(([c, g]) => {
      if (cancelled) return;
      setClub(c);
      setFailed(g === null);
      if (g) setGames([...g].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt)));
    });
    return () => {
      cancelled = true;
    };
  }, [id, session, retry]);

  if (!loading && !session) return <Redirect href="/sign-in" />;

  return (
    <Screen
      scroll
      contentStyle={styles.body}
      header={
        <CompactHeader
          divider={false}
          onBack={() => goBack(router, `/clubs/${id}/games`)}
          backLabel="Back to the group"
          kind={null}
          titleOnly
          title="Past games"
          subtitle={club?.name ?? null}
        />
      }
    >
      {failed ? (
        <View style={styles.failed}>
          <Text style={styles.muted}>Could not load past games.</Text>
          <Button variant="secondary" big={false} onPress={() => setRetry((n) => n + 1)} accessibilityLabel="Retry">
            Retry
          </Button>
        </View>
      ) : games === null ? (
        <ActivityIndicator color={colors.accent[700]} />
      ) : games.length === 0 ? (
        <Text style={styles.muted}>No past games.</Text>
      ) : (
        games.map((g) => (
          <GameRow key={g.eventId} game={g} past onPress={() => router.push(`/clubs/${id}/events/${g.eventId}`)} />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  failed: { gap: 8, alignItems: 'flex-start' },
  muted: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted },
});
