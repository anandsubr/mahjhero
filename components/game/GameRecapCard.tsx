import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import Card from '../Card';
import DatePollCard from './DatePollCard';
import { fetchDatePoll, voteEventDates, type DatePoll } from '../../lib/date-poll';
import { nextGameLine, recapPhotoUrl, winLine, type GameRecap } from '../../lib/game-recap';
import {
  canShareImage,
  fetchGameRecapKey,
  GAME_RECAP_FILE_NAME,
  gameRecapImageUrl,
  shareRecap,
  type ShareOutcome,
} from '../../lib/recap';
import { colors, radius, space, type } from '../../lib/theme';

/**
 * The recap on a finished group game (batch 4c-1): milestones, who won, one
 * photo, the next game -- with its date poll when one is open -- and a
 * button to share the story image. Not themed: card-series themes style the
 * share image, not this card.
 *
 * The poll is voter mode for everyone, organizers included; choosing a date
 * stays on the next game's own screen. Each extra piece (photo, poll, share
 * key) loads on its own and simply stays out when it fails.
 */
export default function GameRecapCard({ recap }: { recap: GameRecap }) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [poll, setPoll] = useState<DatePoll | null>(null);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [shareKey, setShareKey] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);

  const photo = recap.photo;
  const nextGameId = recap.nextGame?.id ?? null;

  useEffect(() => {
    setPhotoUrl(null);
    if (!photo) return;
    let live = true;
    void recapPhotoUrl(photo).then((url) => {
      if (live) setPhotoUrl(url);
    });
    return () => {
      live = false;
    };
    // The RPC hands back a fresh object on every load; the path is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo?.bucket, photo?.path]);

  useEffect(() => {
    setPoll(null);
    if (!nextGameId) return;
    let live = true;
    void fetchDatePoll(nextGameId).then((loaded) => {
      if (live) setPoll(loaded === 'error' ? null : loaded);
    });
    return () => {
      live = false;
    };
  }, [nextGameId]);

  useEffect(() => {
    setShareKey(null);
    let live = true;
    void fetchGameRecapKey(recap.eventId).then((key) => {
      if (live) setShareKey(key);
    });
    return () => {
      live = false;
    };
  }, [recap.eventId]);

  async function onVote(currentWorks: boolean, optionIds: string[]) {
    if (!nextGameId) return;
    setPollBusy(true);
    setPollError(null);
    const result = await voteEventDates(nextGameId, currentWorks, optionIds);
    if (result.error) setPollError(result.error);
    const loaded = await fetchDatePoll(nextGameId);
    setPoll(loaded === 'error' ? null : loaded);
    setPollBusy(false);
  }

  const shareLabel = canShareImage() ? 'Share recap' : 'Save image';

  async function onShare() {
    if (!shareKey) return;
    setSharing(true);
    setOutcome(null);
    const result = await shareRecap(gameRecapImageUrl(recap.eventId, shareKey), 'Game recap', GAME_RECAP_FILE_NAME);
    setSharing(false);
    setOutcome(result);
  }

  return (
    <Card style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">
        Game recap
      </Text>

      {recap.milestones.map((line, index) => (
        <Text key={`${index}-${line}`} style={styles.milestone}>
          {line}
        </Text>
      ))}

      {recap.winners.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.label}>Who won</Text>
          {recap.winners.map((winner, index) => (
            <Text key={`${index}-${winner.name}`} style={styles.line}>
              {winLine(winner.name, winner.wins)}
            </Text>
          ))}
        </View>
      ) : null}

      {photoUrl ? (
        <Image
          source={{ uri: photoUrl }}
          style={styles.photo}
          resizeMode="cover"
          accessibilityLabel="A photo from the game"
          onError={() => setPhotoUrl(null)}
          testID="game-recap-photo"
        />
      ) : null}

      {recap.nextGame ? (
        <View style={styles.section}>
          <Text style={styles.label}>Next game</Text>
          <Text style={styles.line}>
            {nextGameLine(recap.nextGame.startsAt, recap.timezone, recap.nextGame.hostName)}
          </Text>
          {poll ? (
            <DatePollCard
              poll={poll}
              timezone={recap.timezone}
              mode="voter"
              onSave={(currentWorks, optionIds) => void onVote(currentWorks, optionIds)}
              busy={pollBusy}
            />
          ) : null}
          {pollError ? <Text style={styles.note}>{pollError}</Text> : null}
        </View>
      ) : null}

      {shareKey ? (
        <View style={styles.share}>
          <Button variant="secondary" onPress={onShare} loading={sharing} accessibilityLabel={shareLabel}>
            {shareLabel}
          </Button>
          {outcome === 'saved' && Platform.OS === 'web' ? (
            <Text style={styles.note}>Saved to your downloads.</Text>
          ) : null}
          {outcome === 'failed' ? <Text style={styles.note}>Could not get the picture. Try again.</Text> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: space[4], gap: space[3] },
  // A card title (RULES.md §5): Figtree 700 at 19px, not the display serif.
  heading: { fontFamily: type.bodyBold, fontSize: type.size.bodyLarge, color: colors.text },
  milestone: { fontFamily: type.bodySemiBold, fontSize: type.size.body, lineHeight: 24, color: colors.text },
  section: { gap: space[1] },
  label: { fontFamily: type.bodySemiBold, fontSize: 16, color: colors.textMuted },
  line: { fontFamily: type.bodyRegular, fontSize: type.size.body, lineHeight: 24, color: colors.text },
  photo: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radius.md,
    backgroundColor: colors.photoPlaceholder,
  },
  share: { gap: space[2] },
  note: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
});
