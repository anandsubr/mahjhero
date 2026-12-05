import {
  Redirect,
  Slot,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
  useSegments,
} from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BackRow from '../../../../components/BackRow';
import Button from '../../../../components/Button';
import Screen from '../../../../components/Screen';
import { Text } from '../../../../components/Text';
import { ChevronLeftIcon } from '../../../../components/icons';
import ClubHubHeader from '../../../../components/hub/ClubHubHeader';
import { ClubHubContext, type ClubHubValue } from '../../../../components/hub/ClubHubContext';
import { HUB_SECTIONS, type HubSection } from '../../../../lib/club-hub';
import { canInvite, fetchClub, fetchMemberCount, fetchMyRoles, type Club, type ClubRole } from '../../../../lib/clubs';
import { fetchClubTheme } from '../../../../lib/club-theme';
import { fetchGroupLinkSettings } from '../../../../lib/group-link';
import { useSession } from '../../../../lib/session';
import { nightTheme } from '../../../../lib/themes';
import { colors, type } from '../../../../lib/theme';

/**
 * The header's drawn height below the safe-area inset (components/hub/
 * ClubHubHeader.tsx): 16 top padding, the name (40) and member line (4 + 22),
 * the 22 gap, and the tab row (10 + 24 icon + 4 + 22 label + 6 + 3
 * underline). The loading skeleton uses it so the section area doesn't
 * jump when the real header arrives.
 */
const HEADER_HEIGHT = 16 + 40 + 26 + 22 + 69;

type Loaded = {
  club: Club;
  role: ClubRole | null;
  memberCount: number | null;
  /**
   * The join link's token while it is on, for the header's share button
   * (pivot batch 3). Null when it is off or could not be read: the button
   * then shares the group code instead.
   */
  joinToken: string | null;
  /** The group's theme id (pivot batch 4a); null draws no header band. */
  themeId: string | null;
};
type State = { status: 'loading' } | { status: 'failed' } | ({ status: 'ready' } & Loaded);

/** The last route segment, e.g. `games` in `clubs/[id]/(hub)/games`. */
function sectionFrom(segments: string[]): HubSection {
  const last = segments[segments.length - 1];
  return HUB_SECTIONS.find((s) => s.key === last)?.key ?? 'games';
}

export default function ClubHubLayout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const segments = useSegments() as string[];
  const active = sectionFrom(segments);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const [state, setState] = useState<State>({ status: 'loading' });
  // Guards a stale load (the id changed, or the layout unmounted) from
  // overwriting a newer one.
  const loadSeq = useRef(0);

  /**
   * `background` is a reload of an already-ready hub (pull to refresh,
   * after a settings change): a failure there keeps what is on screen
   * rather than replacing the whole hub with the error screen. Only the
   * initial load (and Retry) can show the failure screen.
   */
  const fetchAll = useCallback(async (background: boolean): Promise<void> => {
    if (!id || !userId) return;
    const seq = ++loadSeq.current;
    const [club, roles, memberCount, link, themeId] = await Promise.all([
      fetchClub(id),
      fetchMyRoles(userId),
      fetchMemberCount(id),
      fetchGroupLinkSettings(id),
      fetchClubTheme(id),
    ]);
    if (seq !== loadSeq.current) return;
    if (!club || !roles) {
      if (!background) setState({ status: 'failed' });
      return;
    }
    const role = roles.find((r) => r.club_id === id)?.role ?? null;
    const joinToken = link?.link_enabled ? link.link_token : null;
    setState({ status: 'ready', club, role, memberCount, joinToken, themeId });
  }, [id, userId]);

  const load = useCallback(() => fetchAll(false), [fetchAll]);
  const reloadClub = useCallback(() => fetchAll(true), [fetchAll]);

  useEffect(() => {
    setState({ status: 'loading' });
    void load();
    return () => {
      loadSeq.current += 1;
    };
  }, [load]);

  // Club settings is pushed over the hub, which stays mounted beneath it,
  // so a cover, colour or code changed there would otherwise not show when
  // the organizer comes back. A refocus reloads in the background -- but
  // only once the hub is ready: while the initial load (or Retry) is in
  // flight, a background reload would supersede it, and a failure there
  // would leave the skeleton up with no Retry. The callback is stable (it
  // reads the latest state and reload through refs), so it runs on real
  // focus changes only, not whenever `reloadClub` changes identity as the
  // user id arrives on a cold open.
  const statusRef = useRef(state.status);
  statusRef.current = state.status;
  const reloadRef = useRef(reloadClub);
  reloadRef.current = reloadClub;
  useFocusEffect(
    useCallback(() => {
      if (statusRef.current !== 'ready') return;
      void reloadRef.current();
    }, []),
  );

  const context = useMemo<ClubHubValue | null>(
    () =>
      state.status === 'ready'
        ? { club: state.club, role: state.role, reloadClub }
        : null,
    [state, reloadClub],
  );

  if (!loading && !session) return <Redirect href="/sign-in" />;

  if (state.status === 'failed') {
    return (
      <Screen center contentStyle={styles.failed}>
        <BackRow label="Home" accessibilityLabel="Back to home" onPress={() => router.replace('/home')} />
        <Text style={styles.failedText}>Could not load this group.</Text>
        <Button
          variant="secondary"
          big={false}
          accessibilityLabel="Retry"
          onPress={() => {
            setState({ status: 'loading' });
            void load();
          }}
        >
          Retry
        </Button>
      </Screen>
    );
  }

  if (loading || state.status === 'loading' || !context) {
    return (
      <View style={styles.fill}>
        <View
          testID="club-hub-header-skeleton"
          style={[
            styles.skeleton,
            { height: insets.top + HEADER_HEIGHT, paddingTop: insets.top + 16 },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to home"
            onPress={() => router.replace('/home')}
            style={styles.skeletonBack}
          >
            <ChevronLeftIcon size={24} color={colors.text} />
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <ClubHubContext.Provider value={context}>
      <View style={styles.fill}>
        <ClubHubHeader
          club={context.club}
          memberCount={state.status === 'ready' ? state.memberCount : null}
          joinToken={state.status === 'ready' ? state.joinToken : null}
          theme={state.status === 'ready' && state.themeId ? nightTheme(state.themeId) : null}
          canManage={context.role ? canInvite(context.role) : false}
          active={active}
          onBack={() => router.replace('/home')}
          onSettings={() => router.push(`/clubs/${id}/settings`)}
          onSelect={(s) => router.replace(`/clubs/${id}/${s}`)}
        />
        <Slot />
      </View>
    </ClubHubContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  // The header sits on bg now (design drift fixes §2.3), so its skeleton does too.
  skeleton: { backgroundColor: colors.bg, paddingHorizontal: 8 },
  // Same 44pt back target, in the same spot, as ClubHubHeader's.
  skeletonBack: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  failed: { padding: 16, gap: 16, alignItems: 'flex-start' },
  failedText: { fontFamily: type.bodyRegular, fontSize: type.size.body, color: colors.text },
});
