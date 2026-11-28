import Head from 'expo-router/head';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import Button from '../../components/Button';
import CompactHeader from '../../components/CompactHeader';
import ErrorBanner from '../../components/ErrorBanner';
import Screen from '../../components/Screen';
import EventHeader from '../../components/night/EventHeader';
import { StatusLabel } from '../../components/Tag';
import {
  fetchGroupLinkPreview,
  joinGroupByLink,
  type GroupLinkPreview,
} from '../../lib/group-link';
import { useSession } from '../../lib/session';
import { colors, type } from '../../lib/theme';

/**
 * A group's join link (pivot batch 3): /j/<token>, opened from a text. Shows
 * who the group is (through the group-link edge function, no account
 * needed), then:
 *
 * - signed out: Sign in, which comes back here (`/sign-in?next=/j/…`);
 * - signed in: Join group. The host may have asked to approve new people,
 *   in which case joining sends a request and this page says so.
 *
 * Someone already in the group goes straight to it when they tap Join.
 */
export default function GroupJoinScreen() {
  const params = useLocalSearchParams<{ token: string }>();
  const token = String(params.token ?? '');
  const router = useRouter();
  const { session, loading: sessionLoading } = useSession();
  const [group, setGroup] = useState<GroupLinkPreview | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'not_found' | 'failed'>('loading');
  const [joining, setJoining] = useState(false);
  const [requested, setRequested] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  // A second tap can land before React re-renders with `joining`.
  const joiningRef = useRef(false);

  const load = useCallback(async () => {
    const { group: next, error } = await fetchGroupLinkPreview(token);
    if (error || !next) {
      setState(error ?? 'not_found');
      return;
    }
    setGroup(next);
    setState('ready');
  }, [token]);

  useEffect(() => {
    if (!token) {
      setState('not_found');
      return;
    }
    void load();
  }, [token, load]);

  const signInHere = () => router.push(`/sign-in?next=${encodeURIComponent(`/j/${token}`)}`);
  const header = session ? (
    <CompactHeader
      divider={false}
      onBack={() => router.replace('/home')}
      backLabel="Back to Home"
      kind={null}
      titleOnly
      title="Join a group"
    />
  ) : (
    <EventHeader
      signedIn={false}
      onHome={() => router.replace('/home')}
      onWelcome={() => router.push('/welcome')}
      onSignIn={signInHere}
    />
  );

  async function onJoin() {
    if (joiningRef.current) return;
    joiningRef.current = true;
    setJoining(true);
    setJoinError(null);
    const result = await joinGroupByLink(token);
    joiningRef.current = false;
    setJoining(false);
    if (result.status === 'active') {
      router.replace(`/clubs/${result.clubId}`);
      return;
    }
    if (result.status === 'pending') {
      setRequested(true);
      return;
    }
    if (result.error === 'not_found') {
      setState('not_found');
      return;
    }
    setJoinError(
      result.error === 'removed_member'
        ? "You can't join this group from this link. Ask the host if you think that's a mistake."
        : 'Could not join the group. Try again.',
    );
  }

  if (state === 'loading' || sessionLoading) {
    return (
      <Screen center header={header}>
        <NoIndex title="Join a group" />
        <ActivityIndicator color={colors.accentColor} />
      </Screen>
    );
  }

  if (state !== 'ready' || !group) {
    return (
      <Screen center header={header} contentStyle={styles.missing}>
        <NoIndex title="Join a group" />
        <Text style={styles.title}>
          {state === 'not_found' ? "This link isn't open" : 'Could not load the group'}
        </Text>
        <Text style={styles.body}>
          {state === 'not_found'
            ? 'The link may have been turned off or replaced. Ask the host for a new one.'
            : 'Check your connection and try again.'}
        </Text>
        {state === 'failed' ? (
          <Button
            big={false}
            onPress={() => {
              setState('loading');
              void load();
            }}
            accessibilityLabel="Try again"
          >
            Try again
          </Button>
        ) : null}
      </Screen>
    );
  }

  const host = group.host_first_name || 'The host';
  const members = `${group.member_count} ${group.member_count === 1 ? 'member' : 'members'}`;

  return (
    <Screen scroll header={header} contentStyle={styles.page}>
      <NoIndex title={group.name} />

      <View style={styles.headline}>
        <Text style={styles.title} accessibilityRole="header">
          {group.name}
        </Text>
        {group.host_first_name ? (
          <Text style={styles.host}>{`Hosted by ${group.host_first_name}`}</Text>
        ) : null}
      </View>

      <View style={styles.facts} testID="group-facts">
        {group.rhythm ? <Text style={styles.fact}>{group.rhythm}</Text> : null}
        {group.area ? <Text style={styles.fact}>{group.area}</Text> : null}
        <Text style={styles.fact}>{members}</Text>
      </View>

      <View style={styles.card}>
        {requested ? (
          <View style={styles.requested} testID="join-requested" accessibilityLiveRegion="polite">
            <StatusLabel tone="jade">Request sent</StatusLabel>
            <Text style={styles.body}>{`${host} will let you in.`}</Text>
          </View>
        ) : session ? (
          <>
            <Text style={styles.body}>
              {group.requires_approval
                ? `${host} approves new members. Tap Join group to send a request.`
                : "Join to see the group's games, board and photos."}
            </Text>
            <Button onPress={onJoin} loading={joining} disabled={joining} accessibilityLabel="Join group">
              Join group
            </Button>
            {joinError ? <ErrorBanner message={joinError} /> : null}
          </>
        ) : (
          <>
            <Text style={styles.body}>
              Sign in to join. New here? Sign in with your email and we'll send you a 6-digit
              code.
            </Text>
            <Button onPress={signInHere} accessibilityLabel="Sign in to join">
              Sign in to join
            </Button>
          </>
        )}
      </View>
    </Screen>
  );
}

/** Keeps the page out of search results. */
function NoIndex({ title }: { title: string }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 16 },
  // With a header, Screen stops centring vertically; this keeps the
  // message clear of it.
  missing: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: 64 },
  headline: { gap: 4, paddingHorizontal: 4 },
  title: { fontFamily: type.heading, fontSize: 32, lineHeight: 36, color: colors.text, textAlign: 'left' },
  host: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.neutral[700] },
  facts: { gap: 6, paddingHorizontal: 4 },
  fact: { fontFamily: type.bodySemiBold, fontSize: 18, lineHeight: 24, color: colors.text },
  body: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 12 },
  requested: { gap: 8 },
});
