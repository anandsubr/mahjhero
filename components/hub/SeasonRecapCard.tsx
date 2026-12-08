import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import Button from '../Button';
import Card from '../Card';
import { recapPhotoUrl } from '../../lib/game-recap';
import {
  canShareImage,
  fetchSeasonRecapKey,
  SEASON_RECAP_FILE_NAME,
  seasonRecapImageUrl,
  shareRecap,
  type ShareOutcome,
} from '../../lib/recap';
import { recapHeading, statLines, type SeasonRecap } from '../../lib/season-recap';
import { colors, radius, space, type } from '../../lib/theme';

/**
 * The season recap at the top of a group's Games tab (batch 4c-2): a
 * heading, a few stat lines, up to four photos and a button to share the
 * story image. Not themed: card-series themes style the share image, not
 * this card. Each photo is signed on its own and a failure hides only that
 * photo; the share button waits for its key and stays out without one.
 */
export default function SeasonRecapCard({ recap }: { recap: SeasonRecap }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [shareKey, setShareKey] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null);

  const photos = recap.stats.photos.slice(0, 4);
  const photoPaths = photos.map((p) => `${p.bucket}/${p.path}`).join('|');

  useEffect(() => {
    setUrls({});
    let live = true;
    photos.forEach((photo) => {
      void recapPhotoUrl(photo).then((url) => {
        if (live && url) setUrls((prev) => ({ ...prev, [`${photo.bucket}/${photo.path}`]: url }));
      });
    });
    return () => {
      live = false;
    };
    // The RPC hands back fresh objects on every load; the paths are what count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoPaths]);

  useEffect(() => {
    setShareKey(null);
    let live = true;
    void fetchSeasonRecapKey(recap.id).then((key) => {
      if (live) setShareKey(key);
    });
    return () => {
      live = false;
    };
  }, [recap.id]);

  const { title, subline } = recapHeading(recap);
  const shareLabel = canShareImage() ? 'Share recap' : 'Save image';

  async function onShare() {
    if (!shareKey) return;
    setSharing(true);
    setOutcome(null);
    const result = await shareRecap(seasonRecapImageUrl(recap.id, shareKey), 'Season recap', SEASON_RECAP_FILE_NAME);
    setSharing(false);
    setOutcome(result);
  }

  const shown = photos
    .map((photo) => ({ key: `${photo.bucket}/${photo.path}`, uri: urls[`${photo.bucket}/${photo.path}`] }))
    .filter((p): p is { key: string; uri: string } => !!p.uri);

  return (
    <Card style={styles.card}>
      <View style={styles.titles}>
        <Text style={styles.heading} accessibilityRole="header">
          {title}
        </Text>
        {subline ? <Text style={styles.subline}>{subline}</Text> : null}
      </View>

      <View style={styles.lines}>
        {statLines(recap.stats).map((line) => (
          <Text key={line} style={styles.line}>
            {line}
          </Text>
        ))}
      </View>

      {shown.length > 0 ? (
        <View style={styles.grid}>
          {shown.map((p) => (
            <Image
              key={p.key}
              source={{ uri: p.uri }}
              style={styles.photo}
              resizeMode="cover"
              accessibilityLabel="A photo from the season"
              onError={() => setUrls((prev) => {
                const rest = { ...prev };
                delete rest[p.key];
                return rest;
              })}
              testID="season-recap-photo"
            />
          ))}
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
  titles: { gap: space[1] },
  // A card title (RULES.md §5): Figtree 700, not the display serif.
  heading: { fontFamily: type.bodyBold, fontSize: type.size.bodyLarge, color: colors.text },
  subline: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
  lines: { gap: space[1] },
  line: { fontFamily: type.bodyRegular, fontSize: type.size.body, lineHeight: 24, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  photo: {
    width: '48%',
    flexGrow: 1,
    aspectRatio: 1,
    borderRadius: radius.md,
    backgroundColor: colors.photoPlaceholder,
  },
  share: { gap: space[2] },
  note: { fontFamily: type.bodyRegular, fontSize: 16, lineHeight: 22, color: colors.textMuted },
});
