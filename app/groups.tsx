import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import Button from '../components/Button';
import BottomBar from '../components/BottomBar';
import ErrorBanner from '../components/ErrorBanner';
import Screen from '../components/Screen';
import Skeleton from '../components/Skeleton';
import ClubCard from '../components/home/ClubCard';
import HomeGuides from '../components/home/HomeGuides';
import HomeHeader from '../components/home/HomeHeader';
import JoinClubCard from '../components/home/JoinClubCard';
import StartChoices from '../components/home/StartChoices';
import { fetchMyClubs, fetchMyRoles, type Club, type ClubRole } from '../lib/clubs';
import { GENERIC_ERROR } from '../lib/constants';
import {
  fetchHostChecklistCounts,
  hostChecklistKey,
  type HostChecklistCounts,
} from '../lib/guides';
import { fetchClubsNextGame } from '../lib/my-games';
import { fetchProfile } from '../lib/profile';
import { useSession } from '../lib/session';
import { colors, type } from '../lib/theme';
import { useGuides } from '../lib/use-guides';
import { useNotificationsUnread } from '../lib/use-notifications-unread';
import { useUnreadCounts } from '../lib/use-unread';

type Roles = { club_id: string; role: ClubRole }[];

/**
 * The Groups tab of the bottom bar (design drift fixes §2.1): your groups,
 * a Join a group card, the host's getting-started checklist and Start a
 * group. Someone with no groups gets "What brings you here?". Was the
 * Groups half of Home's old Games / Groups switch.
 */
export default function GroupsScreen() {
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const email = session?.user.email;
  const router = useRouter();
  const guides = useGuides();
  const { byClub: unreadByClub, personal: personalUnread } = useUnreadCounts();
  const alertsUnread = useNotificationsUnread();

  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [roles, setRoles] = useState<Roles | null>(null);
  const [nextGames, setNextGames] = useState<Record<string, string>>({});
  const [initial, setInitial] = useState('');
  const [checklist, setChecklist] = useState<Record<string, HostChecklistCounts | null>>({});

  const load = useCallback(async () => {
    if (!userId) return;
    const [list, myRoles, next] = await Promise.all([
      fetchMyClubs(),
      fetchMyRoles(userId),
      fetchClubsNextGame(),
    ]);
    setFailed(list === null);
    setClubs((prev) => list ?? prev ?? []);
    if (myRoles) setRoles(myRoles);
    if (next) setNextGames(next);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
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

  // Host checklist counts. Keyed on a sorted string: `roles` and `guides`
  // produce fresh arrays every render.
  const hostedIds = (roles ?? [])
    .filter((r) => r.role === 'host')
    .map((r) => r.club_id)
    .filter((id) => guides.isVisible(hostChecklistKey(id)));
  const hostedKey = [...hostedIds].sort().join(',');
  useEffect(() => {
    if (hostedKey === '') return;
    let cancelled = false;
    const ids = hostedKey.split(',');
    Promise.all(ids.map(async (id) => [id, await fetchHostChecklistCounts(id)] as const)).then(
      (entries) => {
        if (!cancelled) setChecklist(Object.fromEntries(entries));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hostedKey]);

  if (loading) {
    return (
      <Screen center>
        <ActivityIndicator color={colors.accent[700]} />
      </Screen>
    );
  }
  if (!session) return <Redirect href="/sign-in" />;

  const roleFor = (clubId: string): ClubRole =>
    roles?.find((r) => r.club_id === clubId)?.role ?? 'member';

  return (
    <Screen
      scroll
      contentStyle={styles.container}
      onRefresh={load}
      footer={
        <BottomBar
          active="groups"
          onGames={() => router.replace('/home')}
          onGroups={() => {}}
          onHost={() => router.push('/nights/new')}
        />
      }
    >
      <HomeHeader
        initial={initial || (email ?? '').charAt(0).toUpperCase()}
        unread={alertsUnread > 0}
        messagesUnread={personalUnread > 0}
        onMessages={() => router.push('/messages')}
        onAlerts={() => router.push('/alerts')}
        onProfile={() => router.push('/profile')}
      />

      {clubs === null ? (
        <>
          <Skeleton />
          <Skeleton delay={150} />
        </>
      ) : clubs.length === 0 && !failed ? (
        <StartChoices />
      ) : (
        <View style={styles.section}>
          <Text style={styles.title} accessibilityRole="header">
            Your groups
          </Text>
          <HomeGuides clubs={clubs} roles={roles} checklist={checklist} guides={guides} router={router} />
          {failed ? <ErrorBanner message={GENERIC_ERROR} /> : null}
          {clubs.map((club) => (
            <ClubCard
              key={club.id}
              club={club}
              role={roleFor(club.id)}
              nextStartsAt={nextGames[club.id] ?? null}
              unread={unreadByClub[club.id] ?? 0}
              onPress={() => router.push(`/clubs/${club.id}/games`)}
            />
          ))}
          <JoinClubCard onJoined={(clubId) => router.push(`/clubs/${clubId}/games`)} />
          <Button variant="secondary" onPress={() => router.push('/clubs/new')} accessibilityLabel="Start a group">
            Start a group
          </Button>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: 20, paddingHorizontal: 16, paddingBottom: 32 },
  section: { gap: 12 },
  title: { fontFamily: type.heading, fontSize: 28, lineHeight: 34, color: colors.text, paddingHorizontal: 4 },
});
