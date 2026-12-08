import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import Card from '../components/Card';
import CompactHeader from '../components/CompactHeader';
import ErrorBanner from '../components/ErrorBanner';
import ThreadAvatar from '../components/ThreadAvatar';
import Screen from '../components/Screen';
import { GENERIC_ERROR } from '../lib/constants';
import { goBack } from '../lib/navigation';
import {
  describeNotification,
  fetchMyNotifications,
  markNotificationsRead,
  type NotificationRow,
} from '../lib/notifications';
import { useSession } from '../lib/session';
import { colors, radius, space, type } from '../lib/theme';
import { notifyNotificationsRead } from '../lib/use-notifications-unread';

/**
 * A notification's own "when" is about the moment it reached this device,
 * not a game's schedule -- so unlike every other date in this app
 * (lib/events.ts's `formatEventWhen`, deliberately rendered in the CLUB's
 * timezone), this one is rendered with no `timeZone` override at all, which
 * makes `Intl.DateTimeFormat` read it in whatever zone the device itself is
 * set to. A reviewer skimming for the "renders a date in the wrong
 * timezone" bug class this app otherwise guards hard against should read
 * this as the deliberate exception, not a lapse.
 */
function formatReceivedAt(createdAt: string): string {
  const when = new Date(createdAt);
  // Same RangeError guard, and same fallback string, as lib/events.ts's
  // formatEventWhen: an empty string still leaves blank vertical space under
  // the margin above, which reads as a rendering glitch rather than an
  // honest "we don't know".
  if (Number.isNaN(when.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(when);
}

/**
 * The Alerts tab's own feed, reading `notification_outbox` from the client
 * for the first time -- see
 * docs/superpowers/specs/2026-09-02-alerts-feed-design.md. Reached from
 * Home's bell, so its header's back returns there.
 */
export default function AlertsScreen() {
  const { session, loading } = useSession();
  const router = useRouter();

  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const next = await fetchMyNotifications();
    setRows(next);
    // `null` is "we could not ask" and `[]` is "you have no notifications".
    // Showing the empty state for a failed read would tell the member
    // something false about themselves.
    setError(next === null ? GENERIC_ERROR : null);
    setReady(true);
    // A successful read is itself the moment the member has "seen" this
    // batch -- fire-and-forget, off the render path: a failed read-mark just
    // means the badge doesn't clear this time, which isn't worth an error
    // banner of its own, and isn't worth making the member wait for either.
    // Home's own badge (useNotificationsUnread, on its Alerts button) may
    // still be mounted underneath this screen, so its child effect fires --
    // and fetches the stale, pre-read count -- before this mark-read call
    // even resolves; no real focus event follows, since the member never
    // left the screen. On success, notifyNotificationsRead() tells every
    // mounted badge instance to refetch so it clears without requiring a
    // refocus.
    if (next !== null) {
      void markNotificationsRead().then(({ error: markError }) => {
        if (!markError) notifyNotificationsRead();
      });
    }
  }, []);

  /*
   * Refetch on focus rather than only on mount, the same reasoning as
   * app/messages/index.tsx: coming back to this tab has to be enough to see
   * something new.
   *
   * Keyed on the viewer's id, not the `session` OBJECT -- lib/session.tsx
   * hands out a fresh `Session` on every onAuthStateChange (TOKEN_REFRESHED
   * included, hourly, and on web tab focus), and none of that changes who is
   * asking. `load` is already stable.
   */
  useFocusEffect(
    useCallback(() => {
      if (!session?.user.id) return;
      void load();
    }, [session?.user.id, load]),
  );

  const header = (
    <CompactHeader
      divider={false}
      onBack={() => goBack(router, '/home')}
      backLabel="Back to Home"
      kind={null}
      titleOnly
      title="Alerts"
    />
  );

  if (loading) {
    return (
      <Screen header={header} contentStyle={[styles.container, styles.fill]}>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accentColor} />
        </View>
      </Screen>
    );
  }
  if (!session) return <Redirect href="/sign-in" />;

  return (
    <Screen header={header} scroll contentStyle={styles.container}>
      {error ? <ErrorBanner message={error} /> : null}

      {!ready ? (
        <ActivityIndicator color={colors.accentColor} />
      ) : rows !== null && rows.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            No notifications yet. We will let you know when something needs your
            attention.
          </Text>
        </View>
      ) : (
        (rows ?? []).map((row) => <NotificationCard key={row.id} row={row} />)
      )}
    </Screen>
  );
}

/**
 * One row of the feed -- the row itself is the one press target, matching
 * app/clubs/index.tsx's `GameRow` pattern.
 */
function NotificationCard({ row }: { row: NotificationRow }) {
  const router = useRouter();
  const { headline, detail, href } = describeSafely(row);

  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${headline}. ${detail}`}
        style={styles.row}
        onPress={() => router.push(href)}
      >
        {/* The group's own tile, as its other screens show it: a filled
            terracotta initials circle on every row broke the one-terracotta
            rule (docs/design/RULES.md §2). */}
        <ThreadAvatar kind="club" name={row.club_name} size={40} asTile clubId={row.club_id} tileSize="section" />
        <View style={styles.rowBody}>
          <Text style={styles.headline}>{headline}</Text>
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
          <Text style={styles.timestamp}>{formatReceivedAt(row.created_at)}</Text>
        </View>
      </Pressable>
    </Card>
  );
}

/** One bad row must not take the whole feed down (installed builds can't be
 *  patched over the air), so a describe failure falls back to a generic card. */
function describeSafely(row: NotificationRow) {
  try {
    return describeNotification(row);
  } catch (cause) {
    console.error('describeNotification failed', row.kind, cause);
    return { headline: 'Update', detail: row.club_name ?? '', href: '/alerts' };
  }
}

const styles = StyleSheet.create({
  // The header sits outside this padding (Screen's `header` slot); the top
  // padding is the same gap that used to separate it from the content.
  container: {
    paddingTop: space[3],
    paddingHorizontal: space[6],
    paddingBottom: space[6],
    gap: space[3],
  },
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyCard: {
    padding: space[4],
    borderRadius: radius.card,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.neutral[400],
  },
  emptyText: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 24,
    color: colors.textMuted,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  rowBody: { flex: 1, minWidth: 0 },
  headline: {
    fontFamily: type.bodyBold,
    fontSize: type.size.body,
    color: colors.text,
  },
  detail: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    lineHeight: 22,
    color: colors.textMuted,
    marginTop: 1,
  },
  timestamp: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.helper,
    color: colors.textMuted,
    marginTop: space[1],
  },
});
