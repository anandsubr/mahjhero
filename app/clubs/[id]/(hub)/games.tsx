import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../components/Text';
import Button from '../../../../components/Button';
import GameRow from '../../../../components/GameRow';
import TileFan from '../../../../components/TileFan';
import HubSection from '../../../../components/hub/HubSection';
import SeasonRecapCard from '../../../../components/hub/SeasonRecapCard';
import { useClubHub } from '../../../../components/hub/ClubHubContext';
import { ChevronRightIcon } from '../../../../components/icons';
import { fetchClubGames, type MyGame } from '../../../../lib/my-games';
import { fetchSeasonRecap, type SeasonRecap } from '../../../../lib/season-recap';
import { colors, type } from '../../../../lib/theme';

const DAY_MS = 86_400_000;
const UPCOMING_DAYS = 120;
const PAST_DAYS = 180;

/**
 * A group's Games (design drift fixes §2.3, docs/design/drift-fixes/
 * club.png and club-empty.png): "Upcoming" with the same game cards as
 * Home (no group line -- we're inside the group), then "Past games ›",
 * which opens its own list. Empty: the three-tile fan, "No games yet".
 * The host's footer is one "+ Host a game" button; Add to calendar lives
 * on each game's screen now.
 */
export default function GamesSection() {
  const { club, role } = useClubHub();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isHost = role === 'host';

  const [games, setGames] = useState<MyGame[] | null>(null);
  const [hasPast, setHasPast] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seasonRecap, setSeasonRecap] = useState<SeasonRecap | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The season recap loads after the games, never blocking them. Null clears
  // the card; a read error keeps one that is already showing.
  const recapSeq = useRef(0);
  const loadSeasonRecap = useCallback(async () => {
    const seq = ++recapSeq.current;
    const result = await fetchSeasonRecap(club.id);
    if (seq !== recapSeq.current || !mounted.current) return;
    if (result !== 'error') setSeasonRecap(result);
  }, [club.id]);
  // A different group: drop the old group's card at once and make any read
  // still in flight for it stale, so it can never show here.
  useEffect(() => {
    recapSeq.current += 1;
    setSeasonRecap(null);
  }, [club.id]);

  // Only the newest read may write state (a refocus and a pull-to-refresh
  // can overlap).
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const now = new Date();
    const [upcoming, past] = await Promise.all([
      fetchClubGames(club.id, now, new Date(now.getTime() + UPCOMING_DAYS * DAY_MS)),
      fetchClubGames(club.id, new Date(now.getTime() - PAST_DAYS * DAY_MS), now),
    ]);
    if (seq !== loadSeq.current || !mounted.current) return;
    void loadSeasonRecap();
    setFailed(upcoming === null);
    if (past) setHasPast(past.length > 0);
    if (upcoming === null) return; // keep whatever is on screen
    setGames([...upcoming].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)));
  }, [club.id, loadSeasonRecap]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const footer = isHost ? (
    <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
      <Button block onPress={() => router.push(`/clubs/${club.id}/events/new`)} accessibilityLabel="Host a game">
        + Host a game
      </Button>
    </View>
  ) : undefined;

  const pastLink = hasPast ? (
    <Pressable
      onPress={() => router.push(`/clubs/${club.id}/past`)}
      accessibilityRole="link"
      accessibilityLabel="Past games"
      style={styles.pastLink}
    >
      <Text style={styles.pastText}>Past games</Text>
      <ChevronRightIcon size={20} color={colors.accent[700]} />
    </Pressable>
  ) : null;

  return (
    <HubSection footer={footer} onRefresh={load}>
      {seasonRecap ? (
        <View style={styles.recap}>
          <SeasonRecapCard recap={seasonRecap} />
        </View>
      ) : null}

      {failed ? (
        <View accessibilityRole="alert" style={styles.failed}>
          <Text style={styles.muted}>Could not load games.</Text>
          <Button variant="secondary" big={false} accessibilityLabel="Retry" onPress={() => void load()}>
            Retry
          </Button>
        </View>
      ) : null}

      {games === null ? (
        failed ? null : <ActivityIndicator style={styles.loading} color={colors.accent[700]} />
      ) : games.length === 0 ? (
        failed ? null : (
          <View style={styles.empty} testID="club-games-empty">
            <TileFan />
            <Text style={styles.emptyTitle} accessibilityRole="header">
              No games yet
            </Text>
            <Text style={styles.emptyBody}>Pick a night and invite your table.</Text>
            {pastLink}
          </View>
        )
      ) : (
        <View style={styles.list}>
          <Text style={styles.heading} accessibilityRole="header">
            Upcoming
          </Text>
          {games.map((g) => (
            <GameRow
              key={g.eventId}
              game={g}
              onPress={() => router.push(`/clubs/${club.id}/events/${g.eventId}`)}
            />
          ))}
          {pastLink}
        </View>
      )}
    </HubSection>
  );
}

const styles = StyleSheet.create({
  recap: { paddingTop: 8 },
  list: { gap: 12, paddingTop: 8 },
  heading: { fontFamily: type.heading, fontSize: 28, lineHeight: 34, color: colors.text, paddingHorizontal: 4 },
  pastLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 4, marginTop: 4 },
  pastText: { fontFamily: type.bodySemiBold, fontSize: 18, color: colors.accent[700] },
  failed: { gap: 8, alignItems: 'flex-start', paddingVertical: 8 },
  muted: { fontFamily: type.bodyRegular, fontSize: 16, color: colors.textMuted },
  loading: { marginTop: 24 },
  empty: { alignItems: 'center', gap: 12, paddingTop: 48 },
  emptyTitle: { fontFamily: type.heading, fontSize: 28, lineHeight: 34, color: colors.text, marginTop: 12 },
  emptyBody: { fontFamily: type.bodyRegular, fontSize: 18, color: colors.textMuted, textAlign: 'center' },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    backgroundColor: colors.bg,
  },
});
