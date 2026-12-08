import Head from 'expo-router/head';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import Button from '../../components/Button';
import Screen from '../../components/Screen';
import ThemeArt from '../../components/night/ThemeArt';
import RsvpForm from '../../components/night/RsvpForm';
import HostPanel from '../../components/night/HostPanel';
import EventHeader from '../../components/night/EventHeader';
import MadeWithFooter from '../../components/night/MadeWithFooter';
import RecapCard from '../../components/night/RecapCard';
import WarmUpCard from '../../components/WarmUpCard';
import DatePollCard from '../../components/game/DatePollCard';
import { datePollErrorMessage, loadVoteSecret, POLL_CHANGED_MESSAGE, saveVoteSecret } from '../../lib/date-poll';
import { asWarmUp } from '../../lib/puzzles';
import {
  askForRegularGame,
  claimMyRsvps,
  eventUrl,
  fetchEventPage,
  formatNightWhen,
  googleCalendarUrl,
  icsDataUrl,
  loadRsvpSecret,
  moneyLine,
  oneMoreLine,
  tableLine,
  saveRsvpSecret,
  voteDatesAsGuest,
  type EventPage,
} from '../../lib/mahj-nights';
import { nightTheme } from '../../lib/themes';
import { useSession } from '../../lib/session';
import { colors, type } from '../../lib/theme';

/**
 * A Mahj Night's event page (pivot batch 2): public by link, works in a
 * browser with no account. What it shows depends on who's looking (see
 * event_page in 20261128130000): anyone with the link, a guest who said yes,
 * or the host.
 *
 * `?r=` carries a guest's RSVP secret from their confirmation email; it is
 * kept in this browser so the guest view survives a reload. `?created=1`
 * is the host arriving straight from Host a Mahj Night.
 */
export default function EventPageScreen() {
  const params = useLocalSearchParams<{ token: string; r?: string; created?: string }>();
  const router = useRouter();
  const { session, loading: sessionLoading } = useSession();
  const [token, setToken] = useState(String(params.token ?? ''));
  const [secret, setSecret] = useState<string | null>(null);
  const [page, setPage] = useState<EventPage | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'not_found' | 'failed'>('loading');
  // A guest's date-poll vote secret, kept apart from the RSVP secret.
  const [voteSecret, setVoteSecret] = useState<string | null>(null);
  const [voteName, setVoteName] = useState('');
  const [voteBusy, setVoteBusy] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);

  const load = useCallback(
    async (useSecret: string | null, useVote: string | null = voteSecret) => {
      const { page: next, error } = await fetchEventPage(token, useSecret, useVote);
      if (error) {
        setState(error);
        return;
      }
      setPage(next);
      setState('ready');
    },
    [token, voteSecret],
  );

  useEffect(() => {
    if (sessionLoading || !token) return;
    let cancelled = false;
    (async () => {
      let s = typeof params.r === 'string' && params.r.length >= 20 ? params.r : null;
      if (s) await saveRsvpSecret(token, s);
      else s = await loadRsvpSecret(token);
      const v = await loadVoteSecret(token);
      if (session) await claimMyRsvps();
      if (cancelled) return;
      setSecret(s);
      setVoteSecret(v);
      await load(s, v);
    })();
    return () => {
      cancelled = true;
    };
    // session?.user.id: re-run on sign-in/out, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, sessionLoading, session?.user.id]);

  const signInHere = () => router.push(`/sign-in?next=${encodeURIComponent(`/e/${token}`)}`);
  const header = (
    <EventHeader
      signedIn={!!session}
      onHome={() => router.replace('/home')}
      onWelcome={() => router.push('/welcome')}
      onSignIn={signInHere}
    />
  );

  if (state === 'loading') {
    return (
      <Screen center header={header}>
        <NoIndex title="Mahj Night" />
        <ActivityIndicator color={colors.accentColor} />
      </Screen>
    );
  }

  if (state !== 'ready' || !page) {
    return (
      <Screen center header={header} contentStyle={styles.missing}>
        <NoIndex title="Mahj Night" />
        <Text style={styles.title}>
          {state === 'not_found' ? "This invite isn't open" : 'Could not load the invite'}
        </Text>
        <Text style={styles.body}>
          {state === 'not_found'
            ? 'The link may have been turned off or replaced. Ask your host for a new one.'
            : 'Check your connection and try again.'}
        </Text>
        {state === 'failed' ? (
          <Button big={false} onPress={() => { setState('loading'); load(secret); }} accessibilityLabel="Try again">
            Try again
          </Button>
        ) : null}
      </Screen>
    );
  }

  const theme = nightTheme(page.theme_id);
  const cancelled = page.status === 'cancelled';
  const isHost = page.tier === 'host';
  const isGuest = page.tier === 'guest';
  const signedIn = !!session;
  const openGame = () =>
    page.club_id && page.event_id && router.push(`/clubs/${page.club_id}/events/${page.event_id}`);

  // The date poll (batch 4b-2): guests vote here; the host chooses on the
  // game screen. Name asked only of someone we can't already name.
  const pollOpen = !!page.date_poll && !cancelled && !page.night_over;
  // A signed-in non-member is a guest to the server (tier 'public'), so
  // they are asked for a name; going-RSVPs have my_rsvp and members tier 'guest'.
  const needsVoteName = !voteSecret && !page.my_rsvp && page.tier !== 'guest';
  async function onVote(currentWorks: boolean, optionIds: string[]) {
    if (voteBusy) return;
    const name = needsVoteName ? voteName.trim() : (page!.my_rsvp?.name ?? voteName).trim();
    if (needsVoteName && !name) return;
    setVoteBusy(true);
    setVoteError(null);
    const result = await voteDatesAsGuest({ token, currentWorks, optionIds, name, secret: voteSecret });
    setVoteBusy(false);
    if ('error' in result) {
      setVoteError(result.error);
      // A saved secret the server no longer knows (e.g. everything was
      // unticked earlier) counts as a new voter: forget it and ask for a name.
      if (result.error === 'Add your name.' && voteSecret) {
        await saveVoteSecret(token, '');
        setVoteSecret(null);
      }
      if (
        result.error === datePollErrorMessage('poll_closed') ||
        result.error === POLL_CHANGED_MESSAGE
      ) {
        await load(secret, voteSecret);
      }
      return;
    }
    let nextVote = voteSecret;
    if (result.secret) {
      await saveVoteSecret(token, result.secret);
      setVoteSecret(result.secret);
      nextVote = result.secret;
    }
    await load(secret, nextVote);
  }

  return (
    <Screen scroll header={header} contentStyle={styles.body_}>
      <NoIndex title={page.title} />
      <ThemeArt theme={theme} height={180} />

      <View style={styles.headline}>
        <Text style={styles.title} accessibilityRole="header">
          {page.title}
        </Text>
        {page.host_first_name ? (
          <Text style={styles.host}>{`Hosted by ${page.host_first_name}`}</Text>
        ) : null}
      </View>

      {cancelled ? (
        <View style={styles.cancelled}>
          <Text style={styles.cancelledText}>This night was cancelled.</Text>
        </View>
      ) : null}

      <View style={styles.facts} testID="night-facts">
        <Fact label="When" value={formatNightWhen(page.starts_at, page.timezone)} />
        {page.address ? (
          <Fact label="Where" value={page.address} />
        ) : page.area ? (
          <Fact label="Where" value={page.area} />
        ) : null}
        <Fact
          label={`Tables · ${page.going_count} going`}
          value={
            page.table_counts?.length
              ? tableLine(page.table_counts, page.table_capacities)
              : `${page.tables} ${page.tables === 1 ? 'table' : 'tables'} of four`
          }
        />
        {!cancelled && page.table_counts?.length && oneMoreLine(page.table_counts, page.table_capacities) ? (
          <Text style={styles.oneMore}>{oneMoreLine(page.table_counts, page.table_capacities)}</Text>
        ) : null}
        <Fact label="Money" value={moneyLine(page.money_norm ?? 'none', page.money_note ?? '')} />
        {/* A plain dot + label, not a chip (docs/design/RULES.md §4). */}
        {page.beginners_welcome ? (
          <View style={styles.status} testID="beginners-welcome">
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>Beginners welcome</Text>
          </View>
        ) : null}
      </View>

      {/* The recap, for people who were there; Keep playing? / Want a
          regular game? sit right under it (batch 3). */}
      {!cancelled && page.night_over && (isHost || page.my_rsvp?.status === 'going') ? (
        <RecapCard
          token={page.link_token ?? token}
          secret={isHost ? null : secret}
          signedIn={signedIn}
          title={page.title}
        />
      ) : null}

      {isHost ? (
        <HostPanel
          page={page}
          token={page.link_token ?? token}
          created={params.created === '1'}
          onEdit={() =>
            page.club_id && page.event_id &&
            router.push(`/clubs/${page.club_id}/events/${page.event_id}/edit`)
          }
          onOpenGame={openGame}
          onOpenGroup={(groupId) => router.replace(`/clubs/${groupId}`)}
          onLinkChanged={(fresh) => {
            if (fresh) {
              setToken(fresh);
              router.setParams({ token: fresh, created: undefined });
            } else {
              load(secret);
            }
          }}
        />
      ) : null}

      {isHost && pollOpen ? (
        <View style={styles.card} testID="date-poll-note">
          <Text style={styles.body}>Your date poll is open. Choose a date from the game screen.</Text>
        </View>
      ) : null}

      {(isGuest || isHost) && page.note ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{`From ${page.host_first_name || 'the host'}`}</Text>
          <Text style={styles.note}>{page.note}</Text>
        </View>
      ) : null}

      {!cancelled ? <WarmUpCard warmUp={asWarmUp(page.warm_up)} /> : null}

      {(isGuest || isHost) && page.going_names && page.going_names.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Who's going</Text>
          <Text style={styles.note}>
            {[page.host_first_name, ...page.going_names].filter(Boolean).join(', ')}
          </Text>
        </View>
      ) : null}

      {!isHost && pollOpen && page.date_poll ? (
        <View style={styles.pollWrap} testID="date-poll">
          <DatePollCard
            poll={page.date_poll}
            timezone={page.timezone}
            mode="voter"
            onSave={onVote}
            needsName={needsVoteName}
            name={voteName}
            onNameChange={setVoteName}
            busy={voteBusy}
          />
          {voteError ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {voteError}
            </Text>
          ) : null}
        </View>
      ) : null}

      {!isHost && !cancelled && (!page.night_over || page.my_rsvp) ? (
        <RsvpForm
          key={page.my_rsvp ? `${page.my_rsvp.status}-${page.going_count}` : 'new'}
          token={token}
          page={page}
          secret={secret}
          onSaved={async (fresh) => {
            if (fresh) {
              await saveRsvpSecret(token, fresh);
              setSecret(fresh);
            }
            await load(fresh ?? secret);
          }}
        />
      ) : null}

      {!isHost && !cancelled && page.night_over && !page.converted && page.my_rsvp?.status === 'going' ? (
        <RegularGameCard
          token={token}
          secret={secret}
          hostFirstName={page.host_first_name}
          alreadyAsked={page.my_rsvp.wants_more === true}
        />
      ) : null}

      {(isGuest || isHost) && !cancelled && !page.night_over ? (
        <CalendarButtons page={page} token={token} />
      ) : null}

      {isGuest && !cancelled ? (
        <View style={styles.card} testID="guest-sign-in">
          {signedIn && page.club_id ? (
            <>
              <Text style={styles.body}>Message the group or pick your seat in the game.</Text>
              <Button variant="secondary" big={false} onPress={openGame} accessibilityLabel="Open the game">
                Open the game
              </Button>
            </>
          ) : (
            <>
              <Text style={styles.body}>
                Want to message the group or pick a seat? Sign in with the email you used to
                RSVP. We'll send you a 6-digit code.
              </Text>
              <Button
                variant="secondary"
                big={false}
                onPress={signInHere}
                accessibilityLabel="Sign in with a code"
              >
                Sign in with a code
              </Button>
            </>
          )}
        </View>
      ) : null}

      {!isHost ? <MadeWithFooter /> : null}
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

/**
 * After the night (batch 3), a guest who came can ask for a regular game;
 * the host is told (outbox 'night_interest') and sees their name under
 * Keep playing?.
 */
function RegularGameCard({
  token,
  secret,
  hostFirstName,
  alreadyAsked,
}: {
  token: string;
  secret: string | null;
  hostFirstName: string;
  alreadyAsked: boolean;
}) {
  const [asked, setAsked] = useState(alreadyAsked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const host = hostFirstName || 'your host';

  async function onAsk() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await askForRegularGame(token, secret);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setAsked(true);
  }

  return (
    <View style={styles.card} testID="regular-game">
      <Text style={styles.cardLabel}>Want a regular game?</Text>
      {asked ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {`Thanks. We've let ${host} know you'd like to play again.`}
        </Text>
      ) : (
        <>
          <Text style={styles.body}>
            {`Had fun? Let ${host} know you'd like to play with this group again.`}
          </Text>
          {error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <Button block onPress={onAsk} loading={busy} accessibilityLabel="I'd play again">
            I'd play again
          </Button>
        </>
      )}
    </View>
  );
}

function CalendarButtons({ page, token }: { page: EventPage; token: string }) {
  const facts = {
    title: page.title,
    startsAt: page.starts_at,
    endsAt: page.ends_at,
    address: page.address ?? page.area,
    details: page.note ?? '',
    url: eventUrl(token),
  };
  return (
    <View style={styles.card} testID="add-to-calendar">
      <Text style={styles.cardLabel}>Add to calendar</Text>
      <View style={styles.row}>
        <Button
          variant="secondary"
          big={false}
          onPress={() => Linking.openURL(googleCalendarUrl(facts))}
          accessibilityLabel="Google Calendar"
        >
          Google Calendar
        </Button>
        <Button
          variant="secondary"
          big={false}
          onPress={() => {
            const href = icsDataUrl(facts, page.event_id ?? token);
            if (Platform.OS === 'web') {
              const a = document.createElement('a');
              a.href = href;
              a.download = 'mahj-night.ics';
              a.click();
            } else {
              Linking.openURL(href);
            }
          }}
          accessibilityLabel="Apple or Outlook (.ics)"
        >
          Apple or Outlook
        </Button>
      </View>
    </View>
  );
}

/** Keeps the page out of search results (the Vercel function also sends X-Robots-Tag). */
function NoIndex({ title }: { title: string }) {
  return (
    <Head>
      <title>{title}</title>
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  );
}

const styles = StyleSheet.create({
  body_: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 16 },
  // With a header, Screen stops centring vertically; this keeps the
  // message clear of it.
  missing: { alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: 64 },
  headline: { gap: 4, paddingHorizontal: 4 },
  title: { fontFamily: type.heading, fontSize: 32, lineHeight: 36, color: colors.text, textAlign: 'left' },
  host: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.neutral[700] },
  body: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  facts: { gap: 10, paddingHorizontal: 4 },
  fact: { gap: 1 },
  factLabel: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.textLabel },
  factValue: { fontFamily: type.bodySemiBold, fontSize: 18, lineHeight: 24, color: colors.text },
  oneMore: { fontFamily: type.bodyBold, fontSize: 16, lineHeight: 22, color: colors.accent[700] },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.statusDot },
  statusText: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 20, color: colors.statusText },
  cancelled: { backgroundColor: colors.accent[100], borderRadius: 16, padding: 14 },
  cancelledText: { fontFamily: type.bodyBold, fontSize: 16, color: colors.accent[800] },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 10 },
  cardLabel: { fontFamily: type.bodyBold, fontSize: 16, color: colors.text },
  error: { fontFamily: type.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.accent[700] },
  note: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pollWrap: { gap: 10 },
});
