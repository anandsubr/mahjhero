import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import Button from '../components/Button';
import Card from '../components/Card';
import BottomBar from '../components/BottomBar';
import Screen from '../components/Screen';
import Skeleton from '../components/Skeleton';
import TileFan from '../components/TileFan';
import HomeHeader from '../components/home/HomeHeader';
import MyGamesList from '../components/home/MyGamesList';
import NeedsYouStack from '../components/home/NeedsYouStack';
import StartChoices from '../components/home/StartChoices';
import { CalendarIcon } from '../components/icons';
import {
  fetchMyMahjNights,
  inKeepPlayingWindow,
  nightAsGame,
  type MyNight,
} from '../lib/mahj-nights';
import { fetchMyClubs, type Club } from '../lib/clubs';
import { gameDateKey, localDateKey, mergeNights } from '../lib/home';
import { fetchMyGames, type MyGame } from '../lib/my-games';
import { fetchProfile } from '../lib/profile';
import { useSession } from '../lib/session';
import { colors, type } from '../lib/theme';
import { useNeedsYou } from '../lib/use-needs-you';
import { useNotificationsUnread } from '../lib/use-notifications-unread';
import { useUnreadCounts } from '../lib/use-unread';

const LIST_WINDOW_DAYS = 120;

/**
 * Home: the Games tab (design drift fixes §2.2, docs/design/drift-fixes/
 * home.png). The header, anything that needs you, then your upcoming games
 * as cards under This week / Next week / Later, with one Calendar button.
 * Mahj Nights are rows like any game. No segmented controls, filters or
 * counts; Groups is the other tab of the bottom bar (app/groups.tsx).
 *
 * Someone with no games and no groups yet gets "What brings you here?"
 * (components/home/StartChoices.tsx) instead of the empty state.
 */
export default function HomeScreen() {
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const email = session?.user.email;
  const router = useRouter();
  const { personal: personalUnread } = useUnreadCounts();
  const alertsUnread = useNotificationsUnread();

  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [nights, setNights] = useState<MyNight[]>([]);
  const [initial, setInitial] = useState('');
  const [upcoming, setUpcoming] = useState<MyGame[] | null>(null);
  const [feedFailed, setFeedFailed] = useState(false);
  const todayKey = localDateKey(new Date());

  // Only the newest feed read may write state: a focus reload and a Retry
  // can overlap, and an older one resolving last would otherwise put a stale
  // snapshot back on screen.
  const feedSeq = useRef(0);
  const loadFeed = useCallback(async () => {
    const seq = ++feedSeq.current;
    const now = new Date();
    const [result, myNights, myClubs] = await Promise.all([
      fetchMyGames(now, new Date(now.getTime() + LIST_WINDOW_DAYS * 86_400_000)),
      fetchMyMahjNights(),
      fetchMyClubs(),
    ]);
    if (seq !== feedSeq.current) return;
    setFeedFailed(result === null);
    // A failed read keeps whatever is on screen.
    setUpcoming((prev) => result ?? prev ?? []);
    if (myNights) setNights(myNights);
    setClubs((prev) => myClubs ?? prev ?? []);
  }, []);

  const needs = useNeedsYou(userId, clubs, () => void loadFeed());
  const reloadNeeds = useRef(needs.reload);
  reloadNeeds.current = needs.reload;
  const focusedOnce = useRef(false);

  // Refetch whenever Home regains focus (back from a game after booking).
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      void loadFeed();
      if (focusedOnce.current) void reloadNeeds.current();
      focusedOnce.current = true;
    }, [userId, loadFeed]),
  );

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchProfile(userId).then((p) => {
      if (cancelled) return;
      const name = p?.display_name?.trim() || email || '?';
      setInitial(name.charAt(0).toUpperCase());
    });
    return () => {
      cancelled = true;
    };
  }, [userId, email]);

  // Upcoming = from today on. Mahj Nights join here (pivot batch 2b), one row
  // each, tagged with the viewer's part.
  // Only nights still to come are games; a host's finished night can come
  // back from my_mahj_nights for its Keep playing? window (batch 3).
  const games = useMemo(() => {
    if (upcoming === null) return null;
    const now = Date.now();
    const ahead = nights.filter((n) => new Date(n.endsAt).getTime() > now);
    return mergeNights(upcoming, ahead, nightAsGame).filter(
      (g) => gameDateKey(g.startsAt, g.timezone) >= todayKey,
    );
  }, [upcoming, nights, todayKey]);

  // Keep playing? (batch 3): nights I hosted, from 8am the morning after
  // for 14 days. Converted nights are groups and don't come back here.
  const keepPlaying = useMemo(
    () =>
      nights.filter((n) => n.isHost && !n.cancelled && inKeepPlayingWindow(n.endsAt, n.timezone)),
    [nights],
  );

  const openGame = (g: MyGame) =>
    router.push(g.linkToken ? `/e/${g.linkToken}` : `/clubs/${g.clubId}/events/${g.eventId}`);

  if (loading) {
    return (
      <Screen center>
        <ActivityIndicator color={colors.accent[700]} />
      </Screen>
    );
  }
  if (!session) return <Redirect href="/sign-in" />;

  const footer = (
    <BottomBar
      active="games"
      onGames={() => {}}
      onGroups={() => router.replace('/groups')}
      onHost={() => router.push('/nights/new')}
    />
  );

  const header = (
    <HomeHeader
      initial={initial || (email ?? '').charAt(0).toUpperCase()}
      unread={alertsUnread > 0}
      messagesUnread={personalUnread > 0}
      onMessages={() => router.push('/messages')}
      onAlerts={() => router.push('/alerts')}
      onProfile={() => router.push('/profile')}
    />
  );

  const calendarButton = (
    <Pressable
      onPress={() => router.push('/calendar')}
      accessibilityRole="button"
      accessibilityLabel="Calendar"
      style={({ pressed }) => [styles.calendar, pressed && styles.calendarPressed]}
    >
      <CalendarIcon size={20} color={colors.text} />
      <Text style={styles.calendarText}>Calendar</Text>
    </Pressable>
  );

  let body;
  if (games === null) {
    body = (
      <>
        <Skeleton />
        <Skeleton delay={150} />
      </>
    );
  } else if (feedFailed && games.length === 0) {
    body = (
      <View style={styles.errorBlock}>
        <Text style={styles.muted}>Could not load your games.</Text>
        <Button variant="secondary" big={false} onPress={() => void loadFeed()} accessibilityLabel="Retry">
          Retry
        </Button>
      </View>
    );
  } else if (games.length > 0) {
    body = <MyGamesList games={games} todayKey={todayKey} onOpen={openGame} action={calendarButton} />;
  } else if (clubs !== null && clubs.length === 0) {
    body = <StartChoices />;
  } else {
    body = (
      <View style={styles.empty} testID="games-empty">
        <TileFan />
        <Text style={styles.emptyTitle} accessibilityRole="header">
          No games yet
        </Text>
        <Text style={styles.emptyBody}>Host a game, or join one from your groups.</Text>
      </View>
    );
  }

  return (
    <Screen
      scroll
      contentStyle={styles.container}
      footer={footer}
      onRefresh={async () => {
        await Promise.all([loadFeed(), reloadNeeds.current()]);
      }}
    >
      {header}
      <NeedsYouStack needs={needs} />
      {keepPlaying.map((n) => (
        <Card key={n.clubId} style={styles.keepPlaying}>
          <View testID="keep-playing-home" style={styles.keepPlayingText}>
            <Text style={styles.keepPlayingTitle}>Keep playing?</Text>
            <Text style={styles.muted}>
              {`Turn ${n.title} into a group, so you can plan the next game with the same people.`}
            </Text>
          </View>
          <Button
            variant="secondary"
            big={false}
            onPress={() => router.push(`/e/${n.linkToken}`)}
            accessibilityLabel={`Keep playing: ${n.title}`}
          >
            Make it a group
          </Button>
        </Card>
      ))}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Screen caps and centres the content column; this adds the 16pt side
  // margins and the section rhythm.
  container: { gap: 20, paddingHorizontal: 16, paddingBottom: 32 },
  calendar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  calendarPressed: { backgroundColor: colors.neutral[300] },
  calendarText: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.text },
  errorBlock: { gap: 8, alignItems: 'flex-start' },
  keepPlaying: { padding: 16, gap: 10, alignItems: 'flex-start' },
  keepPlayingText: { gap: 4 },
  keepPlayingTitle: { fontFamily: type.bodyBold, fontSize: 19, color: colors.text },
  muted: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48 },
  emptyTitle: { fontFamily: type.heading, fontSize: 28, lineHeight: 34, color: colors.text, marginTop: 12 },
  emptyBody: { fontFamily: type.bodyRegular, fontSize: 18, color: colors.textMuted, textAlign: 'center' },
});
