import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import Button from '../components/Button';
import CompactHeader from '../components/CompactHeader';
import Screen from '../components/Screen';
import MyGamesCalendar from '../components/home/MyGamesCalendar';
import { localDateKey, mergeNights } from '../lib/home';
import { fetchMyMahjNights, nightAsGame, type MyNight } from '../lib/mahj-nights';
import { fetchMyGames, type MyGame } from '../lib/my-games';
import { goBack } from '../lib/navigation';
import { useSession } from '../lib/session';
import { colors, type } from '../lib/theme';

/**
 * Your games by month (design drift fixes §2.2): Home's one Calendar button
 * opens this instead of toggling Home between List and Calendar. A pushed
 * screen, so no bottom bar.
 */
export default function CalendarScreen() {
  const { session, loading } = useSession();
  const router = useRouter();
  const userId = session?.user.id;
  const todayKey = localDateKey(new Date());
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), monthIndex: d.getMonth() };
  });
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [games, setGames] = useState<MyGame[]>([]);
  const [nights, setNights] = useState<MyNight[]>([]);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchMyMahjNights().then((n) => {
      if (!cancelled && n) setNights(n);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const from = new Date(month.year, month.monthIndex, 1);
    const to = new Date(month.year, month.monthIndex + 1, 1);
    fetchMyGames(from, to).then((r) => {
      if (cancelled) return;
      setFailed(r === null);
      if (r) setGames(r);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, month, retry]);

  if (loading) return <Screen center>{null}</Screen>;
  if (!session) return <Redirect href="/sign-in" />;

  function shiftMonth(delta: number) {
    const d = new Date(month.year, month.monthIndex + delta, 1);
    const next = { year: d.getFullYear(), monthIndex: d.getMonth() };
    setMonth(next);
    const prefix = `${next.year}-${String(next.monthIndex + 1).padStart(2, '0')}`;
    setSelectedKey(todayKey.startsWith(prefix) ? todayKey : localDateKey(d));
  }

  const openGame = (g: MyGame) =>
    router.push(g.linkToken ? `/e/${g.linkToken}` : `/clubs/${g.clubId}/events/${g.eventId}`);

  return (
    <Screen
      scroll
      contentStyle={styles.body}
      header={
        <CompactHeader
          divider={false}
          onBack={() => goBack(router, '/home')}
          backLabel="Back to Games"
          kind={null}
          titleOnly
          title="Calendar"
        />
      }
    >
      {failed ? (
        <View style={styles.error}>
          <Text style={styles.muted}>Could not load this month.</Text>
          <Button variant="secondary" big={false} onPress={() => setRetry((n) => n + 1)} accessibilityLabel="Retry">
            Retry
          </Button>
        </View>
      ) : null}
      <MyGamesCalendar
        year={month.year}
        monthIndex={month.monthIndex}
        todayKey={todayKey}
        games={mergeNights(games, nights, nightAsGame)}
        selectedKey={selectedKey}
        onSelect={setSelectedKey}
        onPrev={() => shiftMonth(-1)}
        onNext={() => shiftMonth(1)}
        onOpen={openGame}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 32, gap: 16 },
  error: { gap: 8, alignItems: 'flex-start' },
  muted: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted },
});
